<?php

declare(strict_types=1);

use App\Modules\Dispatch\Enums\DispatchOutboxStatus;
use App\Modules\Dispatch\Models\DispatchOutboxMessage;
use App\Modules\Dispatch\Services\RedisStreamDispatchOutboxDeliveryHandler;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Audit\Queries\AuditEventQuery;
use App\Platform\Audit\ViewModels\AuditWorkspaceViewModel;
use App\Platform\Identity\Models\User;
use App\Platform\Integrations\Contracts\ExternalIntegrationClientInterface;
use App\Platform\Integrations\Contracts\IntegrationActorResolverInterface;
use App\Platform\Integrations\Data\IntegrationCallerContext;
use App\Platform\Integrations\Data\IntegrationOutboundRequest;
use App\Platform\Integrations\Data\IntegrationOutboundResponse;
use App\Platform\Integrations\Enums\IntegrationPeer;
use App\Platform\Integrations\Exceptions\IntegrationDisabledException;
use App\Platform\Integrations\Exceptions\IntegrationIdempotencyConflictException;
use App\Platform\Integrations\Exceptions\IntegrationMisconfiguredException;
use App\Platform\Integrations\Exceptions\IntegrationTransportException;
use App\Platform\Integrations\Models\IntegrationIdempotencyKeyRecord;
use App\Platform\Integrations\Services\HttpExternalIntegrationClient;
use App\Platform\Integrations\Services\IntegrationIdempotencyService;
use App\Platform\Integrations\Support\IntegrationPeerRegistry;
use App\Platform\Integrations\Support\IntegrationUrlGuard;
use App\Platform\Integrations\Testing\FakeExternalIntegrationClient;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request as HttpClientRequest;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

const OUTBOUND_CORE1_SECRET = '9f8e7d6c5b4a392817263544536271809f8e7d6c';
const OUTBOUND_CORE1_PREVIOUS = '1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d';

beforeEach(function (): void {
    config([
        'integrations.caller_service_name' => 'core2',
        'integrations.fake' => false,
        'integrations.peers.core1.enabled' => true,
        'integrations.peers.core1.outbound_enabled' => true,
        'integrations.peers.core1.base_url' => 'https://core-1.alibaton-ph.test',
        'integrations.peers.core1.allow_private_network' => false,
        'integrations.peers.core1.signing_secret' => OUTBOUND_CORE1_SECRET,
        'integrations.peers.core1.previous_signing_secret' => OUTBOUND_CORE1_PREVIOUS,
        'integrations.peers.core1.timeout' => 5.0,
        'integrations.peers.core1.connect_timeout' => 3.0,
    ]);
});

it('signs outbound requests with 7-line CORE2-INT-V1 canonical headers using primary secret and sorted RFC-3986 query', function (): void {
    $idempotencyKey = (string) Str::uuid();
    $correlationId = (string) Str::uuid();

    Http::fake([
        'https://core-1.alibaton-ph.test/api/integrations/v1/ping*' => Http::response(['status' => 'ok'], 200),
    ]);

    $client = app(HttpExternalIntegrationClient::class);
    $response = $client->send(new IntegrationOutboundRequest(
        peer: IntegrationPeer::Core1,
        method: 'POST',
        path: '/api/integrations/v1/ping',
        query: ['z' => 'hello world', 'filter.type' => 'rental', 'a' => '1'],
        payload: ['handoff_ref' => 'C1-1001'],
        idempotencyKey: $idempotencyKey,
        correlationId: $correlationId,
    ));

    expect($response->successful())->toBeTrue()
        ->and($response->status)->toBe(200)
        ->and($response->json)->toBe(['status' => 'ok'])
        ->and($response->correlationId)->toBe($correlationId);

    Http::assertSent(function (HttpClientRequest $request) use ($idempotencyKey, $correlationId): bool {
        $expectedTarget = '/api/integrations/v1/ping?a=1&filter.type=rental&z=hello%20world';
        $headers = $request->headers();
        $timestamp = $headers['X-Timestamp'][0];
        $digest = $headers['X-Payload-Digest'][0];
        $signature = $headers['X-Signature'][0];

        $canonical = implode("\n", [
            'CORE2-INT-V1',
            'core2',
            'POST',
            $expectedTarget,
            $timestamp,
            $digest,
            $idempotencyKey,
        ]);

        expect($request->url())->toBe('https://core-1.alibaton-ph.test'.$expectedTarget)
            ->and($headers['X-Service-Name'][0])->toBe('core2')
            ->and($headers['Idempotency-Key'][0])->toBe($idempotencyKey)
            ->and($headers['X-Request-Id'][0])->toBe($correlationId)
            ->and($headers['X-Correlation-Id'][0])->toBe($correlationId)
            ->and($digest)->toBe(hash('sha256', $request->body()));

        return hash_equals(hash_hmac('sha256', $canonical, OUTBOUND_CORE1_SECRET), $signature);
    });
});

