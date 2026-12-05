<?php

namespace App\Modules\Dispatch\Services;

use App\Modules\Dispatch\Contracts\DispatchOutboxDeliveryHandler;
use App\Modules\Dispatch\Events\DispatchOutboxEventPublished;
use App\Modules\Dispatch\Models\DispatchOutboxMessage;
use App\Platform\Security\Support\SigningSecretValidator;
use BadMethodCallException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Redis;
use RuntimeException;
use Throwable;
use TypeError;

final class RedisStreamDispatchOutboxDeliveryHandler implements DispatchOutboxDeliveryHandler
{
    public function __construct(
        private readonly ?string $streamKey = null,
        private readonly ?int $maxLen = null,
        private readonly ?string $signingSecret = null,
        private readonly ?string $redisConnection = null,
    ) {}

    public function handle(DispatchOutboxMessage $message): void
    {
        $streamKey = $this->streamKey ?? (string) config('dispatch.outbox.stream_key', 'dispatch.events.v1');
        $maxLen = max(1000, $this->maxLen ?? (int) config('dispatch.outbox.stream_maxlen', 100000));
        $rawSecret = $this->signingSecret ?? (string) config('dispatch.outbox.signing_secret', '');

        $forbiddenSecrets = array_values(array_filter([
            is_string(config('services.tracking.secret')) ? config('services.tracking.secret') : '',
            is_string(config('app.key')) ? config('app.key') : '',
        ], static fn (string $value): bool => $value !== ''));

        SigningSecretValidator::assertValidForEnvironment(
            secret: $rawSecret,
            exceptionMessage: 'Insecure dispatch outbox signing secret configured for production.',
            minLength: SigningSecretValidator::DEFAULT_MIN_LENGTH,
            enforceOutsideLocalAndTesting: true,
            forbiddenSecrets: $forbiddenSecrets,
        );

        $secret = trim($rawSecret);

        // Enforce network I/O boundary constraint: never publish to Redis inside an active database transaction.
        $maxAllowedTransactionLevel = app()->runningUnitTests() ? 1 : 0;
        if (DB::transactionLevel() > $maxAllowedTransactionLevel) {
            throw new RuntimeException('Redis stream dispatch outbox publishing must occur outside database transactions.');
        }

        $envelope = (new DispatchOutboxEventPublished($message))->toEnvelope();
        ksort($envelope);

        $rawEnvelope = json_encode($envelope, JSON_THROW_ON_ERROR);
        $timestamp = (string) time();
        $digest = hash('sha256', $rawEnvelope);
        $signature = $secret !== ''
            ? hash_hmac('sha256', "STREAM\n{$streamKey}\n{$timestamp}\n{$digest}", $secret)
            : '';

        $fields = [
            'schema_version' => $envelope['schema_version'],
            'message_id' => (string) $envelope['message_id'],
            'dedupe_key' => $envelope['dedupe_key'],
            'workspace_key' => $envelope['workspace_key'],
            'topic' => $envelope['topic'],
            'aggregate_type' => $envelope['aggregate_type'],
            'aggregate_id' => (string) $envelope['aggregate_id'],
            'envelope' => $rawEnvelope,
            'digest' => $digest,
            'timestamp' => $timestamp,
            'signature' => $signature,
            'service' => 'operations',
        ];

        try {
            $connection = $this->redisConnection !== null
                ? Redis::connection($this->redisConnection)
                : Redis::connection();

            try {
                $streamId = $connection->xadd(
                    $streamKey,
                    '*',
                    $fields,
                    $maxLen,
                    true,
                );
            } catch (BadMethodCallException|TypeError) {
                $flat = [];
                foreach ($fields as $key => $value) {
                    $flat[] = (string) $key;
                    $flat[] = (string) $value;
                }

                $streamId = $connection->command('rawCommand', [
                    'XADD', $streamKey, 'MAXLEN', '~', (string) $maxLen, '*', ...$flat,
                ]);
            }

            if (is_bool($streamId) || $streamId === null) {
                throw new RuntimeException('Redis XADD returned empty or invalid stream ID.');
            }

            $normalizedStreamId = trim(is_string($streamId) || is_numeric($streamId) ? (string) $streamId : '');
            if ($normalizedStreamId === '' || $normalizedStreamId === 'false' || $normalizedStreamId === 'null') {
                throw new RuntimeException('Redis XADD returned empty or invalid stream ID.');
            }
        } catch (Throwable $exception) {
            Log::error('dispatch.outbox.publish_failed', [
                'driver' => 'redis_stream',
                'stream_key' => $streamKey,
                'message_id' => $envelope['message_id'],
                'dedupe_key' => $envelope['dedupe_key'],
                'topic' => $envelope['topic'],
                'attempts' => (int) $message->attempts,
                'error' => mb_substr($exception->getMessage(), 0, 500),
            ]);

            if ($exception instanceof RuntimeException) {
                throw $exception;
            }

            throw new RuntimeException('Dispatch outbox Redis stream delivery failed.', 0, $exception);
        }

        Log::info('dispatch.outbox.published', [
            'driver' => 'redis_stream',
            'stream_key' => $streamKey,
            'stream_id' => $normalizedStreamId,
            'schema_version' => $envelope['schema_version'],
            'message_id' => $envelope['message_id'],
            'dedupe_key' => $envelope['dedupe_key'],
            'workspace_key' => $envelope['workspace_key'],
            'topic' => $envelope['topic'],
            'aggregate_type' => $envelope['aggregate_type'],
            'aggregate_id' => $envelope['aggregate_id'],
            'attempts' => (int) $message->attempts,
        ]);
    }
}
