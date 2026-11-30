<?php

use App\Modules\Dispatch\Contracts\DispatchOutboxDeliveryHandler;
use App\Modules\Dispatch\Enums\DispatchOutboxStatus;
use App\Modules\Dispatch\Events\DispatchOutboxEventPublished;
use App\Modules\Dispatch\Events\DispatchOutboxMessageDelivered;
use App\Modules\Dispatch\Models\DispatchOutboxMessage;
use App\Modules\Dispatch\Services\DispatchOutboxDeliveryService;
use App\Modules\Dispatch\Services\EventDispatchOutboxDeliveryHandler;
use App\Modules\Dispatch\Services\NullDispatchOutboxDeliveryHandler;
use App\Modules\Dispatch\Services\RedisStreamDispatchOutboxDeliveryHandler;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Redis;

uses(RefreshDatabase::class);

afterEach(function (): void {
    config([
        'dispatch.outbox.driver' => 'event',
        'dispatch.outbox.stream_key' => 'dispatch.events.v1',
        'dispatch.outbox.stream_maxlen' => 100000,
        'dispatch.outbox.signing_secret' => 'test-tracking-service-secret',
        'dispatch.outbox.max_attempts' => 5,
        'dispatch.outbox.batch_size' => 100,
        'dispatch.outbox.processing_lease_seconds' => 300,
    ]);
});

/**
 * @param  array<string, mixed>  $overrides
 */
function createOutboxMessage(array $overrides = []): DispatchOutboxMessage
{
    return DispatchOutboxMessage::query()->create(array_merge([
        'workspace_key' => 'operations',
        'dedupe_key' => 'dispatch-test-'.fake()->unique()->uuid(),
        'topic' => 'dispatch.v2.attempt.dispatched',
        'aggregate_type' => 'App\\Modules\\Dispatch\\Models\\DispatchExecutionAttempt',
        'aggregate_id' => 42,
        'attempt_id' => null,
        'audit_event_id' => null,
        'idempotency_key_id' => null,
        'payload' => [
            'action' => 'dispatch.v2.attempt.dispatched',
            'after' => ['status' => 'dispatched'],
        ],
        'status' => DispatchOutboxStatus::Pending->value,
        'attempts' => 0,
        'available_at' => now()->subSecond(),
    ], $overrides));
}

it('resolves the configured dispatch outbox delivery handler driver in DispatchServiceProvider', function (string $driver, string $expectedClass): void {
    config(['dispatch.outbox.driver' => $driver]);

    expect(app(DispatchOutboxDeliveryHandler::class))->toBeInstanceOf($expectedClass);
})->with([
    'null driver' => ['null', NullDispatchOutboxDeliveryHandler::class],
    'event driver' => ['event', EventDispatchOutboxDeliveryHandler::class],
    'redis stream driver' => ['redis_stream', RedisStreamDispatchOutboxDeliveryHandler::class],
    'fallback driver' => ['unrecognized_driver', EventDispatchOutboxDeliveryHandler::class],
]);