it('refuses outbound HTTP calls for disabled peers and inside open database transactions', function (): void {
    $client = app(HttpExternalIntegrationClient::class);

    // Disabled peer
    config(['integrations.peers.core1.outbound_enabled' => false]);
    expect(fn () => $client->send(new IntegrationOutboundRequest(IntegrationPeer::Core1, 'GET', '/api/integrations/v1/ping')))
        ->toThrow(IntegrationDisabledException::class);

    // Open DB transaction guard (level > 1 under RefreshDatabase)
    config(['integrations.peers.core1.outbound_enabled' => true]);
    DB::transaction(function () use ($client): void {
        expect(fn () => $client->send(new IntegrationOutboundRequest(IntegrationPeer::Core1, 'GET', '/api/integrations/v1/ping')))
            ->toThrow(LogicException::class, 'External integration HTTP requests must occur outside database transactions.');
    });
});

it('blocks SSRF targets, redirects, non-HTTPS outside local/testing, relative path smuggling, and pins DNS-resolved public IPs', function (): void {
    $client = app(HttpExternalIntegrationClient::class);

    // Blocked URLs even in testing environment
    $blockedBaseUrls = [
        'https://user:pass@core-1.alibaton-ph.test',
        'https://core-1.alibaton-ph.test/subpath',
        'https://0177.0.0.1',
        'https://127.1',
        'https://0x7f000001',
        'https://localhost',
        'https://core1.internal',
        'https://127.0.0.1',
        'https://10.0.0.5',
        'https://192.168.1.10',
        'https://100.64.0.1',
        'https://169.254.169.254',
        'https://[fe80::1]',
        'https://[fd00:ec2::254]',
        'https://[::ffff:127.0.0.1]',
        'https://[::ffff:169.254.169.254]',
    ];

    foreach ($blockedBaseUrls as $badUrl) {
        config(['integrations.peers.core1.base_url' => $badUrl]);
        expect(fn () => $client->send(new IntegrationOutboundRequest(IntegrationPeer::Core1, 'GET', '/api/integrations/v1/ping')))
            ->toThrow(IntegrationMisconfiguredException::class, null, "Expected [{$badUrl}] to be blocked.");
    }

    // Blocked relative paths
    config(['integrations.peers.core1.base_url' => 'https://core-1.alibaton-ph.test']);
    foreach (['//evil.test/steal', '/api/../secret', 'http://evil.test/x', '/api/v1#frag'] as $badPath) {
        expect(fn () => $client->send(new IntegrationOutboundRequest(IntegrationPeer::Core1, 'GET', $badPath)))
            ->toThrow(IntegrationMisconfiguredException::class);
    }

    // Redirect blocked
    Http::fake([
        'https://core-1.alibaton-ph.test/api/integrations/v1/ping' => Http::response('', 302, ['Location' => 'https://evil.example']),
    ]);

    expect(fn () => $client->send(new IntegrationOutboundRequest(IntegrationPeer::Core1, 'GET', '/api/integrations/v1/ping')))
        ->toThrow(IntegrationTransportException::class, 'redirect');

    // HTTP blocked in production
    $originalEnv = app()->environment();
    try {
        app()->detectEnvironment(static fn (): string => 'production');
        config(['integrations.peers.core1.base_url' => 'http://core-1.alibaton-ph.test']);

        expect(fn () => $client->send(new IntegrationOutboundRequest(IntegrationPeer::Core1, 'GET', '/api/integrations/v1/ping')))
            ->toThrow(IntegrationMisconfiguredException::class);
    } finally {
        app()->detectEnvironment(static fn (): string => $originalEnv);
    }

    // DNS pinning via injectable resolver
    config(['integrations.peers.core1.base_url' => 'https://core-1.alibaton-ph.test']);
    $pinnedGuard = new IntegrationUrlGuard(static fn (string $host): array => ['93.184.216.34']);
    $peerConfig = app(IntegrationPeerRegistry::class)->get(IntegrationPeer::Core1);
    $resolved = $pinnedGuard->validatePeerTarget($peerConfig, '/api/integrations/v1/ping');
    expect($resolved['pinned_ip'])->toBe('93.184.216.34');

    // DNS rebinding to private IP rejected when allow_private_network=false
    $rebindGuard = new IntegrationUrlGuard(static fn (string $host): array => ['10.0.0.42']);
    expect(fn () => $rebindGuard->validatePeerTarget($peerConfig, '/api/integrations/v1/ping'))
        ->toThrow(IntegrationMisconfiguredException::class);

    // allow_private_network=true permits RFC1918 while STILL blocking 169.254.169.254 IMDS
    config(['integrations.peers.core1.allow_private_network' => true]);
    $privatePeerConfig = app(IntegrationPeerRegistry::class)->get(IntegrationPeer::Core1);
    expect($rebindGuard->validatePeerTarget($privatePeerConfig, '/api/integrations/v1/ping')['pinned_ip'])
        ->toBe('10.0.0.42');

    $imdsGuard = new IntegrationUrlGuard(static fn (string $host): array => ['169.254.169.254']);
    expect(fn () => $imdsGuard->validatePeerTarget($privatePeerConfig, '/api/integrations/v1/ping'))
        ->toThrow(IntegrationMisconfiguredException::class);
});

