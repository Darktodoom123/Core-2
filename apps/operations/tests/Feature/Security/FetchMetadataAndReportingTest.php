<?php

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\RateLimiter;

uses(RefreshDatabase::class);

/**
 * Evaluate config/session.php under temporary environment variable overrides.
 *
 * @param  array<string, string|null>  $overrides
 * @return array<string, mixed>
 */
function loadSessionConfigWithEnv(array $overrides): array
{
    $originals = [];

    foreach ($overrides as $key => $value) {
        $getenvValue = getenv($key);
        $originals[$key] = [
            'env_exists' => array_key_exists($key, $_ENV),
            'env' => $_ENV[$key] ?? null,
            'server_exists' => array_key_exists($key, $_SERVER),
            'server' => $_SERVER[$key] ?? null,
            'getenv' => $getenvValue === false ? null : $getenvValue,
        ];

        if ($value === null) {
            unset($_ENV[$key], $_SERVER[$key]);
            putenv($key);
        } else {
            $_ENV[$key] = $value;
            $_SERVER[$key] = $value;
            putenv("{$key}={$value}");
        }
    }

    try {
        /** @var array<string, mixed> $loaded */
        $loaded = require config_path('session.php');

        return $loaded;
    } finally {
        foreach ($originals as $key => $original) {
            if ($original['env_exists']) {
                $_ENV[$key] = $original['env'];
            } else {
                unset($_ENV[$key]);
            }

            if ($original['server_exists']) {
                $_SERVER[$key] = $original['server'];
            } else {
                unset($_SERVER[$key]);
            }

            if ($original['getenv'] === null) {
                putenv($key);
            } else {
                putenv("{$key}={$original['getenv']}");
            }
        }
    }
}

it('appends Fetch Metadata headers to Vary while preserving existing tokens like X-Inertia', function (): void {
    $response = $this->get(route('login'));

    $response->assertOk();
    $varyHeader = (string) $response->headers->get('Vary');
    $tokens = array_map('trim', explode(',', $varyHeader));

    expect($tokens)
        ->toContain('X-Inertia')
        ->toContain('Sec-Fetch-Dest')
        ->toContain('Sec-Fetch-Mode')
        ->toContain('Sec-Fetch-Site')
        ->and(count($tokens))->toBe(count(array_unique(array_map('strtolower', $tokens))));
});

it('allows requests with absent, same-origin, or none Sec-Fetch-Site headers', function (array $headers): void {
    $response = $this->withHeaders($headers)->get(route('login'));

    $response->assertOk();
    expect((string) $response->headers->get('Vary'))
        ->toContain('Sec-Fetch-Dest')
        ->toContain('Sec-Fetch-Mode')
        ->toContain('Sec-Fetch-Site');
})->with([
    'absent headers (non-browser/test)' => [[]],
    'same-origin cors' => [[
        'Sec-Fetch-Site' => 'same-origin',
        'Sec-Fetch-Mode' => 'cors',
        'Sec-Fetch-Dest' => 'empty',
    ]],
    'direct navigation (none)' => [[
        'Sec-Fetch-Site' => 'none',
        'Sec-Fetch-Mode' => 'navigate',
        'Sec-Fetch-Dest' => 'document',
    ]],
]);

it('allows top-level cross-site and same-site GET navigations', function (string $site): void {
    $response = $this->withHeaders([
        'Sec-Fetch-Site' => $site,
        'Sec-Fetch-Mode' => 'navigate',
        'Sec-Fetch-Dest' => 'document',
    ])->get(route('login'));

    $response->assertOk();
})->with([
    'cross-site link click' => ['cross-site'],
    'same-site subdomain link click' => ['same-site'],
]);