it('dispatches DispatchOutboxEventPublished with canonical versioned envelope and marks message delivered', function (): void {
    config(['dispatch.outbox.driver' => 'event']);
    Event::fake([DispatchOutboxEventPublished::class, DispatchOutboxMessageDelivered::class]);

    $message = createOutboxMessage([
        'workspace_key' => 'operations',
        'dedupe_key' => 'dispatch-event-envelope-1',
        'topic' => 'dispatch.v2.attempt.activated',
        'aggregate_id' => 99,
        'payload' => ['action' => 'dispatch.v2.attempt.activated', 'status' => 'dispatched'],
    ]);

    $delivered = app(DispatchOutboxDeliveryService::class)->deliver($message->id);

    expect($delivered->status)->toBe(DispatchOutboxStatus::Delivered->value)
        ->and($delivered->attempts)->toBe(1)
        ->and($delivered->delivered_at)->not->toBeNull();

    Event::assertDispatched(DispatchOutboxEventPublished::class, function (DispatchOutboxEventPublished $event) use ($message): bool {
        $envelope = $event->toEnvelope();

        expect($event->message->id)->toBe($message->id)
            ->and($envelope['schema_version'])->toBe('1.0')
            ->and($envelope['message_id'])->toBe($message->id)
            ->and($envelope['dedupe_key'])->toBe('dispatch-event-envelope-1')
            ->and($envelope['workspace_key'])->toBe('operations')
            ->and($envelope['topic'])->toBe('dispatch.v2.attempt.activated')
            ->and($envelope['aggregate_type'])->toBe('App\\Modules\\Dispatch\\Models\\DispatchExecutionAttempt')
            ->and($envelope['aggregate_id'])->toBe(99)
            ->and($envelope['attempt_id'])->toBeNull()
            ->and($envelope['audit_event_id'])->toBeNull()
            ->and($envelope['payload'])->toBe(['action' => 'dispatch.v2.attempt.activated', 'status' => 'dispatched'])
            ->and($envelope['occurred_at'])->toBeString()->not->toBeEmpty();

        return true;
    });

    Event::assertDispatched(DispatchOutboxMessageDelivered::class, fn (DispatchOutboxMessageDelivered $event): bool => $event->message->id === $message->id);
});

it('rejects RedisStreamDispatchOutboxDeliveryHandler inside an open database transaction', function (): void {
    $message = createOutboxMessage(['dedupe_key' => 'dispatch-redis-tx-guard']);
    $handler = new RedisStreamDispatchOutboxDeliveryHandler(
        streamKey: 'dispatch.events.v1',
        maxLen: 50000,
        signingSecret: 'super-secret-signing-key-2026',
    );

    DB::transaction(function () use ($handler, $message): void {
        expect(fn () => $handler->handle($message))
            ->toThrow(RuntimeException::class, 'Redis stream dispatch outbox publishing must occur outside database transactions.');
    });
});

it('rejects insecure signing secrets in production for RedisStreamDispatchOutboxDeliveryHandler', function (): void {
    $message = createOutboxMessage(['dedupe_key' => 'dispatch-redis-prod-secret']);
    $originalEnv = app()->environment();

    try {
        app()->detectEnvironment(static fn (): string => 'production');

        $handler = new RedisStreamDispatchOutboxDeliveryHandler(
            streamKey: 'dispatch.events.v1',
            maxLen: 50000,
            signingSecret: 'short',
        );

        expect(fn () => $handler->handle($message))
            ->toThrow(RuntimeException::class, 'Insecure dispatch outbox signing secret configured for production.');
    } finally {
        app()->detectEnvironment(static fn (): string => $originalEnv);
    }
});

