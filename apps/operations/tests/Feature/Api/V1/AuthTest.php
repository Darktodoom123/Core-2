<?php

use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\EmailOneTimeCode;
use App\Platform\Identity\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    RateLimiter::clear('dispatcher|127.0.0.1');
    RateLimiter::clear('dispatcher@example.com|127.0.0.1');
});

it('allows active verified users with trusted device to authenticate and receive a Sanctum token', function (): void {
    /** @var User $user */
    $user = User::factory()->create([
        'email' => 'dispatcher@example.com',
        'username' => 'dispatcher',
        'is_active' => true,
        'email_verified_at' => now(),
    ]);
    $user->syncRoles([RoleName::CraneOperator->value]);

    $plainToken = 'test-plain-trust-token-1234567890abcdef';
    $user->trustedDevices()->create([
        'device_id' => (string) Str::uuid(),
        'device_key_hash' => hash('sha256', $plainToken),
        'device_label' => 'Field iPad Air Pro',
        'platform' => 'mobile',
        'ip_address' => '127.0.0.1',
        'last_used_at' => now(),
        'expires_at' => now()->addDays(30),
    ]);

    $response = $this->withHeader('X-Device-Trust', $plainToken)
        ->postJson('/api/v1/auth/login', [
            'username' => ' Dispatcher ',
            'password' => 'password',
            'device_name' => 'Field iPad Air Pro',
        ]);

    $response->assertOk()
        ->assertJsonStructure([
            'data' => [
                'token',
                'user' => [
                    'id',
                    'name',
                    'username',
                    'email',
                    'phone',
                    'role',
                    'is_active',
                    'email_verified_at',
                    'created_at',
                    'updated_at',
                ],
            ],
        ]);

    $data = $response->json('data');
    expect($data['token'])->toBeString()
        ->and($data['user']['username'])->toBe('dispatcher')
        ->and($data['user']['email'])->toBe('dispatcher@example.com')
        ->and($data['user']['role'])->toBe(RoleName::CraneOperator->value);

    // Verify token does not expose password or remember_token
    $response->assertJsonMissingPath('data.user.password')
        ->assertJsonMissingPath('data.user.remember_token');
});

it('requires verification challenge on unrecognized mobile device without device trust', function (): void {
    /** @var User $user */
    $user = User::factory()->create([
        'email' => 'dispatcher@example.com',
        'username' => 'dispatcher',
        'is_active' => true,
        'email_verified_at' => now(),
    ]);
    $user->syncRoles([RoleName::CraneOperator->value]);

    $response = $this->postJson('/api/v1/auth/login', [
        'username' => 'dispatcher',
        'password' => 'password',
        'device_name' => 'New Field Phone',
    ]);

    $response->assertOk()
        ->assertJson([
            'requires_verification' => true,
            'expires_in_seconds' => 300,
            'cooldown_seconds' => 45,
        ])
        ->assertJsonStructure(['challenge_id', 'email_obfuscated']);

    $challengeId = $response->json('challenge_id');

    // Operational bearer token is NOT issued before verification
    $response->assertJsonMissingPath('data.token');

    // Complete challenge
    $codeRecord = EmailOneTimeCode::where('challenge_id', $challengeId)->first();
    expect($codeRecord)->not->toBeNull();

    // Reconstruct valid code or verify with created code
    $plainCode = '123456';
    $codeRecord->update([
        'code_hash' => hash_hmac('sha256', $plainCode, (string) config('app.key')),
    ]);

    $verifyResponse = $this->postJson('/api/v1/auth/challenge/verify', [
        'challenge_id' => $challengeId,
        'code' => $plainCode,
        'trust_device' => true,
        'device_name' => 'New Field Phone',
    ]);

    $verifyResponse->assertOk()
        ->assertJsonStructure([
            'data' => [
                'token',
                'user' => ['id', 'username', 'email', 'role'],
                'trust_token',
                'device_trust_token',
            ],
        ]);

    expect($verifyResponse->json('data.token'))->toBeString()
        ->and($verifyResponse->json('data.trust_token'))->toBeString();
});

it('rejects login with invalid credentials', function (): void {
    User::factory()->create(['email' => 'dispatcher@example.com', 'username' => 'dispatcher']);

    $response = $this->postJson('/api/v1/auth/login', [
        'username' => 'dispatcher',
        'password' => 'wrong-password',
    ]);

    $response->assertStatus(422)
        ->assertJsonValidationErrors(['username'])
        ->assertJson(['message' => 'The provided credentials are invalid.']);
});

it('accepts legacy email login during the mobile compatibility window', function (): void {
    $this->travelTo('2026-11-01 12:00:00');

    /** @var User $user */
    $user = User::factory()->create([
        'email' => 'legacy@example.com',
        'username' => 'legacy-user',
        'is_active' => true,
        'email_verified_at' => now(),
    ]);
    $user->syncRoles([RoleName::CraneOperator->value]);

    $plainToken = 'test-plain-trust-token-legacy-user-123456';
    $user->trustedDevices()->create([
        'device_id' => (string) Str::uuid(),
        'device_key_hash' => hash('sha256', $plainToken),
        'device_label' => 'Legacy Device',
        'platform' => 'mobile',
        'ip_address' => '127.0.0.1',
        'last_used_at' => now(),
        'expires_at' => now()->addDays(30),
    ]);

    $this->withHeader('X-Device-Trust', $plainToken)
        ->postJson('/api/v1/auth/login', [
            'email' => ' LEGACY@EXAMPLE.COM ',
            'password' => 'password',
        ])->assertOk()->assertJsonPath('data.user.username', 'legacy-user');
});