it('blocks disallowed cross-site and same-site requests with 403 and Vary headers', function (string $method, string $uri, array $headers): void {
    $response = $method === 'POST'
        ? $this->withHeaders($headers)->post($uri)
        : $this->withHeaders($headers)->get($uri);

    $response->assertForbidden();
    expect($response->getContent())->toBe('Forbidden')
        ->and((string) $response->headers->get('Vary'))
        ->toContain('Sec-Fetch-Dest')
        ->toContain('Sec-Fetch-Mode')
        ->toContain('Sec-Fetch-Site');
})->with([
    'cross-site cors fetch' => ['GET', '/login', [
        'Sec-Fetch-Site' => 'cross-site',
        'Sec-Fetch-Mode' => 'cors',
        'Sec-Fetch-Dest' => 'empty',
    ]],
    'same-site subdomain fetch (untrusted subdomain risk)' => ['GET', '/login', [
        'Sec-Fetch-Site' => 'same-site',
        'Sec-Fetch-Mode' => 'cors',
        'Sec-Fetch-Dest' => 'empty',
    ]],
    'cross-site POST form navigation' => ['POST', '/login', [
        'Sec-Fetch-Site' => 'cross-site',
        'Sec-Fetch-Mode' => 'navigate',
        'Sec-Fetch-Dest' => 'document',
    ]],
    'same-site POST form navigation' => ['POST', '/login', [
        'Sec-Fetch-Site' => 'same-site',
        'Sec-Fetch-Mode' => 'navigate',
        'Sec-Fetch-Dest' => 'document',
    ]],
    'cross-site iframe embed' => ['GET', '/login', [
        'Sec-Fetch-Site' => 'cross-site',
        'Sec-Fetch-Mode' => 'navigate',
        'Sec-Fetch-Dest' => 'iframe',
    ]],
    'cross-site frame embed' => ['GET', '/login', [
        'Sec-Fetch-Site' => 'cross-site',
        'Sec-Fetch-Mode' => 'navigate',
        'Sec-Fetch-Dest' => 'frame',
    ]],
    'cross-site object embed' => ['GET', '/login', [
        'Sec-Fetch-Site' => 'cross-site',
        'Sec-Fetch-Mode' => 'navigate',
        'Sec-Fetch-Dest' => 'object',
    ]],
    'same-site embed tag' => ['GET', '/login', [
        'Sec-Fetch-Site' => 'same-site',
        'Sec-Fetch-Mode' => 'navigate',
        'Sec-Fetch-Dest' => 'embed',
    ]],
]);

it('rejects cross-site requests to protected web routes before authentication runs', function (): void {
    // Guest hitting /account normally redirects 302 to login; Fetch Metadata must reject with 403 first.
    $htmlResponse = $this->withHeaders([
        'Sec-Fetch-Site' => 'cross-site',
        'Sec-Fetch-Mode' => 'cors',
        'Sec-Fetch-Dest' => 'empty',
    ])->get('/account');

    $htmlResponse->assertForbidden();
    expect($htmlResponse->getContent())->toBe('Forbidden')
        ->and((string) $htmlResponse->headers->get('Vary'))
        ->toContain('Sec-Fetch-Site');

    // JSON caller hitting /account normally receives 401; Fetch Metadata must reject with JSON 403 first.
    $jsonResponse = $this->withHeaders([
        'Sec-Fetch-Site' => 'cross-site',
        'Sec-Fetch-Mode' => 'cors',
        'Sec-Fetch-Dest' => 'empty',
    ])->getJson('/account');

    $jsonResponse->assertForbidden()
        ->assertJson([
            'error' => 'forbidden',
        ]);
    expect((string) $jsonResponse->headers->get('Vary'))
        ->toContain('Sec-Fetch-Site');
});

it('skips Fetch Metadata enforcement on api routes', function (): void {
    $response = $this->withHeaders([
        'Sec-Fetch-Site' => 'cross-site',
        'Sec-Fetch-Mode' => 'cors',
        'Sec-Fetch-Dest' => 'empty',
    ])->postJson(route('api.v1.auth.login'), [
        'email' => 'invalid@example.com',
        'password' => 'wrong',
    ]);

    $response->assertUnprocessable();
});