it('publishes signed canonical envelope fields to Redis stream and transitions message to delivered', function (): void {
    $secret = 'prod-grade-outbox-signing-secret-2026';
    config([
        'dispatch.outbox.driver' => 'redis_stream',
        'dispatch.outbox.stream_key' => 'dispatch.events.v1',
        'dispatch.outbox.stream_maxlen' => 50000,
        'dispatch.outbox.signing_secret' => $secret,
    ]);

    $message = createOutboxMessage([
        'dedupe_key' => 'dispatch-redis-stream-1',
        'topic' => 'dispatch.v2.attempt.completed',
        'aggregate_id' => 314,
        'payload' => ['action' => 'dispatch.v2.attempt.completed', 'completed' => true],
    ]);

    Redis::shouldReceive('connection')->once()->andReturnSelf();
    Redis::shouldReceive('xadd')
        ->once()
        ->withArgs(function ($stream, $id, $fields, $maxLen, $approximate) use ($message, $secret): bool {
            expect($stream)->toBe('dispatch.events.v1')
                ->and($id)->toBe('*')
                ->and($maxLen)->toBe(50000)
                ->and($approximate)->toBeTrue()
                ->and($fields['schema_version'])->toBe('1.0')
                ->and($fields['message_id'])->toBe((string) $message->id)
                ->and($fields['dedupe_key'])->toBe('dispatch-redis-stream-1')
                ->and($fields['workspace_key'])->toBe('operations')
                ->and($fields['topic'])->toBe('dispatch.v2.attempt.completed')
                ->and($fields['aggregate_type'])->toBe('App\\Modules\\Dispatch\\Models\\DispatchExecutionAttempt')
                ->and($fields['aggregate_id'])->toBe('314')
                ->and($fields['service'])->toBe('operations');

            $expectedDigest = hash('sha256', (string) $fields['envelope']);
            $expectedSignature = hash_hmac('sha256', "STREAM\ndispatch.events.v1\n{$fields['timestamp']}\n{$expectedDigest}", $secret);

            expect($fields['digest'])->toBe($expectedDigest)
                ->and($fields['signature'])->toBe($expectedSignature);

            $decoded = json_decode((string) $fields['envelope'], true, 512, JSON_THROW_ON_ERROR);
            expect($decoded['schema_version'])->toBe('1.0')
                ->and($decoded['message_id'])->toBe($message->id)
                ->and($decoded['dedupe_key'])->toBe('dispatch-redis-stream-1')
                ->and($decoded['payload'])->toBe(['action' => 'dispatch.v2.attempt.completed', 'completed' => true]);

            return true;
        })
        ->andReturn('1760000000000-0');

    $delivered = app(DispatchOutboxDeliveryService::class)->deliver($message->id);

    expect($delivered->status)->toBe(DispatchOutboxStatus::Delivered->value)
        ->and($delivered->attempts)->toBe(1)
        ->and($delivered->delivered_at)->not->toBeNull();
});

it('falls back to rawCommand XADD when Redis client xadd throws BadMethodCallException or TypeError', function (): void {
    $secret = 'prod-grade-outbox-signing-secret-2026';
    config([
        'dispatch.outbox.driver' => 'redis_stream',
        'dispatch.outbox.stream_key' => 'dispatch.events.v1',
        'dispatch.outbox.stream_maxlen' => 50000,
        'dispatch.outbox.signing_secret' => $secret,
    ]);

    $message = createOutboxMessage([
        'dedupe_key' => 'dispatch-redis-stream-fallback-1',
        'topic' => 'dispatch.v2.attempt.completed',
        'aggregate_id' => 315,
    ]);

    Redis::shouldReceive('connection')->once()->andReturnSelf();
    Redis::shouldReceive('xadd')
        ->once()
        ->andThrow(new BadMethodCallException('xadd signature mismatch'));
    Redis::shouldReceive('command')
        ->once()
        ->withArgs(function (string $method, array $args): bool {
            expect($method)->toBe('rawCommand')
                ->and($args[0])->toBe('XADD')
                ->and($args[1])->toBe('dispatch.events.v1')
                ->and($args[2])->toBe('MAXLEN')
                ->and($args[3])->toBe('~')
                ->and($args[4])->toBe('50000')
                ->and($args[5])->toBe('*')
                ->and($args)->toContain('dedupe_key', 'dispatch-redis-stream-fallback-1');

            return true;
        })
        ->andReturn('1760000000001-0');

    $delivered = app(DispatchOutboxDeliveryService::class)->deliver($message->id);

    expect($delivered->status)->toBe(DispatchOutboxStatus::Delivered->value)
        ->and($delivered->attempts)->toBe(1)
        ->and($delivered->delivered_at)->not->toBeNull();
});