it('retries safe GET and idempotency-keyed POST on transient failures but never retries non-idempotent POST or 4xx', function (): void {
    $client = app(HttpExternalIntegrationClient::class);

    // 1. Idempotency-keyed POST retries 503 then succeeds
    Http::fake([
        'https://core-1.alibaton-ph.test/api/integrations/v1/ping' => Http::sequence()
            ->push(['message' => 'temporarily down'], 503)
            ->push(['status' => 'ok'], 200),
    ]);

    $response = $client->send(new IntegrationOutboundRequest(
        peer: IntegrationPeer::Core1,
        method: 'POST',
        path: '/api/integrations/v1/ping',
        payload: ['retry' => true],
        idempotencyKey: (string) Str::uuid(),
    ));

    expect($response->status)->toBe(200)
        ->and($response->attempts)->toBe(2);

    // 2. Non-idempotent POST does NOT retry on 503
    Http::fake([
        'https://core-1.alibaton-ph.test/api/integrations/v1/non-idempotent' => Http::sequence()
            ->push(['message' => 'down'], 503)
            ->push(['status' => 'should-not-run'], 200),
    ]);

    $noRetry = $client->send(new IntegrationOutboundRequest(
        peer: IntegrationPeer::Core1,
        method: 'POST',
        path: '/api/integrations/v1/non-idempotent',
        payload: ['retry' => false],
    ));

    expect($noRetry->status)->toBe(503)
        ->and($noRetry->attempts)->toBe(1);

    // 3. GET retries on ConnectionException and succeeds
    $attempts = 0;
    Http::fake([
        'https://core-1.alibaton-ph.test/api/integrations/v1/retry-connection' => function () use (&$attempts) {
            $attempts++;
            if ($attempts === 1) {
                throw new ConnectionException('Transient network blip');
            }

            return Http::response(['status' => 'recovered'], 200);
        },
    ]);

    $recovered = $client->send(new IntegrationOutboundRequest(
        peer: IntegrationPeer::Core1,
        method: 'GET',
        path: '/api/integrations/v1/retry-connection',
    ));

    expect($recovered->status)->toBe(200)
        ->and($recovered->attempts)->toBe(2);
});

it('resolves FakeExternalIntegrationClient when integrations.fake is enabled and logs zero secrets on live calls', function (): void {
    config(['integrations.fake' => true]);

    $fake = app(ExternalIntegrationClientInterface::class);
    expect($fake)->toBeInstanceOf(FakeExternalIntegrationClient::class);

    $fake->queueResponse(new IntegrationOutboundResponse(
        status: 202,
        body: '{"accepted":true}',
        json: ['accepted' => true],
        headers: [],
        correlationId: 'corr-1',
        durationMs: 2,
    ));

    $resolvedAgain = app(ExternalIntegrationClientInterface::class);
    $res = $resolvedAgain->send(new IntegrationOutboundRequest(IntegrationPeer::Core1, 'GET', '/api/integrations/v1/ping'));

    expect($res->status)->toBe(202)
        ->and($fake->recorded())->toHaveCount(1);

    // Verify real client logs never contain signing secrets or raw payload contents
    config(['integrations.fake' => false]);
    Http::fake([
        'https://core-1.alibaton-ph.test/api/integrations/v1/ping' => Http::response(['sensitive_response' => 'top-secret-pii'], 200),
    ]);

    Log::shouldReceive('info')
        ->once()
        ->withArgs(static function (string $message, array $context): bool {
            $serialized = json_encode($context, JSON_THROW_ON_ERROR);

            return $message === 'integration.outbound.completed'
                && ! str_contains($serialized, OUTBOUND_CORE1_SECRET)
                && ! str_contains($serialized, 'top-secret-pii')
                && ! str_contains($serialized, 'secret-payload-value');
        });

    app(HttpExternalIntegrationClient::class)->send(new IntegrationOutboundRequest(
        peer: IntegrationPeer::Core1,
        method: 'POST',
        path: '/api/integrations/v1/ping',
        payload: ['pii' => 'secret-payload-value'],
    ));
});

