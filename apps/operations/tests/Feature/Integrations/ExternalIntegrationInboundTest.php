<?php

declare(strict_types=1);

use App\Platform\Identity\Models\User;
use App\Platform\Integrations\Http\Middleware\VerifyExternalServiceSignature;
use App\Platform\Integrations\Support\HmacRequestSigner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

const TEST_CORE1_SECRET = '9f8e7d6c5b4a392817263544536271809f8e7d6c';
const TEST_CORE1_PREVIOUS_SECRET = '1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d';
const TEST_CORE3_SECRET = '0f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c';

beforeEach(function (): void {
    RateLimiter::clear('integrations:ip:127.0.0.1');
    RateLimiter::clear('integrations:failed_auth:127.0.0.1');
    RateLimiter::clear('integrations:peer:core1');
    RateLimiter::clear('integrations:peer:core3');

    config([
        'integrations.tolerance_seconds' => 300,
        'integrations.max_payload_bytes' => 262144,
        'integrations.ingress_ip_rate_limit_per_minute' => 300,
        'integrations.failed_auth_rate_limit_per_minute' => 30,
        'integrations.peers.core1.enabled' => true,
        'integrations.peers.core1.inbound_enabled' => true,
        'integrations.peers.core1.signing_secret' => TEST_CORE1_SECRET,
        'integrations.peers.core1.previous_signing_secret' => '',
        'integrations.peers.core1.previous_signing_secret_expires_at' => '',
        'integrations.peers.core1.rate_limit_per_minute' => 120,
        'integrations.peers.core1.allowed_scopes' => ['ping'],
        'integrations.peers.core3.enabled' => true,
        'integrations.peers.core3.inbound_enabled' => true,
        'integrations.peers.core3.signing_secret' => TEST_CORE3_SECRET,
        'integrations.peers.core3.previous_signing_secret' => '',
        'integrations.peers.core3.previous_signing_secret_expires_at' => '',
        'integrations.peers.core3.rate_limit_per_minute' => 120,
        'integrations.peers.core3.allowed_scopes' => ['ping'],
        'integrations.peers.core4.enabled' => false,
        'integrations.peers.core4.signing_secret' => '',
    ]);
});

/**
 * Build signed CORE2-INT-V1 headers for a test request.
 *
 * @return array<string, string>
 */
function signedIntegrationHeaders(
    string $peer,
    string $method,
    string $uri,
    string $secret,
    string $rawBody = '',
    ?string $idempotencyKey = null,
    ?int $timestamp = null,
): array {
    return app(HmacRequestSigner::class)
        ->sign(
            serviceName: $peer,
            method: $method,
            path: $uri,
            secret: $secret,
            rawBody: $rawBody,
            idempotencyKey: $idempotencyKey,
            timestamp: $timestamp,
        )
        ->headers;
}

it('authenticates signed GET /api/integrations/v1/ping with unsorted dotted query params and sets no-store headers', function (): void {
    $uri = '/api/integrations/v1/ping?z=two&filter.status=active&a=one';
    $headers = signedIntegrationHeaders('core1', 'GET', $uri, TEST_CORE1_SECRET);

    $response = $this->withHeaders($headers)->get($uri);

    $response->assertOk()
        ->assertHeader('Pragma', 'no-cache')
        ->assertHeader('X-Request-Id')
        ->assertJsonPath('data.status', 'ok')
        ->assertJsonPath('data.service', 'core2-operations')
        ->assertJsonPath('data.protocol_version', 'CORE2-INT-V1')
        ->assertJsonPath('data.peer', 'core1')
        ->assertJsonPath('data.scope', 'ping')
        ->assertJsonPath('data.method', 'GET')
        ->assertJsonPath('data.key_slot', 'primary')
        ->assertJsonPath('data.tolerance_window_seconds', 300)
        ->assertJsonMissingPath('data.peers')
        ->assertJsonMissingPath('data.secrets');

    expect((string) $response->headers->get('Cache-Control'))
        ->toContain('no-store')
        ->toContain('private');
    expect(User::query()->count())->toBe(0);
});

