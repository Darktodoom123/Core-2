<?php

use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\PersonalAccessToken;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

function phoneOwner(RoleName $role = RoleName::OperationsManager): User
{
    $user = User::factory()->create([
        'email_verified_at' => now(),
        'password' => Hash::make('MyPassword123!'),
    ]);
    $user->syncRoles([$role->value]);

    return $user;
}

function phoneToken(User $user, string $name = 'Pixel 8', ?DateTimeInterface $expiresAt = null): PersonalAccessToken
{
    return $user->createToken($name, ['api-token'], $expiresAt ?? now()->addDays(30))->accessToken;
}

it('refuses to revoke another users phone and revokes nothing', function (RoleName $attackerRole, int $status): void {
    $owner = phoneOwner(RoleName::CraneOperator);
    $token = phoneToken($owner);
    $attacker = phoneOwner($attackerRole);

    $this->actingAs($attacker)
        ->deleteJson("/account/sessions/token-{$token->id}")
        ->assertStatus($status);

    expect(PersonalAccessToken::query()->whereKey($token->id)->exists())->toBeTrue()
        ->and(AuditEvent::query()->where('action', 'user.session_revoked')->exists())->toBeFalse();
})->with([
    // Operators have no web account page at all.
    'another operator' => [RoleName::CraneOperator, 403],
    'an operations manager' => [RoleName::OperationsManager, 404],
    'a system administrator' => [RoleName::SystemAdministrator, 404],
]);

it('refuses a phone id that only starts like one of the callers tokens', function (string $suffix): void {
    $user = phoneOwner();
    $token = phoneToken($user);

    $this->actingAs($user)
        ->deleteJson('/account/sessions/token-'.$token->id.$suffix)
        ->assertNotFound();

    expect(PersonalAccessToken::query()->whereKey($token->id)->exists())->toBeTrue();
})->with(['trailing letters' => 'abc', 'a decimal' => '.5', 'a second id' => '-1']);

it('refuses a signed-out visitor', function (): void {
    $token = phoneToken(phoneOwner(RoleName::CraneOperator));

    $this->deleteJson("/account/sessions/token-{$token->id}")->assertUnauthorized();

    expect(PersonalAccessToken::query()->whereKey($token->id)->exists())->toBeTrue();
});

it('lists the callers own signed-in phones without expired ones or other peoples', function (): void {
    $user = phoneOwner();
    $live = phoneToken($user, 'Pixel 8');
    phoneToken($user, 'Expired phone', now()->subMinute());
    $stale = phoneToken($user, 'Past the server limit', now()->addDay());
    $stale->forceFill(['created_at' => now()->subMinutes((int) config('sanctum.expiration') + 1)])->save();
    phoneToken(phoneOwner(RoleName::CraneOperator), 'Someone else');

    $this->actingAs($user)->get('/account')->assertOk()->assertInertia(fn ($page) => $page
        ->has('sessions', 2)
        ->where('sessions.0.is_current', true)
        ->where('sessions.0.is_phone', false)
        ->where('sessions.1.id', 'token-'.$live->id)
        ->where('sessions.1.is_phone', true)
        ->where('sessions.1.is_current', false)
        ->where('sessions.1.device_label', 'Pixel 8')
        ->missing('sessions.1.token')
    );
});

it('signs out one of the callers phones and records it', function (): void {
    $user = phoneOwner();
    $token = phoneToken($user, 'Pixel 8');
    $kept = phoneToken($user, 'Spare phone');

    $this->actingAs($user)->deleteJson("/account/sessions/token-{$token->id}")->assertOk();

    expect(PersonalAccessToken::query()->whereKey($token->id)->exists())->toBeFalse()
        ->and(PersonalAccessToken::query()->whereKey($kept->id)->exists())->toBeTrue();

    $event = AuditEvent::query()->where('action', 'user.session_revoked')->sole();
    expect((string) $event->subject_id)->toBe((string) $user->id)
        ->and($event->after['device'])->toBe('Pixel 8');
});

it('stops push messages with the last signed-out phone, and only for its owner', function (): void {
    $user = phoneOwner();
    $other = phoneOwner(RoleName::CraneOperator);
    foreach ([$user, $other] as $owner) {
        $owner->deviceTokens()->create([
            'installation_id' => "install-{$owner->id}", 'token' => "push-{$owner->id}", 'platform' => 'android',
            'provider' => 'expo', 'is_active' => true, 'last_registered_at' => now(),
        ]);
    }
    $first = phoneToken($user, 'Pixel 8');
    $last = phoneToken($user, 'Spare phone');

    $this->actingAs($user)->deleteJson("/account/sessions/token-{$first->id}")->assertOk();
    expect($user->deviceTokens()->active()->count())->toBe(1);

    $this->deleteJson("/account/sessions/token-{$last->id}")->assertOk();
    expect($user->deviceTokens()->active()->count())->toBe(0)
        ->and($other->deviceTokens()->active()->count())->toBe(1);
});

it('keeps phones signed in when the password for signing out others is wrong', function (): void {
    $user = phoneOwner();
    $token = phoneToken($user);

    $this->actingAs($user)
        ->postJson('/account/sessions/revoke-others', ['current_password' => 'WrongPassword'])
        ->assertUnprocessable();

    expect(PersonalAccessToken::query()->whereKey($token->id)->exists())->toBeTrue();
});

it('signs out the callers phones with the other sessions, and only theirs', function (): void {
    $user = phoneOwner();
    phoneToken($user, 'Pixel 8');
    phoneToken($user, 'Spare phone');
    $user->deviceTokens()->create([
        'installation_id' => 'install-1', 'token' => 'push-1', 'platform' => 'android',
        'provider' => 'expo', 'is_active' => true, 'last_registered_at' => now(),
    ]);
    $other = phoneOwner(RoleName::CraneOperator);
    $theirs = phoneToken($other);
    DB::table('sessions')->insert([
        'id' => 'office-desktop', 'user_id' => $user->id, 'ip_address' => '10.0.0.1',
        'user_agent' => 'Mozilla/5.0 Chrome/120', 'payload' => '', 'last_activity' => time(),
    ]);

    $count = $this->actingAs($user)
        ->postJson('/account/sessions/revoke-others', ['current_password' => 'MyPassword123!'])
        ->assertOk()
        ->json('revoked_count');

    expect($user->tokens()->count())->toBe(0)
        ->and($user->deviceTokens()->active()->count())->toBe(0)
        ->and(DB::table('sessions')->where('id', 'office-desktop')->exists())->toBeFalse()
        ->and(PersonalAccessToken::query()->whereKey($theirs->id)->exists())->toBeTrue()
        // Two phones and at least the office desktop.
        ->and($count)->toBeGreaterThanOrEqual(3);

    $event = AuditEvent::query()->where('action', 'user.other_sessions_revoked')->sole();
    expect($event->after['revoked_count'])->toBe($count);
});