it('accepts Reporting API v1 CSP reports cross-site without CSRF and sanitizes URLs and samples', function (): void {
    Log::spy();

    $longSample = str_repeat('alert(1); ', 10);
    $payload = json_encode([
        [
            'type' => 'csp-violation',
            'url' => 'https://ops.example.com/account?token=super-secret#frag',
            'body' => [
                'documentURL' => 'https://user:pass@ops.example.com/account?token=secret-123#section',
                'blockedURL' => 'https://evil.example:8443/xss.js?api_key=leak#hash',
                'effectiveDirective' => 'script-src-elem',
                'violatedDirective' => 'script-src',
                'disposition' => 'enforce',
                'sample' => $longSample,
                'sourceFile' => 'https://ops.example.com/assets/app.js?v=42&secret=nope#line',
                'lineNumber' => 17,
                'columnNumber' => 9,
            ],
        ],
    ], JSON_THROW_ON_ERROR);

    $response = $this->call(
        'POST',
        '/security/csp-report',
        [],
        [],
        [],
        $this->transformHeadersToServerVars([
            'Content-Type' => 'application/reports+json',
            'Sec-Fetch-Site' => 'cross-site',
            'Sec-Fetch-Mode' => 'no-cors',
            'Sec-Fetch-Dest' => 'report',
        ]),
        $payload,
    );

    $response->assertNoContent();
    expect((string) $response->headers->get('Vary'))
        ->toContain('Sec-Fetch-Dest')
        ->toContain('Sec-Fetch-Mode')
        ->toContain('Sec-Fetch-Site');

    Log::shouldHaveReceived('warning')
        ->once()
        ->withArgs(function (string $message, array $context): bool {
            return $message === 'security.csp_violation'
                && $context['format'] === 'reporting-api'
                && $context['type'] === 'csp-violation'
                && $context['document_url'] === 'https://ops.example.com/account'
                && $context['blocked_url'] === 'https://evil.example:8443/xss.js'
                && $context['source_file'] === 'https://ops.example.com/assets/app.js'
                && $context['effective_directive'] === 'script-src-elem'
                && $context['violated_directive'] === 'script-src'
                && $context['disposition'] === 'enforce'
                && $context['line_number'] === 17
                && $context['column_number'] === 9
                && is_string($context['sample'])
                && mb_strlen($context['sample']) === 40
                && ! str_contains((string) $context['document_url'], 'secret')
                && ! str_contains((string) $context['document_url'], 'pass')
                && ! str_contains((string) $context['blocked_url'], 'api_key');
        });
});

it('accepts legacy application/csp-report payloads and sanitizes sensitive URL components', function (): void {
    Log::spy();

    $payload = json_encode([
        'csp-report' => [
            'document-uri' => 'https://ops.example.com/login?reset=secret#top',
            'blocked-uri' => 'inline',
            'effective-directive' => 'script-src',
            'violated-directive' => "script-src 'self'",
            'disposition' => 'report',
            'script-sample' => 'document.write("0123456789012345678901234567890123456789")',
            'source-file' => 'data:text/javascript;base64,YWxlcnQoMSk=',
            'line-number' => 4,
            'column-number' => 2,
        ],
    ], JSON_THROW_ON_ERROR);

    $response = $this->call(
        'POST',
        '/security/csp-report',
        [],
        [],
        [],
        $this->transformHeadersToServerVars([
            'Content-Type' => 'application/csp-report',
        ]),
        $payload,
    );

    $response->assertNoContent();

    Log::shouldHaveReceived('warning')
        ->once()
        ->withArgs(function (string $message, array $context): bool {
            return $message === 'security.csp_violation'
                && $context['format'] === 'csp-report'
                && $context['document_url'] === 'https://ops.example.com/login'
                && $context['blocked_url'] === 'inline'
                && $context['source_file'] === 'data:'
                && $context['effective_directive'] === 'script-src'
                && $context['disposition'] === 'report'
                && $context['line_number'] === 4
                && $context['column_number'] === 2
                && is_string($context['sample'])
                && mb_strlen($context['sample']) === 40;
        });
});

it('caps logged CSP reports at 5 per request batch', function (): void {
    Log::spy();

    $batch = [];
    for ($i = 0; $i < 8; $i++) {
        $batch[] = [
            'type' => 'csp-violation',
            'body' => [
                'documentURL' => "https://ops.example.com/page-{$i}?token=secret",
                'blockedURL' => 'https://evil.example/a.js',
                'effectiveDirective' => 'script-src',
            ],
        ];
    }

    $response = $this->call(
        'POST',
        '/security/csp-report',
        [],
        [],
        [],
        $this->transformHeadersToServerVars([
            'Content-Type' => 'application/reports+json',
        ]),
        json_encode($batch, JSON_THROW_ON_ERROR),
    );

    $response->assertNoContent();
    Log::shouldHaveReceived('warning')->times(5);
});

