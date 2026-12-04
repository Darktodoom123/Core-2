<?php

use App\Platform\Identity\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

it('sets required security headers and strips information disclosure headers on web requests', function (): void {
    $response = $this->get(route('login'));

    $response->assertOk();
    $response->assertHeader('X-Frame-Options', 'SAMEORIGIN');
    $response->assertHeader('X-Content-Type-Options', 'nosniff');
    $response->assertHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    $response->assertHeader('Cross-Origin-Opener-Policy', 'same-origin');
    $response->assertHeader('Cross-Origin-Resource-Policy', 'same-origin');
    $permissionsPolicy = (string) $response->headers->get('Permissions-Policy');
    expect($permissionsPolicy)
        ->toContain('camera=(self)')
        ->toContain('geolocation=(self)')
        ->toContain('microphone=()')
        ->toContain('payment=()');
    $response->assertHeaderMissing('X-Powered-By');
    $response->assertHeaderMissing('Server');
    expect((string) $response->headers->get('Cache-Control'))
        ->not->toContain('no-store');
});

it('enforces security headers on authenticated web requests', function (): void {
    $user = User::factory()->create();

    $response = $this->actingAs($user)->get(route('home'));

    $response->assertOk();
    $response->assertHeader('X-Frame-Options', 'SAMEORIGIN');
    $response->assertHeader('X-Content-Type-Options', 'nosniff');
    $response->assertHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    $response->assertHeader('Cross-Origin-Opener-Policy', 'same-origin');
    $response->assertHeader('Cross-Origin-Resource-Policy', 'same-origin');
    $response->assertHeaderMissing('X-Powered-By');
    expect((string) $response->headers->get('Cache-Control'))
        ->toContain('no-store')
        ->toContain('private');
});

it('enforces security headers on error and 404 responses', function (): void {
    $response = $this->get('/non-existent-page-for-security-test');

    $response->assertNotFound();
    $response->assertHeader('X-Frame-Options', 'SAMEORIGIN');
    $response->assertHeader('X-Content-Type-Options', 'nosniff');
    $response->assertHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    $response->assertHeader('Cross-Origin-Opener-Policy', 'same-origin');
    $response->assertHeader('Cross-Origin-Resource-Policy', 'same-origin');
    $response->assertHeaderMissing('X-Powered-By');
});

it('enforces security headers and strips information disclosure headers on api requests', function (): void {
    $response = $this->postJson(route('api.v1.auth.login'), [
        'email' => 'invalid@example.com',
        'password' => 'invalid-password',
    ]);

    $response->assertUnprocessable();
    $response->assertHeader('X-Frame-Options', 'SAMEORIGIN');
    $response->assertHeader('X-Content-Type-Options', 'nosniff');
    $response->assertHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    $response->assertHeader('Cross-Origin-Opener-Policy', 'same-origin');
    $response->assertHeader('Cross-Origin-Resource-Policy', 'same-origin');
    $response->assertHeaderMissing('X-Powered-By');
    $response->assertHeaderMissing('Server');
    expect((string) $response->headers->get('Cache-Control'))
        ->not->toContain('no-store');
});

it('applies Strict-Transport-Security header when request is served over HTTPS', function (): void {
    $response = $this->get('https://localhost/login');

    $response->assertOk();
    $response->assertHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
});