it('sweeps due failed and pending messages, skips future available_at, respects max_attempts, and isolates poison failures', function (): void {
    config([
        'dispatch.outbox.max_attempts' => 3,
        'dispatch.outbox.batch_size' => 50,
    ]);

    $exhausted = createOutboxMessage([
        'dedupe_key' => 'sweep-exhausted',
        'status' => DispatchOutboxStatus::Failed->value,
        'attempts' => 3,
        'available_at' => now()->subMinute(),
        'last_error' => 'permanent downstream error',
    ]);

    $poison = createOutboxMessage([
        'dedupe_key' => 'sweep-poison',
        'status' => DispatchOutboxStatus::Pending->value,
        'attempts' => 0,
        'available_at' => now()->subMinute(),
    ]);

    $dueRetry = createOutboxMessage([
        'dedupe_key' => 'sweep-due-retry',
        'status' => DispatchOutboxStatus::Failed->value,
        'attempts' => 2,
        'available_at' => now()->subSeconds(5),
        'last_error' => 'transient timeout',
    ]);

    $future = createOutboxMessage([
        'dedupe_key' => 'sweep-future',
        'status' => DispatchOutboxStatus::Failed->value,
        'attempts' => 1,
        'available_at' => now()->addMinutes(5),
    ]);

    $handledDedupeKeys = [];
    app()->instance(DispatchOutboxDeliveryHandler::class, new class($handledDedupeKeys) implements DispatchOutboxDeliveryHandler
    {
        /** @param list<string> $handledDedupeKeys */
        public function __construct(private array &$handledDedupeKeys) {}

        public function handle(DispatchOutboxMessage $message): void
        {
            $this->handledDedupeKeys[] = $message->dedupe_key;

            if ($message->dedupe_key === 'sweep-poison') {
                throw new RuntimeException('simulated poison message failure');
            }
        }
    });

    $exitCode = Artisan::call('dispatch:outbox:process');
    $summary = json_decode(trim(Artisan::output()), true, 512, JSON_THROW_ON_ERROR);

    expect($exitCode)->toBe(0)
        ->and($summary)->toBe([
            'reclaimed' => 0,
            'processed' => 2,
            'delivered' => 1,
            'failed' => 1,
            'exhausted' => 1,
        ])
        ->and($handledDedupeKeys)->toBe(['sweep-poison', 'sweep-due-retry'])
        ->and($exhausted->fresh()->status)->toBe(DispatchOutboxStatus::Failed->value)
        ->and($exhausted->fresh()->attempts)->toBe(3)
        ->and($poison->fresh()->status)->toBe(DispatchOutboxStatus::Failed->value)
        ->and($poison->fresh()->attempts)->toBe(1)
        ->and($poison->fresh()->last_error)->toContain('simulated poison message failure')
        ->and($dueRetry->fresh()->status)->toBe(DispatchOutboxStatus::Delivered->value)
        ->and($dueRetry->fresh()->attempts)->toBe(3)
        ->and($dueRetry->fresh()->delivered_at)->not->toBeNull()
        ->and($future->fresh()->status)->toBe(DispatchOutboxStatus::Failed->value)
        ->and($future->fresh()->attempts)->toBe(1);
});

it('honors the --limit option on dispatch:outbox:process without starving due messages behind exhausted rows', function (): void {
    config([
        'dispatch.outbox.driver' => 'null',
        'dispatch.outbox.max_attempts' => 2,
    ]);

    createOutboxMessage([
        'dedupe_key' => 'limit-exhausted',
        'status' => DispatchOutboxStatus::Failed->value,
        'attempts' => 2,
        'available_at' => now()->subMinute(),
    ]);

    $first = createOutboxMessage(['dedupe_key' => 'limit-first', 'available_at' => now()->subMinute()]);
    $second = createOutboxMessage(['dedupe_key' => 'limit-second', 'available_at' => now()->subMinute()]);

    $exitCode = Artisan::call('dispatch:outbox:process', ['--limit' => 1]);
    $summary = json_decode(trim(Artisan::output()), true, 512, JSON_THROW_ON_ERROR);

    expect($exitCode)->toBe(0)
        ->and($summary)->toBe([
            'reclaimed' => 0,
            'processed' => 1,
            'delivered' => 1,
            'failed' => 0,
            'exhausted' => 1,
        ])
        ->and($first->fresh()->status)->toBe(DispatchOutboxStatus::Delivered->value)
        ->and($second->fresh()->status)->toBe(DispatchOutboxStatus::Pending->value);
});