it('authenticates signed POST /api/integrations/v1/ping with optional UUID Idempotency-Key validation and never reflects body', function (): void {
    $uri = '/api/integrations/v1/ping';
    $body = json_encode(['probe' => 'staging', 'secret_echo' => 'must-not-appear'], JSON_THROW_ON_ERROR);
    $idempotencyKey = (string) Str::uuid();
    $headers = signedIntegrationHeaders('core1', 'POST', $uri, TEST_CORE1_SECRET, $body, $idempotencyKey);

    $response = $this->call('POST', $uri, [], [], [], array_merge([
        'CONTENT_TYPE' => 'application/json',
    ], collect($headers)->mapWithKeys(fn (string $v, string $k): array => ['HTTP_'.strtoupper(str_replace('-', '_', $k)) => $v])->all()), $body);

    $response->assertOk()
        ->assertJsonPath('data.method', 'POST')
        ->assertJsonPath('data.peer', 'core1')
        ->assertJsonPath('data.idempotency_key', strtolower($idempotencyKey))
        ->assertJsonMissing(['secret_echo' => 'must-not-appear']);

    // Omitted Idempotency-Key succeeds with null
    $headersNoKey = signedIntegrationHeaders('core1', 'POST', $uri, TEST_CORE1_SECRET, $body);
    $responseNoKey = $this->call('POST', $uri, [], [], [], array_merge([
        'CONTENT_TYPE' => 'application/json',
    ], collect($headersNoKey)->mapWithKeys(fn (string $v, string $k): array => ['HTTP_'.strtoupper(str_replace('-', '_', $k)) => $v])->all()), $body);

    $responseNoKey->assertOk()->assertJsonPath('data.idempotency_key', null);

    // Malformed Idempotency-Key (even with valid HMAC) returns 422
    $headersBadUuid = signedIntegrationHeaders('core1', 'POST', $uri, TEST_CORE1_SECRET, $body, 'not-a-valid-uuid');
    $responseBadUuid = $this->call('POST', $uri, [], [], [], array_merge([
        'CONTENT_TYPE' => 'application/json',
    ], collect($headersBadUuid)->mapWithKeys(fn (string $v, string $k): array => ['HTTP_'.strtoupper(str_replace('-', '_', $k)) => $v])->all()), $body);

    $responseBadUuid->assertStatus(422)
        ->assertJsonPath('error', 'validation_failed');
});

it('supports zero-downtime key rotation via previous_signing_secret and rejects expired rotation secrets', function (): void {
    config([
        'integrations.peers.core1.previous_signing_secret' => TEST_CORE1_PREVIOUS_SECRET,
        'integrations.peers.core1.previous_signing_secret_expires_at' => now()->addHour()->toIso8601String(),
    ]);

    Log::shouldReceive('warning')
        ->once()
        ->withArgs(static fn (string $message, array $context): bool => $message === 'integration.inbound.previous_secret_used'
            && ($context['peer'] ?? null) === 'core1'
            && ! isset($context['secret']));

    $uri = '/api/integrations/v1/ping';
    $headers = signedIntegrationHeaders('core1', 'GET', $uri, TEST_CORE1_PREVIOUS_SECRET);

    $this->withHeaders($headers)
        ->get($uri)
        ->assertOk()
        ->assertJsonPath('data.key_slot', 'previous');

    // Expire previous secret
    config([
        'integrations.peers.core1.previous_signing_secret_expires_at' => now()->subMinute()->toIso8601String(),
    ]);

    Log::shouldReceive('warning')
        ->once()
        ->withArgs(static fn (string $message, array $context): bool => $message === 'integration.inbound.rejected'
            && ($context['reason'] ?? null) === 'signature_mismatch');

    $this->withHeaders($headers)
        ->get($uri)
        ->assertStatus(401)
        ->assertJsonPath('error', 'integration_unauthorized');
});