it('attaches hardened Content-Security-Policy with nonce and externalized theme script when enabled', function (): void {
    config([
        'security.csp.enabled' => true,
        'app.url' => 'https://core-2.alibaton-ph.com',
    ]);

    $response = $this->get(route('login'));

    $response->assertOk();
    $csp = (string) $response->headers->get('Content-Security-Policy');
    expect($csp)->not->toBeEmpty()
        ->and($csp)->toContain("default-src 'self'")
        ->and($csp)->toMatch("/script-src 'self' 'nonce-[A-Za-z0-9]+'[^;]*/")
        ->and($csp)->toContain("style-src 'self' 'unsafe-inline' https://fonts.bunny.net")
        ->and($csp)->toContain("font-src 'self' data: https://fonts.bunny.net")
        ->and($csp)->toContain("img-src 'self' data: blob: https://*.stadiamaps.com")
        ->and($csp)->toContain("connect-src 'self' data: blob: https://*.stadiamaps.com")
        ->and($csp)->toContain("worker-src 'self' blob:")
        ->and($csp)->toContain("object-src 'none'")
        ->and($csp)->toContain("frame-src 'self'")
        ->and($csp)->toContain("frame-ancestors 'self'")
        ->and($csp)->toContain("base-uri 'self'")
        ->and($csp)->toContain("form-action 'self'")
        ->and($csp)->not->toContain("'unsafe-eval'")
        ->and($csp)->not->toContain('localhost')
        ->and($csp)->not->toContain('127.0.0.1');

    // Verify script-src does not permit unsafe-inline or wildcard https:
    preg_match('/script-src ([^;]+)/', $csp, $scriptSrcMatch);
    expect($scriptSrcMatch[1] ?? '')
        ->not->toContain("'unsafe-inline'")
        ->not->toContain("'unsafe-eval'")
        ->not->toContain('https:');

    // Verify bare scheme wildcards are absent from connect-src and img-src
    preg_match('/connect-src ([^;]+)/', $csp, $connectSrcMatch);
    expect(explode(' ', $connectSrcMatch[1] ?? ''))
        ->not->toContain('http:')
        ->not->toContain('https:')
        ->not->toContain('ws:')
        ->not->toContain('wss:');

    preg_match('/img-src ([^;]+)/', $csp, $imgSrcMatch);
    expect(explode(' ', $imgSrcMatch[1] ?? ''))
        ->not->toContain('http:')
        ->not->toContain('https:');

    // Verify theme script is externalized and receives the request nonce
    preg_match("/'nonce-([A-Za-z0-9]+)'/", $scriptSrcMatch[1] ?? '', $nonceMatch);
    $nonce = $nonceMatch[1] ?? '';
    expect($nonce)->not->toBeEmpty();

    $html = (string) $response->getContent();
    expect($html)
        ->toContain('src="/js/theme-init.js"')
        ->toContain('nonce="'.$nonce.'"')
        ->not->toContain('core2-theme-preference');
});

it('enables Content-Security-Policy by default in production without localhost origins', function (): void {
    app()->detectEnvironment(static fn (): string => 'production');
    config([
        'security.csp.enabled' => null,
        'app.url' => 'https://ops.example.com',
    ]);

    $response = $this->get(route('login'));

    $response->assertOk();
    $csp = (string) $response->headers->get('Content-Security-Policy');
    expect($csp)
        ->toContain("default-src 'self'")
        ->toContain('https://ops.example.com')
        ->toContain('wss://ops.example.com')
        ->not->toContain("'unsafe-eval'")
        ->not->toContain('localhost')
        ->not->toContain('127.0.0.1');
});

it('includes configured Reverb, R2 storage, and custom map style origins in CSP', function (): void {
    config([
        'security.csp.enabled' => true,
        'app.url' => 'https://ops.example.com',
        'services.reverb_client.host' => 'ws.example.com',
        'services.reverb_client.port' => '8443',
        'services.reverb_client.scheme' => 'https',
        'filesystems.disks.r2.url' => 'https://pub-media.r2.dev',
        'filesystems.disks.r2-private.endpoint' => 'https://acct123.r2.cloudflarestorage.com',
        'map.style_url' => 'https://maps.example.org/style.json',
    ]);

    $response = $this->get(route('login'));

    $response->assertOk();
    $csp = (string) $response->headers->get('Content-Security-Policy');

    expect($csp)
        ->toContain('wss://ws.example.com:8443')
        ->toContain('https://ws.example.com:8443')
        ->toContain('https://pub-media.r2.dev')
        ->toContain('https://acct123.r2.cloudflarestorage.com')
        ->toContain('https://maps.example.org');
});

it('renders runtime app-name and map meta tags without exposing the server-side geocoding key', function (): void {
    config([
        'app.name' => 'Alibaton Core-2',
        'services.geocoding.stadia_key' => 'server-only-geocoding-secret',
        'map' => [
            'provider' => 'stadia',
            'plan' => 'starter',
            'use_case' => 'commercial',
            'style_url' => 'https://tiles.stadiamaps.com/styles/custom.json',
            'attribution' => 'Alibaton Ops Maps',
            'stadia_api_key' => null,
        ],
    ]);

    $response = $this->get(route('login'));

    $response->assertOk();
    $html = $response->getContent();
    expect($html)->toBeString()
        ->toContain('<meta name="app-name" content="Alibaton Core-2">')
        ->toContain('<meta name="map-provider" content="stadia">')
        ->toContain('<meta name="map-plan" content="starter">')
        ->toContain('<meta name="map-use-case" content="commercial">')
        ->toContain('<meta name="map-style-url" content="https://tiles.stadiamaps.com/styles/custom.json">')
        ->toContain('<meta name="map-attribution" content="Alibaton Ops Maps">')
        ->not->toContain('map-stadia-api-key')
        ->not->toContain('server-only-geocoding-secret');
});