it('rejects usernames outside the documented safe format', function (): void {
    $this->postJson('/api/v1/auth/login', [
        'username' => 'not safe',
        'password' => 'password',
    ])->assertUnprocessable()->assertJsonValidationErrors(['username']);
});

it('rejects non-string username input at the API boundary', function (): void {
    $this->postJson('/api/v1/auth/login', [
        'username' => ['dispatcher'],
        'password' => 'password',
    ])->assertUnprocessable()->assertJsonValidationErrors(['username']);
});

it('rejects suspended accounts with 403 Forbidden', function (): void {
    /** @var User $user */
    $user = User::factory()->suspended()->create([
        'email' => 'suspended@example.com',
        'username' => 'suspended-user',
    ]);

    $response = $this->postJson('/api/v1/auth/login', [
        'username' => 'suspended-user',
        'password' => 'password',
    ]);

    $response->assertStatus(403)
        ->assertJson([
            'message' => 'This account is suspended. Contact a system administrator.',
        ]);
});

it('rejects unverified email accounts with 403 Forbidden', function (): void {
    /** @var User $user */
    $user = User::factory()->unverified()->create([
        'email' => 'unverified@example.com',
        'username' => 'unverified-user',
        'is_active' => true,
    ]);

    $response = $this->postJson('/api/v1/auth/login', [
        'username' => 'unverified-user',
        'password' => 'password',
    ]);

    $response->assertStatus(403)
        ->assertJson([
            'message' => 'Your email address is not verified.',
        ]);
});

it('throttles excessive login attempts with 429 Too Many Requests', function (): void {
    User::factory()->create(['email' => 'dispatcher@example.com', 'username' => 'dispatcher']);

    for ($i = 0; $i < 5; $i++) {
        $this->postJson('/api/v1/auth/login', [
            'username' => 'dispatcher',
            'password' => 'wrong-password',
        ]);
    }

    $response = $this->postJson('/api/v1/auth/login', [
        'username' => 'dispatcher',
        'password' => 'wrong-password',
    ]);

    $response->assertStatus(429);
});

it('allows current user profile retrieval with valid bearer token', function (): void {
    /** @var User $user */
    $user = User::factory()->create(['email' => 'driver@example.com', 'is_active' => true]);
    $user->syncRoles([RoleName::CraneOperator->value]);
    $token = $user->createToken('Mobile Phone')->plainTextToken;

    $response = $this->withToken($token)
        ->getJson('/api/v1/auth/me');

    $response->assertOk()
        ->assertJson([
            'data' => [
                'id' => $user->id,
                'username' => $user->username,
                'email' => 'driver@example.com',
                'role' => RoleName::CraneOperator->value,
                'is_active' => true,
            ],
        ]);
});

it('requires a bearer device token for the versioned mobile boundary', function (): void {
    /** @var User $user */
    $user = User::factory()->create(['is_active' => true]);

    $this->actingAs($user)
        ->getJson('/api/v1/auth/me')
        ->assertUnauthorized()
        ->assertJson(['message' => 'A bearer device token is required for this API.']);
});

it('returns the current user resource through the versioned user alias', function (): void {
    /** @var User $user */
    $user = User::factory()->create(['is_active' => true]);
    $token = $user->createToken('Mobile Phone')->plainTextToken;

    $response = $this->withToken($token)->getJson('/api/v1/user');

    $response->assertOk()
        ->assertJsonStructure(['data' => ['id', 'name', 'username', 'email', 'role']])
        ->assertJsonMissingPath('data.password')
        ->assertJsonMissingPath('data.remember_token');
});

it('revokes Sanctum device token on logout and blocks subsequent requests', function (): void {
    /** @var User $user */
    $user = User::factory()->create(['is_active' => true]);
    $token = $user->createToken('Mobile Phone')->plainTextToken;

    // First request with token works
    $this->withToken($token)->getJson('/api/v1/auth/me')->assertOk();

    // Logout revokes token
    $logoutResponse = $this->withToken($token)->postJson('/api/v1/auth/logout');
    $logoutResponse->assertOk()
        ->assertJson(['message' => 'Successfully logged out and revoked device token.']);
    expect($user->tokens()->count())->toBe(0);

    // Forget cached auth state in test runner so guard re-checks DB
    $this->app['auth']->forgetGuards();

    // Subsequent request with revoked token fails with 401 Unauthenticated
    $this->withToken($token)->getJson('/api/v1/auth/me')->assertStatus(401);
});

it('blocks token access if user is suspended after token issuance', function (): void {
    /** @var User $user */
    $user = User::factory()->create(['is_active' => true]);
    $token = $user->createToken('Mobile Phone')->plainTextToken;

    // Verify initial access works
    $this->withToken($token)->getJson('/api/v1/auth/me')->assertOk();

    // Suspend the user
    $user->forceFill(['is_active' => false, 'suspended_at' => now()])->save();

    // Forget cached auth state in test runner so user state is reloaded from DB
    $this->app['auth']->forgetGuards();

    // Request is rejected with 403 Forbidden
    $this->withToken($token)
        ->getJson('/api/v1/auth/me')
        ->assertStatus(403)
        ->assertJson(['message' => 'This account is suspended. Contact a system administrator.']);
});