it('rejects oversized CSP report payloads over 32 KiB with 413', function (): void {
    Log::spy();

    $oversizedPayload = str_repeat('a', 32769);

    $response = $this->call(
        'POST',
        '/security/csp-report',
        [],
        [],
        [],
        $this->transformHeadersToServerVars([
            'Content-Type' => 'application/reports+json',
        ]),
        $oversizedPayload,
    );

    $response->assertStatus(413);
    Log::shouldNotHaveReceived('warning');
});

it('returns 204 silently for malformed JSON CSP reports and enforces rate limiting', function (): void {
    Log::spy();

    $malformed = $this->call(
        'POST',
        '/security/csp-report',
        [],
        [],
        [],
        $this->transformHeadersToServerVars([
            'Content-Type' => 'application/reports+json',
        ]),
        '{not-valid-json',
    );

    $malformed->assertNoContent();
    Log::shouldNotHaveReceived('warning');

    // Clear throttle buckets and verify 30/min limit triggers 429 on request 31.
    $ip = '198.51.100.77';
    RateLimiter::clear('csp-report'.sha1('|'.$ip));

    for ($attempt = 0; $attempt < 30; $attempt++) {
        $this->call('POST', '/security/csp-report', [], [], [], ['REMOTE_ADDR' => $ip], '[]')
            ->assertNoContent();
    }

    $this->call('POST', '/security/csp-report', [], [], [], ['REMOTE_ADDR' => $ip], '[]')
        ->assertTooManyRequests();
});

it('applies HTTPS-gated __Host- and __Secure- session cookie prefixes while keeping local HTTP unprefixed', function (): void {
    $prodHost = loadSessionConfigWithEnv([
        'APP_ENV' => 'production',
        'APP_NAME' => 'Core-2',
        'SESSION_COOKIE' => null,
        'SESSION_SECURE_COOKIE' => null,
        'SESSION_DOMAIN' => null,
        'SESSION_PATH' => '/',
    ]);
    expect($prodHost['cookie'])->toBe('__Host-core-2-session')
        ->and($prodHost['secure'])->toBeTrue();

    $prodDomain = loadSessionConfigWithEnv([
        'APP_ENV' => 'production',
        'APP_NAME' => 'Core-2',
        'SESSION_COOKIE' => null,
        'SESSION_SECURE_COOKIE' => null,
        'SESSION_DOMAIN' => '.alibaton-ph.com',
        'SESSION_PATH' => '/',
    ]);
    expect($prodDomain['cookie'])->toBe('__Secure-core-2-session');

    $prodNonRootPath = loadSessionConfigWithEnv([
        'APP_ENV' => 'production',
        'APP_NAME' => 'Core-2',
        'SESSION_COOKIE' => null,
        'SESSION_SECURE_COOKIE' => null,
        'SESSION_DOMAIN' => null,
        'SESSION_PATH' => '/ops',
    ]);
    expect($prodNonRootPath['cookie'])->toBe('__Secure-core-2-session');

    $localHttp = loadSessionConfigWithEnv([
        'APP_ENV' => 'local',
        'APP_NAME' => 'Core-2',
        'SESSION_COOKIE' => null,
        'SESSION_SECURE_COOKIE' => null,
        'SESSION_DOMAIN' => null,
        'SESSION_PATH' => '/',
    ]);
    expect($localHttp['cookie'])->toBe('core-2-session')
        ->and($localHttp['secure'])->toBeFalse();

    $explicitOverride = loadSessionConfigWithEnv([
        'APP_ENV' => 'production',
        'APP_NAME' => 'Core-2',
        'SESSION_COOKIE' => 'custom-session-name',
        'SESSION_SECURE_COOKIE' => 'true',
        'SESSION_DOMAIN' => null,
        'SESSION_PATH' => '/',
    ]);
    expect($explicitOverride['cookie'])->toBe('custom-session-name');
});