it('includes localhost origins in CSP only in local environment', function (): void {
    app()->detectEnvironment(static fn (): string => 'local');
    config(['security.csp.enabled' => true]);

    $response = $this->get(route('login'));

    $response->assertOk();
    $csp = (string) $response->headers->get('Content-Security-Policy');
    expect($csp)
        ->toContain('http://localhost:*')
        ->toContain('ws://localhost:*');
});

it('allows custom Content-Security-Policy overrides via configuration', function (): void {
    $customCsp = "default-src 'self'; script-src 'self' 'nonce-12345'; frame-ancestors 'none';";
    config(['security.headers.content_security_policy' => $customCsp]);

    $response = $this->get(route('login'));

    $response->assertOk();
    $response->assertHeader('Content-Security-Policy', $customCsp);
});

it('emits Content-Security-Policy-Report-Only with active nonce when report_only is enabled', function (): void {
    config([
        'security.csp.enabled' => true,
        'security.csp_options.report_only' => true,
        'app.url' => 'https://core-2.alibaton-ph.com',
    ]);

    $response = $this->get(route('login'));

    $response->assertOk();
    $response->assertHeaderMissing('Content-Security-Policy');
    $reportOnly = (string) $response->headers->get('Content-Security-Policy-Report-Only');
    expect($reportOnly)->not->toBeEmpty()
        ->and($reportOnly)->toContain("default-src 'self'")
        ->and($reportOnly)->toMatch("/script-src 'self' 'nonce-[A-Za-z0-9]+'[^;]*/");

    preg_match("/'nonce-([A-Za-z0-9]+)'/", $reportOnly, $nonceMatch);
    $nonce = $nonceMatch[1] ?? '';
    expect($nonce)->not->toBeEmpty()
        ->and((string) $response->getContent())->toContain('nonce="'.$nonce.'"');
});

it('allows custom security header value overrides via configuration', function (): void {
    config([
        'security.headers.x_frame_options' => 'DENY',
        'security.headers.referrer_policy' => 'no-referrer',
        'security.headers.permissions_policy' => 'camera=(), microphone=()',
        'security.headers.cross_origin_opener_policy' => 'same-origin-allow-popups',
        'security.headers.cross_origin_resource_policy' => 'same-site',
    ]);

    $response = $this->get(route('login'));

    $response->assertOk();
    $response->assertHeader('X-Frame-Options', 'DENY');
    $response->assertHeader('Referrer-Policy', 'no-referrer');
    $response->assertHeader('Permissions-Policy', 'camera=(), microphone=()');
    $response->assertHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    $response->assertHeader('Cross-Origin-Resource-Policy', 'same-site');
});

it('projects only allowlisted auth.user fields into Inertia page payloads', function (): void {
    $user = User::factory()->create([
        'phone' => '+639171234567',
        'email_otp_enabled' => true,
    ]);
    $user->load('roles', 'trustedDevices');

    $response = $this->actingAs($user)->get(route('home'));

    $response->assertOk();

    /** @var array<string, mixed>|null $sharedUser */
    $sharedUser = $response->viewData('page')['props']['auth']['user'] ?? null;

    expect($sharedUser)->toBeArray()
        ->and(array_keys($sharedUser))->toBe([
            'id',
            'name',
            'username',
            'email',
            'email_verified_at',
            'is_active',
        ])
        ->and($sharedUser['id'])->toBe($user->id)
        ->and($sharedUser['username'])->toBe($user->username)
        ->and($sharedUser)->not->toHaveKeys([
            'password',
            'remember_token',
            'phone',
            'email_otp_enabled',
            'suspended_at',
            'roles',
            'permissions',
            'trusted_devices',
        ]);
});

it('honors X-Forwarded-Proto from trusted proxies while ignoring spoofed X-Forwarded-Host', function (): void {
    config(['trustedproxy.proxies' => '127.0.0.1']);

    $response = $this
        ->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
        ->withHeaders([
            'X-Forwarded-Proto' => 'https',
            'X-Forwarded-Host' => 'evil.example',
            'X-Forwarded-For' => '203.0.113.42',
        ])
        ->get('http://core-2.alibaton-ph.com/');

    $response->assertRedirect('https://core-2.alibaton-ph.com/login');
    expect((string) $response->headers->get('Location'))
        ->not->toContain('evil.example');
    $response->assertHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
});

