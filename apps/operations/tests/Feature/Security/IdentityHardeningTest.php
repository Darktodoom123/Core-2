<?php

use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\EmailOneTimeCode;
use App\Platform\Identity\Models\TrustedDevice;
use App\Platform\Identity\Models\User;
use App\Platform\Identity\Services\EmailOtpService;
use Database\Seeders\ProductionAccounts;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    Mail::fake();
});

it('issues bounded 30-day Sanctum tokens scoped to api-token and rejects expired or under-scoped tokens', function (): void {
    expect(config('sanctum.expiration'))->toBe(60 * 24 * 30);

    /** @var User $operator */
    $operator = User::factory()->create([
        'username' => 'field.operator',
        'email' => 'field.operator@example.com',
        'email_otp_enabled' => false,
        'email_verified_at' => now(),
        'is_active' => true,
    ]);
    $operator->syncRoles([RoleName::CraneOperator->value]);

    $plainTrustToken = 'trusted-operator-device-token-1234567890';
    TrustedDevice::query()->create([
        'user_id' => $operator->id,
        'device_id' => (string) Str::uuid(),
        'device_label' => 'Operator Android',
        'device_key_hash' => hash('sha256', $plainTrustToken),
        'platform' => 'mobile',
        'ip_address' => '127.0.0.1',
        'last_used_at' => now(),
        'expires_at' => now()->addDays(30),
    ]);

    $loginResponse = $this->withHeader('X-Device-Trust', $plainTrustToken)
        ->postJson('/api/v1/auth/login', [
            'username' => 'field.operator',
            'password' => 'password',
            'device_name' => 'Operator Android',
        ])->assertOk();

    $plainToken = $loginResponse->json('data.token');
    expect($plainToken)->toBeString();
    expect($loginResponse->json('data.expires_at'))->toBeString();

    $tokenRecord = $operator->tokens()->sole();
    expect($tokenRecord->abilities)->toBe(['api-token'])
        ->and($tokenRecord->expires_at)->not->toBeNull()
        ->and((int) now()->diffInDays($tokenRecord->expires_at))->toBeGreaterThanOrEqual(29);

    // Valid token works on both /api/v1/auth/me and /api/user
    $this->withToken($plainToken)->getJson('/api/v1/auth/me')->assertOk();
    $this->withToken($plainToken)->getJson('/api/user')->assertOk();

    // Token missing api-token ability is rejected with 403
    $wrongScopeToken = $operator->createToken('wrong-scope', ['profile-only'])->plainTextToken;
    $this->app['auth']->forgetGuards();
    $this->withToken($wrongScopeToken)->getJson('/api/user')->assertForbidden();
    $this->withToken($wrongScopeToken)->getJson('/api/v1/auth/me')->assertForbidden();

    // Expired token is rejected with 401
    $this->travel(31)->days();
    $this->app['auth']->forgetGuards();
    $this->withToken($plainToken)->getJson('/api/v1/auth/me')->assertUnauthorized();
    $this->withToken($plainToken)->getJson('/api/user')->assertUnauthorized();
});

it('requires an api-token bearer token on /api/user and rejects session auth', function (): void {
    $user = User::factory()->create(['is_active' => true]);

    $this->actingAs($user)
        ->getJson('/api/user')
        ->assertUnauthorized();
});

it('revokes all sanctum tokens on web password change and all other tokens on api password change', function (): void {
    /** @var User $manager */
    $manager = User::factory()->create([
        'password' => Hash::make('OldPassword123!'),
        'email_verified_at' => now(),
        'is_active' => true,
    ]);
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $firstToken = $manager->createToken('Device A', ['api-token'])->plainTextToken;
    $secondToken = $manager->createToken('Device B', ['api-token'])->plainTextToken;

    $this->actingAs($manager)
        ->post('/account/password', [
            'current_password' => 'OldPassword123!',
            'password' => 'NewPassword123!@#',
            'password_confirmation' => 'NewPassword123!@#',
        ])
        ->assertRedirect();

    expect($manager->tokens()->count())->toBe(0);
    $this->app['auth']->forgetGuards();
    $this->withToken($firstToken)->getJson('/api/user')->assertUnauthorized();
    $this->withToken($secondToken)->getJson('/api/user')->assertUnauthorized();

    // Now test API password change preserves caller token and revokes other tokens
    $activeToken = $manager->createToken('Active Phone', ['api-token'])->plainTextToken;
    $otherToken = $manager->createToken('Old Tablet', ['api-token'])->plainTextToken;

    $this->withToken($activeToken)
        ->postJson('/api/v1/account/password', [
            'current_password' => 'NewPassword123!@#',
            'password' => 'NextPassword456$%^',
            'password_confirmation' => 'NextPassword456$%^',
        ])
        ->assertOk();

    expect($manager->tokens()->count())->toBe(1);
    $this->app['auth']->forgetGuards();
    $this->withToken($activeToken)->getJson('/api/user')->assertOk();
    $this->app['auth']->forgetGuards();
    $this->withToken($otherToken)->getJson('/api/user')->assertUnauthorized();
});