it('returns uniform anti-oracle 401 integration_unauthorized across unknown peer, disabled peer, wrong secret, timestamp skew, body tamper, and header swaps', function (): void {
    $uri = '/api/integrations/v1/ping';

    // 1. Unknown peer
    $unknownHeaders = signedIntegrationHeaders('core99', 'GET', $uri, TEST_CORE1_SECRET);
    $rUnknown = $this->withHeaders($unknownHeaders)->get($uri);

    // 2. Disabled peer (even with empty secret in config!)
    $disabledHeaders = signedIntegrationHeaders('core4', 'GET', $uri, TEST_CORE1_SECRET);
    $rDisabled = $this->withHeaders($disabledHeaders)->get($uri);

    // 3. Inbound-disabled peer
    config(['integrations.peers.core3.inbound_enabled' => false]);
    $inboundOffHeaders = signedIntegrationHeaders('core3', 'GET', $uri, TEST_CORE3_SECRET);
    $rInboundOff = $this->withHeaders($inboundOffHeaders)->get($uri);
    config(['integrations.peers.core3.inbound_enabled' => true]);

    // 4. Wrong secret
    $wrongSecretHeaders = signedIntegrationHeaders('core1', 'GET', $uri, TEST_CORE3_SECRET);
    $rWrongSecret = $this->withHeaders($wrongSecretHeaders)->get($uri);

    // 5. Expired timestamp (-301s) and future timestamp (+301s)
    $expiredHeaders = signedIntegrationHeaders('core1', 'GET', $uri, TEST_CORE1_SECRET, '', null, time() - 301);
    $rExpired = $this->withHeaders($expiredHeaders)->get($uri);

    $futureHeaders = signedIntegrationHeaders('core1', 'GET', $uri, TEST_CORE1_SECRET, '', null, time() + 301);
    $rFuture = $this->withHeaders($futureHeaders)->get($uri);

    // 6. Malformed timestamps (float, scientific, signed)
    $floatHeaders = signedIntegrationHeaders('core1', 'GET', $uri, TEST_CORE1_SECRET);
    $floatHeaders['X-Timestamp'] = time().'.5';
    $rFloat = $this->withHeaders($floatHeaders)->get($uri);

    $sciHeaders = signedIntegrationHeaders('core1', 'GET', $uri, TEST_CORE1_SECRET);
    $sciHeaders['X-Timestamp'] = '1.76e9';
    $rSci = $this->withHeaders($sciHeaders)->get($uri);

    // 7. Body tamper after signing
    $originalBody = '{"step":1}';
    $tamperedBody = '{"step":2}';
    $tamperHeaders = signedIntegrationHeaders('core1', 'POST', $uri, TEST_CORE1_SECRET, $originalBody);
    $rTamper = $this->call('POST', $uri, [], [], [], array_merge([
        'CONTENT_TYPE' => 'application/json',
    ], collect($tamperHeaders)->mapWithKeys(fn (string $v, string $k): array => ['HTTP_'.strtoupper(str_replace('-', '_', $k)) => $v])->all()), $tamperedBody);

    // 8. Swapped X-Service-Name
    $swappedPeerHeaders = signedIntegrationHeaders('core1', 'GET', $uri, TEST_CORE1_SECRET);
    $swappedPeerHeaders['X-Service-Name'] = 'core3';
    $rSwappedPeer = $this->withHeaders($swappedPeerHeaders)->get($uri);

    // 9. Swapped Idempotency-Key within 300s window
    $key1 = (string) Str::uuid();
    $key2 = (string) Str::uuid();
    $swappedKeyHeaders = signedIntegrationHeaders('core1', 'POST', $uri, TEST_CORE1_SECRET, $originalBody, $key1);
    $swappedKeyHeaders['Idempotency-Key'] = $key2;
    $rSwappedKey = $this->call('POST', $uri, [], [], [], array_merge([
        'CONTENT_TYPE' => 'application/json',
    ], collect($swappedKeyHeaders)->mapWithKeys(fn (string $v, string $k): array => ['HTTP_'.strtoupper(str_replace('-', '_', $k)) => $v])->all()), $originalBody);

    // 10. Uppercase hex signature rejected
    $upperSigHeaders = signedIntegrationHeaders('core1', 'GET', $uri, TEST_CORE1_SECRET);
    $upperSigHeaders['X-Signature'] = strtoupper($upperSigHeaders['X-Signature']);
    $rUpperSig = $this->withHeaders($upperSigHeaders)->get($uri);

    // 11. GET request carrying non-empty body even with empty-body digest (closes GET smuggling bypass)
    $getBodyHeaders = signedIntegrationHeaders('core1', 'GET', $uri, TEST_CORE1_SECRET, '');
    $rGetBody = $this->call('GET', $uri, [], [], [], array_merge([
        'CONTENT_TYPE' => 'application/json',
    ], collect($getBodyHeaders)->mapWithKeys(fn (string $v, string $k): array => ['HTTP_'.strtoupper(str_replace('-', '_', $k)) => $v])->all()), '{"smuggled":true}');

    // 12. Comma-folded / duplicate Idempotency-Key header rejected at 401
    $foldedKeyHeaders = signedIntegrationHeaders('core1', 'GET', $uri, TEST_CORE1_SECRET);
    $foldedKeyHeaders['Idempotency-Key'] = ((string) Str::uuid()).', '.((string) Str::uuid());
    $rFoldedKey = $this->withHeaders($foldedKeyHeaders)->get($uri);

    // 13. Multi-valued duplicate auth headers rejected directly by middleware
    $dupRequest = Request::create($uri, 'GET');
    foreach (signedIntegrationHeaders('core1', 'GET', $uri, TEST_CORE1_SECRET) as $headerName => $headerValue) {
        $dupRequest->headers->set($headerName, $headerValue);
    }
    $dupRequest->headers->set('X-Service-Name', ['core1', 'core3']);
    $dupResponse = app(VerifyExternalServiceSignature::class)
        ->handle($dupRequest, static fn () => response()->json(['ok' => true]), 'ping');

    expect($dupResponse->getStatusCode())->toBe(401)
        ->and(json_decode((string) $dupResponse->getContent(), true)['error'] ?? null)->toBe('integration_unauthorized');

    $responses = [
        $rUnknown,
        $rDisabled,
        $rInboundOff,
        $rWrongSecret,
        $rExpired,
        $rFuture,
        $rFloat,
        $rSci,
        $rTamper,
        $rSwappedPeer,
        $rSwappedKey,
        $rUpperSig,
        $rGetBody,
        $rFoldedKey,
    ];

    foreach ($responses as $resp) {
        $resp->assertStatus(401)
            ->assertJsonPath('error', 'integration_unauthorized')
            ->assertJsonPath('message', 'Invalid or missing service authentication.')
            ->assertJsonStructure(['message', 'error', 'request_id']);

        expect((string) $resp->headers->get('Cache-Control'))
            ->toContain('no-store')
            ->toContain('private');
    }
});

