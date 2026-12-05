<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Exceptions;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use RuntimeException;

final class IntegrationIdempotencyConflictException extends RuntimeException
{
    public function __construct(
        string $message = 'This idempotency key was already used for a different request payload or action.',
    ) {
        parent::__construct($message);
    }

    public function render(Request $request): JsonResponse
    {
        $rawId = $request->attributes->get('request_id') ?? $request->header('X-Request-Id');
        $requestId = is_string($rawId) && preg_match('/^[A-Za-z0-9._:-]{1,64}$/', $rawId) === 1
            ? $rawId
            : (string) Str::uuid();

        return response()->json([
            'message' => $this->getMessage(),
            'error' => 'idempotency_conflict',
            'request_id' => $requestId,
        ], 409, [
            'X-Request-Id' => $requestId,
            'Cache-Control' => 'no-store, private',
            'Pragma' => 'no-cache',
        ]);
    }
}