it('restricts mobile bearer login, challenge verification, and resend to Operator accounts', function (): void {
    foreach ([RoleName::OperationsManager->value, RoleName::SystemAdministrator->value, null] as $index => $role) {
        /** @var User $user */
        $user = User::factory()->create([
            'username' => "non.operator.{$index}",
            'email' => "non.operator.{$index}@example.com",
            'email_verified_at' => now(),
            'is_active' => true,
        ]);
        if ($role !== null) {
            $user->syncRoles([$role]);
        }

        $ip = "10.10.0.{$index}";
        $this->withServerVariables(['REMOTE_ADDR' => $ip])
            ->postJson('/api/v1/auth/login', [
                'username' => "non.operator.{$index}",
                'password' => 'password',
            ])->assertForbidden()
            ->assertJson(['message' => 'Field mobile sign-in is restricted to Operator accounts.']);

        EmailOneTimeCode::query()->create([
            'user_id' => $user->id,
            'challenge_id' => "non-op-challenge-{$index}",
            'purpose' => EmailOneTimeCode::PURPOSE_LOGIN,
            'code_hash' => hash_hmac('sha256', '654321', (string) config('app.key')),
            'attempts' => 0,
            'max_attempts' => 5,
            'resend_count' => 0,
            'expires_at' => now()->addMinutes(5),
        ]);

        $this->withServerVariables(['REMOTE_ADDR' => $ip])
            ->postJson('/api/v1/auth/challenge/verify', [
                'challenge_id' => "non-op-challenge-{$index}",
                'code' => '654321',
            ])->assertForbidden();

        $this->withServerVariables(['REMOTE_ADDR' => $ip])
            ->postJson('/api/v1/auth/challenge/resend', [
                'challenge_id' => "non-op-challenge-{$index}",
            ])->assertForbidden();
    }
});

it('applies Password defaults in non-local non-testing environments such as staging', function (): void {
    $originalEnvironment = app()->environment();

    try {
        app()->detectEnvironment(fn (): string => 'staging');
        $stagingDefault = Password::default();
        expect(Validator::make(['password' => 'SimplePass12'], ['password' => [$stagingDefault]])->fails())->toBeTrue();

        app()->detectEnvironment(fn (): string => 'local');
        $localDefault = Password::default();
        expect(Validator::make(['password' => 'SimplePass12'], ['password' => [$localDefault]])->passes())->toBeTrue();
    } finally {
        app()->detectEnvironment(fn (): string => $originalEnvironment);
    }
});

it('generates temporary passwords containing symbols via UserManagementController', function (): void {
    /** @var User $admin */
    $admin = User::factory()->create(['is_active' => true, 'email_verified_at' => now()]);
    $admin->syncRoles([RoleName::SystemAdministrator->value]);

    $createResponse = $this->actingAs($admin)->postJson('/operations/users', [
        'name' => 'Temp Symbol Operator',
        'username' => 'temp.symbol.op',
        'email' => 'temp.symbol@example.com',
        'role' => RoleName::CraneOperator->value,
        'generate_temp_password' => true,
    ])->assertCreated();

    $createdPassword = (string) $createResponse->json('temporary_password');
    expect(strlen($createdPassword))->toBe(14)
        ->and($createdPassword)->toMatch('/[^a-zA-Z0-9]/');

    $userId = $createResponse->json('data.id');
    $resetResponse = $this->actingAs($admin)->postJson("/operations/users/{$userId}/reset-password")->assertOk();
    $resetPassword = (string) $resetResponse->json('temporary_password');
    expect(strlen($resetPassword))->toBe(14)
        ->and($resetPassword)->toMatch('/[^a-zA-Z0-9]/');

    $indexResponse = $this->actingAs($admin)->getJson('/operations/users')->assertOk();
    expect($indexResponse->json('data.data.0'))->not->toHaveKey('temporary_password')
        ->and($indexResponse->json('data.data.0'))->not->toHaveKey('password');
});