it('enforces post-HMAC scope and peer-allowlist isolation with 403 integration_scope_forbidden', function (): void {
    config(['integrations.peers.core1.allowed_scopes' => ['handoffs.write']]);

    $uri = '/api/integrations/v1/ping';
    $headers = signedIntegrationHeaders('core1', 'GET', $uri, TEST_CORE1_SECRET);

    $this->withHeaders($headers)
        ->get($uri)
        ->assertStatus(403)
        ->assertJsonPath('error', 'integration_scope_forbidden')
        ->assertJsonStructure(['message', 'error', 'request_id']);

    // Route restricted to core1 only rejects authenticated core3 even when core3 has the scope
    Route::middleware(['integration.headers', 'throttle:integrations-ingress', 'integration.signature:custom.scope,core1', 'integration.throttle'])
        ->get('/api/integrations/v1/_test-core1-only', static fn () => response()->json(['ok' => true]));

    config(['integrations.peers.core3.allowed_scopes' => ['ping', 'custom.scope']]);
    $core3Headers = signedIntegrationHeaders('core3', 'GET', '/api/integrations/v1/_test-core1-only', TEST_CORE3_SECRET);

    $this->withHeaders($core3Headers)
        ->get('/api/integrations/v1/_test-core1-only')
        ->assertStatus(403)
        ->assertJsonPath('error', 'integration_scope_forbidden');
});

it('rejects oversized payloads with 413 before hashing and rejects weak production secrets with generic 503', function (): void {
    config(['integrations.max_payload_bytes' => 4096]);
    $uri = '/api/integrations/v1/ping';
    $largeBody = str_repeat('x', 5000);
    $headers = signedIntegrationHeaders('core1', 'POST', $uri, TEST_CORE1_SECRET, $largeBody);

    $this->call('POST', $uri, [], [], [], array_merge([
        'CONTENT_TYPE' => 'application/json',
    ], collect($headers)->mapWithKeys(fn (string $v, string $k): array => ['HTTP_'.strtoupper(str_replace('-', '_', $k)) => $v])->all()), $largeBody)
        ->assertStatus(413)
        ->assertJsonPath('error', 'integration_payload_too_large');

    // Weak secret on an enabled peer in production returns generic 503 without leaking secret details
    $originalEnv = app()->environment();
    try {
        app()->detectEnvironment(static fn (): string => 'production');
        config([
            'integrations.max_payload_bytes' => 262144,
            'integrations.peers.core1.signing_secret' => 'short-weak-secret',
        ]);

        $response = $this->withHeaders(signedIntegrationHeaders('core1', 'GET', $uri, 'short-weak-secret'))
            ->get($uri);

        $response->assertStatus(503)
            ->assertJsonPath('error', 'integration_unavailable')
            ->assertJsonPath('message', 'Integration service is temporarily unavailable.');
        expect($response->getContent())->not->toContain('secret');
    } finally {
        app()->detectEnvironment(static fn (): string => $originalEnv);
    }
});

