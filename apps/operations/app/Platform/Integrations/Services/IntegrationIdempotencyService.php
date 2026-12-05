<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Services;

use App\Platform\Integrations\Data\IntegrationCallerContext;
use App\Platform\Integrations\Exceptions\IntegrationIdempotencyConflictException;
use App\Platform\Integrations\Models\IntegrationIdempotencyKeyRecord;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

final class IntegrationIdempotencyService
{
    /**
     * Validate an integration Idempotency-Key value (strict UUID).
     */
    public function validateKey(?string $idempotencyKey, bool $required = true): ?string
    {
        if ($idempotencyKey === null || $idempotencyKey === '') {
            if ($required) {
                throw ValidationException::withMessages([
                    'idempotency_key' => ['An Idempotency-Key header is required for this integration command.'],
                ]);
            }

            return null;
        }

        if ($idempotencyKey !== trim($idempotencyKey) || ! Str::isUuid($idempotencyKey)) {
            throw ValidationException::withMessages([
                'idempotency_key' => ['The Idempotency-Key header must be a valid UUID.'],
            ]);
        }

        return strtolower($idempotencyKey);
    }

    /**
     * Execute a peer-scoped mutating integration command with deterministic idempotency guarantees.
     *
     * @param  array<string|int, mixed>  $requestPayload
     * @param  callable(): Response  $execution
     */
    public function process(
        IntegrationCallerContext $caller,
        string $idempotencyKey,
        string $actionName,
        callable $execution,
        array $requestPayload = [],
        bool $wrapInTransaction = true,
    ): Response {
        $normalizedKey = $this->validateKey($idempotencyKey, required: true);
        assert($normalizedKey !== null);

        $lockKey = sprintf('integration_idempotency:%s:%s', $caller->peer->value, $normalizedKey);

        /** @var Response $response */
        $response = Cache::lock($lockKey, 10)->block(
            5,
            fn (): Response => $this->processLocked(
                caller: $caller,
                idempotencyKey: $normalizedKey,
                actionName: $actionName,
                execution: $execution,
                requestPayload: $requestPayload,
                wrapInTransaction: $wrapInTransaction,
            ),
        );

        return $response;
    }

    /**
     * @param  array<string|int, mixed>  $requestPayload
     * @param  callable(): Response  $execution
     */
    private function processLocked(
        IntegrationCallerContext $caller,
        string $idempotencyKey,
        string $actionName,
        callable $execution,
        array $requestPayload,
        bool $wrapInTransaction,
    ): Response {
        $payloadHash = hash('sha256', json_encode($this->sortKeys($requestPayload), JSON_THROW_ON_ERROR));

        $existing = IntegrationIdempotencyKeyRecord::query()
            ->where('peer', $caller->peer->value)
            ->where('idempotency_key', $idempotencyKey)
            ->first();

        if ($existing !== null) {
            return $this->buildReplayResponse($existing, $actionName, $payloadHash);
        }

        $ttlDays = max(1, min(90, (int) config('integrations.idempotency_ttl_days', 14)));

        $recordReceipt = static function (Response $response) use ($caller, $idempotencyKey, $actionName, $payloadHash, $ttlDays): void {
            $statusCode = $response->getStatusCode();
            $responsePayload = null;

            if ($response instanceof JsonResponse) {
                $decoded = json_decode($response->getContent() ?: '{}', true);
                $responsePayload = is_array($decoded) ? $decoded : null;
            }

            IntegrationIdempotencyKeyRecord::query()->create([
                'peer' => $caller->peer->value,
                'idempotency_key' => $idempotencyKey,
                'action_name' => $actionName,
                'payload_hash' => $payloadHash,
                'status' => $statusCode >= 400 ? ($statusCode === 409 ? 'conflict' : 'failed') : 'completed',
                'response_code' => $statusCode,
                'response_payload' => $responsePayload,
                'request_id' => $caller->requestId,
                'expires_at' => now()->addDays($ttlDays),
            ]);
        };

        if ($wrapInTransaction) {
            DB::beginTransaction();

            try {
                $response = $execution();

                if ($response->getStatusCode() >= 500) {
                    DB::rollBack();

                    return $response;
                }

                $recordReceipt($response);
                DB::commit();

                return $response;
            } catch (QueryException $e) {
                DB::rollBack();

                $winner = IntegrationIdempotencyKeyRecord::query()
                    ->where('peer', $caller->peer->value)
                    ->where('idempotency_key', $idempotencyKey)
                    ->first();

                if ($winner !== null) {
                    return $this->buildReplayResponse($winner, $actionName, $payloadHash);
                }

                throw $e;
            } catch (Throwable $e) {
                DB::rollBack();

                throw $e;
            }
        }

        $response = $execution();
        if ($response->getStatusCode() >= 500) {
            return $response;
        }

        try {
            $recordReceipt($response);
        } catch (QueryException $e) {
            $winner = IntegrationIdempotencyKeyRecord::query()
                ->where('peer', $caller->peer->value)
                ->where('idempotency_key', $idempotencyKey)
                ->first();

            if ($winner !== null) {
                return $this->buildReplayResponse($winner, $actionName, $payloadHash);
            }

            throw $e;
        }

        return $response;
    }

    private function buildReplayResponse(
        IntegrationIdempotencyKeyRecord $existing,
        string $actionName,
        string $payloadHash,
    ): JsonResponse {
        if ($existing->action_name !== $actionName || ! hash_equals($existing->payload_hash, $payloadHash)) {
            throw new IntegrationIdempotencyConflictException;
        }

        $decodedPayload = $existing->response_payload;
        if ($decodedPayload === null && is_string($rawPayload = $existing->getRawOriginal('response_payload'))) {
            $decoded = json_decode($rawPayload, true);
            $decodedPayload = is_array($decoded) ? $decoded : [];
        }

        /** @var array<string, mixed> $payload */
        $payload = is_array($decodedPayload) ? $decodedPayload : [];

        return new JsonResponse($payload, $existing->response_code, [
            'X-Idempotent-Replayed' => 'true',
        ]);
    }

    /**
     * @param  array<string|int, mixed>  $payload
     * @return array<string|int, mixed>
     */
    private function sortKeys(array $payload): array
    {
        foreach ($payload as $key => $value) {
            if (is_array($value)) {
                $payload[$key] = $this->sortKeys($value);
            }
        }

        if (! array_is_list($payload)) {
            ksort($payload, SORT_STRING);
        }

        return $payload;
    }
}