it('emits Reporting-Endpoints, report-to, and report-sample in CSP when reporting is enabled', function (): void {
    config([
        'security.csp.enabled' => true,
        'security.csp_options.reporting_enabled' => true,
        'security.csp_options.report_endpoint' => '/security/csp-report',
        'app.url' => 'https://core-2.alibaton-ph.com',
    ]);

    $response = $this->get(route('login'));

    $response->assertOk();
    $response->assertHeader('Reporting-Endpoints', 'csp-endpoint="https://core-2.alibaton-ph.com/security/csp-report"');

    $csp = (string) $response->headers->get('Content-Security-Policy');
    expect($csp)
        ->toMatch("/script-src 'self' 'nonce-[A-Za-z0-9]+' 'report-sample'/")
        ->toContain('report-to csp-endpoint')
        ->not->toContain('require-trusted-types-for');
});

it('supports optional Trusted Types, absolute HTTPS report endpoints, fallback host resolution, and disabling CSP reporting', function (): void {
    config([
        'security.csp.enabled' => true,
        'security.csp_options.trusted_types_enabled' => true,
        'security.csp_options.reporting_enabled' => true,
        'security.csp_options.report_endpoint' => 'https://reports.alibaton-ph.com/csp',
    ]);

    $httpsEndpointResponse = $this->get(route('login'));
    $httpsEndpointResponse->assertOk();
    $httpsEndpointResponse->assertHeader('Reporting-Endpoints', 'csp-endpoint="https://reports.alibaton-ph.com/csp"');
    expect((string) $httpsEndpointResponse->headers->get('Content-Security-Policy'))
        ->toContain("require-trusted-types-for 'script'")
        ->toContain('report-to csp-endpoint');

    // Empty app.url falls back to request scheme and host for relative endpoints.
    config([
        'app.url' => '',
        'security.csp_options.report_endpoint' => '/security/csp-report',
    ]);
    $fallbackResponse = $this->get('https://ops.alibaton-ph.com/login');
    $fallbackResponse->assertOk();
    $fallbackResponse->assertHeader('Reporting-Endpoints', 'csp-endpoint="https://ops.alibaton-ph.com/security/csp-report"');

    // Non-HTTPS absolute report endpoints are rejected.
    config([
        'security.csp_options.report_endpoint' => 'http://insecure.example.com/csp',
    ]);
    $insecureResponse = $this->get(route('login'));
    $insecureResponse->assertOk();
    $insecureResponse->assertHeaderMissing('Reporting-Endpoints');
    expect((string) $insecureResponse->headers->get('Content-Security-Policy'))
        ->not->toContain('report-to');

    // Disabling reporting omits Reporting-Endpoints and report-to.
    config([
        'security.csp_options.reporting_enabled' => false,
        'security.csp_options.report_endpoint' => '/security/csp-report',
    ]);
    $disabledResponse = $this->get(route('login'));
    $disabledResponse->assertOk();
    $disabledResponse->assertHeaderMissing('Reporting-Endpoints');
    expect((string) $disabledResponse->headers->get('Content-Security-Policy'))
        ->not->toContain('report-to');
});

it('gates the map-stadia-api-key meta tag strictly to authenticated users', function (): void {
    config([
        'map' => [
            'provider' => 'stadia',
            'plan' => 'starter',
            'use_case' => 'commercial',
            'style_url' => 'https://tiles.stadiamaps.com/styles/custom.json',
            'attribution' => 'Alibaton Ops Maps',
            'stadia_api_key' => 'browser-stadia-runtime-key-123',
        ],
    ]);

    $guestResponse = $this->get(route('login'));
    $guestResponse->assertOk();
    expect((string) $guestResponse->getContent())
        ->toContain('<meta name="map-provider" content="stadia">')
        ->not->toContain('map-stadia-api-key')
        ->not->toContain('browser-stadia-runtime-key-123');

    $user = User::factory()->create();
    $authResponse = $this->actingAs($user)->get(route('home'));
    $authResponse->assertOk();
    expect((string) $authResponse->getContent())
        ->toContain('<meta name="map-stadia-api-key" content="browser-stadia-runtime-key-123">');
});