it('enforces 12-character minimum for admin in ProductionAccounts', function (): void {
    $originalAccounts = config('auth.production_accounts');
    $originalBootstrap = config('auth.bootstrap_admin_password');

    try {
        config([
            'auth.bootstrap_admin_password' => 'short',
            'auth.production_accounts' => [
                'admin' => ['name' => 'Admin', 'email' => 'admin@alibaton.test'],
            ],
        ]);
        expect(fn () => ProductionAccounts::fromConfig())
            ->toThrow(RuntimeException::class, 'ADMIN_PASSWORD must contain at least 12 characters.');

        config([
            'auth.bootstrap_admin_password' => null,
            'auth.production_accounts' => [
                'admin' => ['name' => 'Admin', 'email' => 'admin@alibaton.test', 'password' => 'too-short'],
            ],
        ]);
        expect(fn () => ProductionAccounts::fromConfig())
            ->toThrow(RuntimeException::class, 'ADMIN_PASSWORD must contain at least 12 characters.');

        config([
            'auth.production_accounts' => [
                'admin' => ['name' => 'Admin', 'email' => 'admin@alibaton.test', 'password' => 'StrongAdminPass!23'],
            ],
        ]);
        ProductionAccounts::fromConfig()->apply();

        $admin = User::query()->where('username', 'admin')->sole();
        expect(Hash::check('StrongAdminPass!23', $admin->password))->toBeTrue();
    } finally {
        config([
            'auth.production_accounts' => $originalAccounts,
            'auth.bootstrap_admin_password' => $originalBootstrap,
        ]);
    }
});

it('never logs plaintext OTPs, enforces expiry everywhere, and gates 123456 behind explicit local flag', function (): void {
    $originalEnvironment = app()->environment();
    $originalBypass = config('auth.dev_otp_bypass');

    /** @var User $user */
    $user = User::factory()->create([
        'email' => 'otp.security@example.com',
        'email_verified_at' => now(),
        'is_active' => true,
    ]);

    try {
        app()->detectEnvironment(fn (): string => 'local');
        Log::spy();

        /** @var EmailOtpService $otpService */
        $otpService = app(EmailOtpService::class);
        $issued = $otpService->generateCode($user, EmailOneTimeCode::PURPOSE_LOGIN, '127.0.0.1');

        Log::shouldNotHaveReceived('info');

        // 123456 bypass must FAIL when dev_otp_bypass is false even in local env
        config(['auth.dev_otp_bypass' => false]);
        expect(fn () => $otpService->verifyCode($user, EmailOneTimeCode::PURPOSE_LOGIN, $issued['challenge_id'], '123456', '127.0.0.1'))
            ->toThrow(ValidationException::class);

        // 123456 bypass succeeds ONLY when local AND auth.dev_otp_bypass === true
        config(['auth.dev_otp_bypass' => true]);
        $verified = $otpService->verifyCode($user, EmailOneTimeCode::PURPOSE_LOGIN, $issued['challenge_id'], '123456', '127.0.0.1');
        expect($verified->verified_at)->not->toBeNull();

        // Expired OTP must FAIL even in local env
        RateLimiter::clear('email-otp-cooldown:'.$user->id.':'.EmailOneTimeCode::PURPOSE_LOGIN);
        $expiredChallenge = $otpService->generateCode($user, EmailOneTimeCode::PURPOSE_LOGIN, '127.0.0.1');
        EmailOneTimeCode::query()
            ->where('challenge_id', $expiredChallenge['challenge_id'])
            ->update(['expires_at' => now()->subMinute()]);

        expect(fn () => $otpService->verifyCode($user, EmailOneTimeCode::PURPOSE_LOGIN, $expiredChallenge['challenge_id'], '123456', '127.0.0.1'))
            ->toThrow(ValidationException::class);

        // 123456 bypass must FAIL outside local even if auth.dev_otp_bypass is true
        app()->detectEnvironment(fn (): string => 'production');
        RateLimiter::clear('email-otp-cooldown:'.$user->id.':'.EmailOneTimeCode::PURPOSE_LOGIN);
        $prodChallenge = $otpService->generateCode($user, EmailOneTimeCode::PURPOSE_LOGIN, '127.0.0.1');

        expect(fn () => $otpService->verifyCode($user, EmailOneTimeCode::PURPOSE_LOGIN, $prodChallenge['challenge_id'], '123456', '127.0.0.1'))
            ->toThrow(ValidationException::class);
    } finally {
        app()->detectEnvironment(fn (): string => $originalEnvironment);
        config(['auth.dev_otp_bypass' => $originalBypass]);
    }
});