it('isolates post-HMAC per-peer rate limits from unauthenticated X-Service-Name spoofing and runs auth before route-model binding', function (): void {
    config([
        'integrations.failed_auth_rate_limit_per_minute' => 3,
        'integrations.peers.core1.rate_limit_per_minute' => 2,
        'integrations.peers.core3.rate_limit_per_minute' => 2,
    ]);

    $uri = '/api/integrations/v1/ping';

    // Attacker on IP 203.0.113.10 spoofs X-Service-Name: core1 with bad signatures until blocked (429)
    $spoofHeaders = signedIntegrationHeaders('core1', 'GET', $uri, 'wrong-secret-value-00000000000000000000');
    for ($i = 0; $i < 3; $i++) {
        $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.10'])
            ->withHeaders($spoofHeaders)
            ->get($uri)
            ->assertStatus(401);
    }

    $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.10'])
        ->withHeaders($spoofHeaders)
        ->get($uri)
        ->assertStatus(429)
        ->assertHeader('Retry-After');

    // Legitimate core1 from IP 198.51.100.20 still has its full 2/min verified-peer bucket untouched!
    $validCore1Headers = signedIntegrationHeaders('core1', 'GET', $uri, TEST_CORE1_SECRET);
    $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.20'])
        ->withHeaders($validCore1Headers)
        ->get($uri)
        ->assertOk();

    $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.20'])
        ->withHeaders($validCore1Headers)
        ->get($uri)
        ->assertOk();

    // 3rd call from core1 exceeds core1's verified-peer limit (2/min) with no-store headers
    $throttled = $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.20'])
        ->withHeaders($validCore1Headers)
        ->get($uri);

    $throttled->assertStatus(429)
        ->assertJsonPath('error', 'rate_limited')
        ->assertHeader('Retry-After');
    expect((string) $throttled->headers->get('Cache-Control'))->toContain('no-store');

    // core3's bucket is completely independent of core1
    $validCore3Headers = signedIntegrationHeaders('core3', 'GET', $uri, TEST_CORE3_SECRET);
    $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.20'])
        ->withHeaders($validCore3Headers)
        ->get($uri)
        ->assertOk();

    // Verify auth runs strictly BEFORE SubstituteBindings (unauthenticated returns 401, never 404)
    Route::middleware(['integration.headers', 'throttle:integrations-ingress', 'integration.signature:ping', 'integration.throttle'])
        ->get('/api/integrations/v1/_test-binding/{user}', static fn (User $user) => response()->json(['id' => $user->id]));

    $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.99'])
        ->get('/api/integrations/v1/_test-binding/999999')
        ->assertStatus(401)
        ->assertJsonPath('error', 'integration_unauthorized');
});

it('sanitizes malformed X-Request-Id headers and fails closed on misconfigured integration route middleware', function (): void {
    $uri = '/api/integrations/v1/ping';
    $headers = signedIntegrationHeaders('core1', 'GET', $uri, TEST_CORE1_SECRET);
    $headers['X-Request-Id'] = 'bad id with spaces and $pecial!';

    $response = $this->withHeaders($headers)->get($uri);

    $response->assertOk();
    $returnedRequestId = (string) $response->json('request_id');
    expect(Str::isUuid($returnedRequestId))->toBeTrue()
        ->and($response->headers->get('X-Request-Id'))->toBe($returnedRequestId);

    // Route missing required scope fails closed with 500
    Route::middleware(['integration.headers', 'integration.signature'])
        ->get('/api/integrations/v1/_test-no-scope', static fn () => response()->json(['ok' => true]));

    $this->withHeaders(signedIntegrationHeaders('core1', 'GET', '/api/integrations/v1/_test-no-scope', TEST_CORE1_SECRET))
        ->get('/api/integrations/v1/_test-no-scope')
        ->assertStatus(500)
        ->assertJsonPath('error', 'integration_misconfigured');
});