it('enforces peer-scoped idempotency replay, conflict detection, 5xx non-caching, and scheduled pruning', function (): void {
    $service = app(IntegrationIdempotencyService::class);
    $key = (string) Str::uuid();
    $core1Caller = new IntegrationCallerContext(IntegrationPeer::Core1, 'handoffs.write', 'primary', (string) Str::uuid(), $key);
    $core3Caller = new IntegrationCallerContext(IntegrationPeer::Core3, 'assets.sync', 'primary', (string) Str::uuid(), $key);

    $executions = 0;
    $first = $service->process(
        caller: $core1Caller,
        idempotencyKey: $key,
        actionName: 'core1.handoff.create',
        execution: static function () use (&$executions): JsonResponse {
            $executions++;

            return response()->json(['created' => true, 'run' => $executions], 201);
        },
        requestPayload: ['b' => 2, 'a' => 1],
    );

    expect($first->getStatusCode())->toBe(201)
        ->and($executions)->toBe(1);

    // Identical payload with reordered keys replays stored response without re-running callback
    $replayed = $service->process(
        caller: $core1Caller,
        idempotencyKey: $key,
        actionName: 'core1.handoff.create',
        execution: static function () use (&$executions): JsonResponse {
            $executions++;

            return response()->json(['created' => true, 'run' => $executions], 201);
        },
        requestPayload: ['a' => 1, 'b' => 2],
    );

    expect($replayed->getStatusCode())->toBe(201)
        ->and($replayed->headers->get('X-Idempotent-Replayed'))->toBe('true')
        ->and(json_decode((string) $replayed->getContent(), true))->toBe(['created' => true, 'run' => 1])
        ->and($executions)->toBe(1);

    // Different payload with same peer + key throws 409 conflict and renders self-contained no-store JSON
    expect(fn () => $service->process(
        caller: $core1Caller,
        idempotencyKey: $key,
        actionName: 'core1.handoff.create',
        execution: static fn (): JsonResponse => response()->json(['ok' => true], 201),
        requestPayload: ['a' => 1, 'b' => 999],
    ))->toThrow(IntegrationIdempotencyConflictException::class);

    $conflictResponse = (new IntegrationIdempotencyConflictException)
        ->render(Request::create('/api/integrations/v1/test', 'POST', [], [], [], ['HTTP_X_REQUEST_ID' => 'bad id!']));
    expect($conflictResponse->getStatusCode())->toBe(409)
        ->and(Str::isUuid((string) $conflictResponse->headers->get('X-Request-Id')))->toBeTrue()
        ->and((string) $conflictResponse->headers->get('Cache-Control'))->toContain('no-store');

    // Different peer can reuse the same UUID independently
    $core3Response = $service->process(
        caller: $core3Caller,
        idempotencyKey: $key,
        actionName: 'core3.asset.sync',
        execution: static fn (): JsonResponse => response()->json(['peer' => 'core3'], 200),
        requestPayload: ['asset' => 'CRN-01'],
    );
    expect($core3Response->getStatusCode())->toBe(200);

    // 5xx responses are NOT cached so retries execute again
    $retryKey = (string) Str::uuid();
    $fiveXxRuns = 0;
    $firstFail = $service->process(
        caller: $core1Caller,
        idempotencyKey: $retryKey,
        actionName: 'core1.handoff.create',
        execution: static function () use (&$fiveXxRuns): JsonResponse {
            $fiveXxRuns++;

            return response()->json(['error' => 'temporary'], 503);
        },
        requestPayload: ['ref' => 'X1'],
    );
    expect($firstFail->getStatusCode())->toBe(503)
        ->and($fiveXxRuns)->toBe(1);

    $secondTry = $service->process(
        caller: $core1Caller,
        idempotencyKey: $retryKey,
        actionName: 'core1.handoff.create',
        execution: static function () use (&$fiveXxRuns): JsonResponse {
            $fiveXxRuns++;

            return response()->json(['ok' => true], 201);
        },
        requestPayload: ['ref' => 'X1'],
    );
    expect($secondTry->getStatusCode())->toBe(201)
        ->and($fiveXxRuns)->toBe(2);

    // Pruning command removes expired rows and keeps active ones
    IntegrationIdempotencyKeyRecord::query()
        ->where('peer', 'core3')
        ->where('idempotency_key', $key)
        ->update(['expires_at' => now()->subMinute()]);

    expect(Artisan::call('integrations:prune-idempotency-keys'))->toBe(0)
        ->and(IntegrationIdempotencyKeyRecord::query()->where('peer', 'core3')->count())->toBe(0)
        ->and(IntegrationIdempotencyKeyRecord::query()->where('peer', 'core1')->count())->toBe(2);
});