it('throttles the four identity web routes', function (): void {
    /** @var User $user */
    $user = User::factory()->create([
        'is_active' => true,
        'email_verified_at' => now(),
    ]);
    $user->syncRoles([RoleName::OperationsManager->value]);

    // 1. PATCH /account/profile (limit 10/min)
    for ($i = 0; $i < 10; $i++) {
        $this->actingAs($user)->patch('/account/profile', ['phone' => '+15550001111'])->assertRedirect();
    }
    $this->actingAs($user)->patch('/account/profile', ['phone' => '+15550001111'])->assertStatus(429);

    // 2. DELETE /account/sessions/{session} (limit 20/min)
    for ($i = 0; $i < 20; $i++) {
        $this->actingAs($user)->delete('/account/sessions/nonexistent-session');
    }
    $this->actingAs($user)->delete('/account/sessions/nonexistent-session')->assertStatus(429);

    // 3. DELETE /account/trusted-devices/{deviceId} (limit 20/min)
    for ($i = 0; $i < 20; $i++) {
        $this->actingAs($user)->delete('/account/trusted-devices/nonexistent-device');
    }
    $this->actingAs($user)->delete('/account/trusted-devices/nonexistent-device')->assertStatus(429);

    // 4. POST /logout (limit 30/min)
    for ($i = 0; $i < 30; $i++) {
        $this->actingAs($user)->post('/logout')->assertRedirect();
    }
    $this->actingAs($user)->post('/logout')->assertStatus(429);
});

it('blocks mass assignment of sensitive lifecycle flags on User', function (): void {
    $user = User::create([
        'name' => 'Mass Assign Probe',
        'username' => 'mass.assign.probe',
        'email' => 'mass.assign.probe@example.com',
        'password' => Hash::make('ProbePassword123!'),
        'is_active' => false,
        'suspended_at' => now(),
        'email_otp_enabled' => true,
        'email_verified_at' => now(),
    ]);

    $fresh = $user->fresh();
    expect((bool) $fresh->is_active)->toBeTrue()
        ->and($fresh->suspended_at)->toBeNull()
        ->and((bool) $fresh->email_otp_enabled)->toBeFalse()
        ->and($fresh->email_verified_at)->toBeNull();

    $user->fill([
        'is_active' => false,
        'suspended_at' => now(),
        'email_otp_enabled' => true,
        'email_verified_at' => now(),
    ])->save();

    $afterFill = $user->fresh();
    expect((bool) $afterFill->is_active)->toBeTrue()
        ->and($afterFill->suspended_at)->toBeNull()
        ->and((bool) $afterFill->email_otp_enabled)->toBeFalse()
        ->and($afterFill->email_verified_at)->toBeNull();
});

it('escapes LIKE wildcard characters in user management search', function (): void {
    /** @var User $admin */
    $admin = User::factory()->create(['is_active' => true, 'email_verified_at' => now()]);
    $admin->syncRoles([RoleName::SystemAdministrator->value]);

    User::factory()->create(['name' => '100% Certified Operator', 'username' => 'pct.operator']);
    User::factory()->create(['name' => '1000 Regular Operator', 'username' => 'regular.operator']);
    User::factory()->create(['name' => 'Alice_Ops Lead', 'username' => 'alice_ops']);
    User::factory()->create(['name' => 'AliceXOps Lead', 'username' => 'alicexops']);
    User::factory()->create(['name' => 'Bang!Alert User', 'username' => 'bang.alert']);

    $pctResults = $this->actingAs($admin)->getJson('/operations/users?search='.urlencode('100%'))->assertOk()->json('data.data');
    expect(collect($pctResults)->pluck('username')->all())->toBe(['pct.operator']);

    $underscoreResults = $this->actingAs($admin)->getJson('/operations/users?search='.urlencode('alice_ops'))->assertOk()->json('data.data');
    expect(collect($underscoreResults)->pluck('username')->all())->toBe(['alice_ops']);

    $bangResults = $this->actingAs($admin)->getJson('/operations/users?search='.urlencode('Bang!'))->assertOk()->json('data.data');
    expect(collect($bangResults)->pluck('username')->all())->toBe(['bang.alert']);
});
