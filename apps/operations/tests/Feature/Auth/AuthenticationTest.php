<?php

use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Identity\Services\DeviceTrustService;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

it('redirects guests to the internal login page', function () {
    $this->get('/')->assertRedirect(route('login'));
    $this->get(route('login'))->assertOk();
});

it('names browser tabs after the product when no app name was set', function () {
    config(['app.name' => 'Laravel']);

    $this->get(route('login'))
        ->assertOk()
        ->assertSee('<meta name="app-name" content="Core-2">', false)
        ->assertDontSee('<title>Laravel</title>', false);
});

it('authenticates an active verified user on a trusted browser', function () {
    $user = User::factory()->create(['email' => 'dispatcher@example.com', 'username' => 'dispatch.admin']);
    $user->syncRoles([RoleName::OperationsManager->value]);

    $plainToken = 'test-plain-trust-token-1234567890abcdef';
    $user->trustedDevices()->create([
        'device_id' => (string) Str::uuid(),
        'device_key_hash' => hash('sha256', $plainToken),
        'device_label' => 'Chrome on Windows',
        'platform' => 'web',
        'ip_address' => '127.0.0.1',
        'last_used_at' => now(),
        'expires_at' => now()->addDays(30),
    ]);

    $this->withCookie(DeviceTrustService::COOKIE_NAME, $plainToken)
        ->post('/login', ['username' => ' Dispatch.Admin ', 'password' => 'password'])
        ->assertRedirect('/');
    $this->assertAuthenticatedAs($user);
});

it('redirects an active verified user on an unrecognized browser to verification challenge', function () {
    $user = User::factory()->create(['email' => 'dispatcher@example.com', 'username' => 'dispatch.admin']);
    $user->syncRoles([RoleName::OperationsManager->value]);

    $this->post('/login', ['username' => ' Dispatch.Admin ', 'password' => 'password'])
        ->assertRedirect(route('login.challenge'));
    $this->assertGuest();
});

it('turns two-step sign-in on by default once an email address is verified', function (): void {
    $user = User::factory()->unverified()->create();
    expect($user->fresh()->email_otp_enabled)->toBeFalse();

    $user->markEmailAsVerified();

    expect($user->fresh()->email_otp_enabled)->toBeTrue();
});

it('signs a user in with the password alone when they turned two-step sign-in off', function (): void {
    $user = User::factory()->create(['username' => 'ops.manager', 'email_otp_enabled' => false]);
    $user->syncRoles([RoleName::OperationsManager->value]);

    $this->post('/login', ['username' => 'ops.manager', 'password' => 'password'])
        ->assertRedirect('/');
    $this->assertAuthenticatedAs($user);
});

it('still asks System Administrators for a code even when the switch is off', function (): void {
    $user = User::factory()->create(['username' => 'sys.admin', 'email_otp_enabled' => false]);
    $user->syncRoles([RoleName::SystemAdministrator->value]);

    $this->post('/login', ['username' => 'sys.admin', 'password' => 'password'])
        ->assertRedirect(route('login.challenge'));
    $this->assertGuest();
});

it('does not lock out unverified users, allowing login to complete email verification', function () {
    $user = User::factory()->unverified()->create(['email' => 'unverified@example.com', 'username' => 'unverified.admin']);

    $this->post('/login', ['username' => 'unverified.admin', 'password' => 'password'])
        ->assertRedirect('/');
    $this->assertAuthenticatedAs($user);
});

it('does not persist a remembered web session', function (): void {
    $user = User::factory()->create([
        'username' => 'no-remember',
        'remember_token' => null,
    ]);

    $plainToken = 'test-plain-trust-token-1234567890abcdef';
    $user->trustedDevices()->create([
        'device_id' => (string) Str::uuid(),
        'device_key_hash' => hash('sha256', $plainToken),
        'device_label' => 'Chrome on Windows',
        'platform' => 'web',
        'ip_address' => '127.0.0.1',
        'last_used_at' => now(),
        'expires_at' => now()->addDays(30),
    ]);

    $this->withCookie(DeviceTrustService::COOKIE_NAME, $plainToken)
        ->post('/login', [
            'username' => $user->username,
            'password' => 'password',
            'remember' => true,
        ])->assertRedirect('/');

    expect($user->refresh()->remember_token)->toBeNull();
});

it('rejects a suspended account', function () {
    $user = User::factory()->suspended()->create();
    $this->post('/login', ['username' => $user->username, 'password' => 'password'])->assertSessionHasErrors('username');
    $this->assertGuest();
});