it('logs a warning when an unknown dispatch outbox driver falls back to event', function (): void {
    Log::shouldReceive('warning')
        ->once()
        ->withArgs(static fn (string $message, array $context): bool => str_contains($message, 'Unknown dispatch outbox driver')
            && ($context['driver'] ?? null) === 'redis-stream');

    config(['dispatch.outbox.driver' => 'redis-stream']);

    expect(app(DispatchOutboxDeliveryHandler::class))->toBeInstanceOf(EventDispatchOutboxDeliveryHandler::class);
});

it('preserves real Redis errors without masking them and rejects trimmed or uppercase placeholder secrets in production', function (): void {
    $message = createOutboxMessage(['dedupe_key' => 'dispatch-redis-error-prop']);
    $originalEnv = app()->environment();

    try {
        app()->detectEnvironment(static fn (): string => 'production');

        $placeholderHandler = new RedisStreamDispatchOutboxDeliveryHandler(
            streamKey: 'dispatch.events.v1',
            maxLen: 50000,
            signingSecret: '  TEST-TRACKING-SERVICE-SECRET  ',
        );

        expect(fn () => $placeholderHandler->handle($message))
            ->toThrow(RuntimeException::class, 'Insecure dispatch outbox signing secret configured for production.');
    } finally {
        app()->detectEnvironment(static fn (): string => $originalEnv);
    }

    Redis::shouldReceive('connection')->once()->andReturnSelf();
    Redis::shouldReceive('xadd')
        ->once()
        ->andThrow(new RuntimeException('READONLY You cannot write against a read only replica.'));

    $handler = new RedisStreamDispatchOutboxDeliveryHandler(
        streamKey: 'dispatch.events.v1',
        maxLen: 50000,
        signingSecret: 'prod-grade-outbox-signing-secret-2026',
    );

    expect(fn () => $handler->handle($message))
        ->toThrow(RuntimeException::class, 'READONLY You cannot write against a read only replica.');
});

it('reclaims stale processing rows past lease window while leaving fresh processing rows intact', function (): void {
    config([
        'dispatch.outbox.driver' => 'null',
        'dispatch.outbox.max_attempts' => 5,
        'dispatch.outbox.processing_lease_seconds' => 300,
    ]);

    $stale = createOutboxMessage([
        'dedupe_key' => 'stale-processing-row',
        'status' => DispatchOutboxStatus::Processing->value,
        'attempts' => 1,
        'available_at' => now()->subMinutes(10),
    ]);
    DispatchOutboxMessage::query()->whereKey($stale->id)->update(['updated_at' => now()->subMinutes(10)]);

    $fresh = createOutboxMessage([
        'dedupe_key' => 'fresh-processing-row',
        'status' => DispatchOutboxStatus::Processing->value,
        'attempts' => 1,
        'available_at' => now()->subSeconds(10),
    ]);
    DispatchOutboxMessage::query()->whereKey($fresh->id)->update(['updated_at' => now()->subSeconds(30)]);

    $exitCode = Artisan::call('dispatch:outbox:process');
    $summary = json_decode(trim(Artisan::output()), true, 512, JSON_THROW_ON_ERROR);

    expect($exitCode)->toBe(0)
        ->and($summary)->toBe([
            'reclaimed' => 1,
            'processed' => 1,
            'delivered' => 1,
            'failed' => 0,
            'exhausted' => 0,
        ])
        ->and($stale->fresh()->status)->toBe(DispatchOutboxStatus::Delivered->value)
        ->and($stale->fresh()->attempts)->toBe(2)
        ->and($fresh->fresh()->status)->toBe(DispatchOutboxStatus::Processing->value)
        ->and($fresh->fresh()->attempts)->toBe(1);
});