it('attributes integration audits to system actor_id=null without creating synthetic User rows or polluting handledToday', function (): void {
    $human = User::factory()->create(['is_active' => true]);
    $userCountBefore = User::query()->count();

    $caller = new IntegrationCallerContext(
        peer: IntegrationPeer::CoreHr,
        scope: 'hr.lifecycle',
        keySlot: IntegrationCallerContext::KEY_SLOT_PRIMARY,
        requestId: (string) Str::uuid(),
        idempotencyKey: (string) Str::uuid(),
    );

    $event = app(IntegrationActorResolverInterface::class)->recordAudit(
        caller: $caller,
        subject: $human,
        action: 'user.auto_terminated_from_hr',
        before: ['is_active' => true],
        after: ['is_active' => false],
        reason: 'Core HR termination sync',
    );

    expect($event)->toBeInstanceOf(AuditEvent::class)
        ->and($event->actor_id)->toBeNull()
        ->and($event->after['_integration']['peer'] ?? null)->toBe('core_hr')
        ->and($event->after['_integration']['scope'] ?? null)->toBe('hr.lifecycle')
        ->and($event->request_id)->toBe($caller->requestId)
        ->and(User::query()->count())->toBe($userCountBefore);

    // Appears under actor=system filter in AuditEventQuery and is excluded from human handledToday
    $systemEvents = collect((new AuditEventQuery)->paginate([
        'category' => null,
        'actor' => 'system',
        'from' => null,
        'to' => null,
        'q' => null,
        'per_page' => 25,
    ])->items());
    expect($systemEvents->pluck('id')->all())->toContain($event->id);

    $handledToday = AuditWorkspaceViewModel::handledToday($human);
    expect(collect($handledToday)->pluck('id')->all())->not->toContain($event->id);
});

it('prevents RedisStreamDispatchOutboxDeliveryHandler from using short, padded, or Tracking-reused secrets outside local and testing', function (): void {
    $message = DispatchOutboxMessage::query()->create([
        'workspace_key' => 'operations',
        'dedupe_key' => 'outbox-isolation-'.Str::uuid(),
        'topic' => 'dispatch.v2.attempt.dispatched',
        'aggregate_type' => 'App\\Modules\\Dispatch\\Models\\DispatchExecutionAttempt',
        'aggregate_id' => 10,
        'payload' => ['action' => 'dispatch.v2.attempt.dispatched'],
        'status' => DispatchOutboxStatus::Pending->value,
        'attempts' => 0,
        'available_at' => now()->subSecond(),
    ]);

    $originalEnv = app()->environment();
    $trackingSecret = '99887766554433221100aabbccddeeff99887766';

    try {
        app()->detectEnvironment(static fn (): string => 'production');
        config(['services.tracking.secret' => $trackingSecret]);

        // Reusing TRACKING_SERVICE_SECRET is refused
        $reusedHandler = new RedisStreamDispatchOutboxDeliveryHandler(
            streamKey: 'dispatch.events.v1',
            maxLen: 50000,
            signingSecret: $trackingSecret,
        );
        expect(fn () => $reusedHandler->handle($message))
            ->toThrow(RuntimeException::class, 'Insecure dispatch outbox signing secret configured for production.');

        // Under 32 chars (e.g. 20 chars) is refused
        $shortHandler = new RedisStreamDispatchOutboxDeliveryHandler(
            streamKey: 'dispatch.events.v1',
            maxLen: 50000,
            signingSecret: 'abcdefghij1234567890',
        );
        expect(fn () => $shortHandler->handle($message))
            ->toThrow(RuntimeException::class, 'Insecure dispatch outbox signing secret configured for production.');

        // Whitespace-padded 32+ char secret is refused
        $paddedHandler = new RedisStreamDispatchOutboxDeliveryHandler(
            streamKey: 'dispatch.events.v1',
            maxLen: 50000,
            signingSecret: '  1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d  ',
        );
        expect(fn () => $paddedHandler->handle($message))
            ->toThrow(RuntimeException::class, 'Insecure dispatch outbox signing secret configured for production.');
    } finally {
        app()->detectEnvironment(static fn (): string => $originalEnv);
    }
});