it('rejects invalid username formats at the web boundary', function (): void {
    $this->post('/login', ['username' => 'not safe', 'password' => 'password'])
        ->assertSessionHasErrors('username');
});

it('throttles web login by normalized username and IP', function (): void {
    RateLimiter::clear('throttle-user|127.0.0.1');
    User::factory()->create(['username' => 'throttle-user']);

    for ($attempt = 0; $attempt < 5; $attempt++) {
        $this->post('/login', [
            'username' => ' Throttle-User ',
            'password' => 'wrong-password',
        ]);
    }

    expect(RateLimiter::tooManyAttempts('throttle-user|127.0.0.1', 5))->toBeTrue();
});

it('keeps password reset email-based', function (): void {
    $user = User::factory()->create(['email' => 'recover@example.com', 'username' => 'recover-user']);

    $this->post('/forgot-password', ['email' => $user->email])
        ->assertRedirect()
        ->assertSessionHas('status');

    $this->assertDatabaseHas('password_reset_tokens', ['email' => $user->email]);
});

it('keeps email verification email-based', function (): void {
    $user = User::factory()->unverified()->create(['email' => 'verify@example.com', 'username' => 'verify-user']);
    $url = URL::temporarySignedRoute('verification.verify', now()->addMinutes(10), [
        'id' => $user->id,
        'hash' => sha1($user->getEmailForVerification()),
    ]);

    $this->actingAs($user)->get($url)->assertRedirect(route('home'));

    expect($user->refresh()->email_verified_at)->not->toBeNull();
});

it('logs out and invalidates the authenticated session', function () {
    $response = $this->actingAs(User::factory()->create())->post('/logout');

    $response->assertRedirect(route('login'))
        ->assertHeader('Clear-Site-Data', '"cache"');
    $this->assertGuest();
});

it('forces a full Inertia location reload and clears history on Inertia logout', function () {
    $user = User::factory()->create();

    $response = $this->actingAs($user)
        ->post('/logout', [], ['X-Inertia' => 'true']);

    $response->assertStatus(409)
        ->assertHeader('X-Inertia-Location', route('login'))
        ->assertHeader('Clear-Site-Data', '"cache"');
    $this->assertGuest();

    // Follow-up login render should carry clearHistory so previous encrypted history entries cannot be decrypted.
    $loginResponse = $this->get(route('login'));
    $loginResponse->assertOk();
    $loginPage = $loginResponse->viewData('page');
    expect($loginPage['clearHistory'] ?? false)->toBeTrue();
});

it('clears cookies, storage, and cache on logout when forget_device is requested', function () {
    $user = User::factory()->create();
    $plainToken = 'test-forget-device-token-1234567890';
    $user->trustedDevices()->create([
        'device_id' => (string) Str::uuid(),
        'device_key_hash' => hash('sha256', $plainToken),
        'device_label' => 'Chrome on Windows',
        'platform' => 'web',
        'ip_address' => '127.0.0.1',
        'last_used_at' => now(),
        'expires_at' => now()->addDays(30),
    ]);

    $response = $this->actingAs($user)
        ->withCookie(DeviceTrustService::COOKIE_NAME, $plainToken)
        ->post('/logout', ['forget_device' => true]);

    $response->assertRedirect(route('login'))
        ->assertHeader('Clear-Site-Data', '"cookies", "storage", "cache"')
        ->assertCookieExpired(DeviceTrustService::COOKIE_NAME);
    expect($user->trustedDevices()->whereNull('revoked_at')->count())->toBe(0);
});

it('enables Inertia history encryption for authenticated pages on secure hosts only', function () {
    $user = User::factory()->create();
    $user->syncRoles([RoleName::OperationsManager->value]);

    $guestResponse = $this->get(route('login'));
    $guestResponse->assertOk();
    expect($guestResponse->viewData('page')['encryptHistory'] ?? false)->toBeFalse();

    $authResponse = $this->actingAs($user)->get(route('home'));
    $authResponse->assertOk();
    expect($authResponse->viewData('page')['encryptHistory'] ?? false)->toBeTrue();
});

it('says which characters a username may use when it refuses one', function (): void {
    $this->post('/login', ['username' => 'ops manager', 'password' => 'password'])
        ->assertSessionHasErrors(['username' => 'Use letters, numbers, dots, dashes or underscores, with no spaces. Start and end with a letter or number.']);
});
