<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Http\Controllers\V1;

use App\Http\Controllers\Controller;
use App\Platform\Integrations\Data\IntegrationCallerContext;
use App\Platform\Integrations\Services\IntegrationIdempotencyService;
use App\Platform\Integrations\Support\HmacRequestSigner;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class IntegrationPingController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        $caller = $this->verifiedCaller($request);

        return $this->handshakeResponse($caller, 'GET', null);
    }

    public function store(Request $request, IntegrationIdempotencyService $idempotency): JsonResponse
    {
        $caller = $this->verifiedCaller($request);

        // Validate optional Idempotency-Key strictly as UUID without writing to the database.
        $validatedKey = $idempotency->validateKey($caller->idempotencyKey, required: false);

        return $this->handshakeResponse($caller, 'POST', $validatedKey);
    }

    private function verifiedCaller(Request $request): IntegrationCallerContext
    {
        $caller = $request->attributes->get(IntegrationCallerContext::REQUEST_ATTRIBUTE);
        abort_unless($caller instanceof IntegrationCallerContext, 401, 'Invalid or missing service authentication.');

        return $caller;
    }

    private function handshakeResponse(
        IntegrationCallerContext $caller,
        string $method,
        ?string $idempotencyKey,
    ): JsonResponse {
        $now = CarbonImmutable::now('UTC');
        $toleranceSeconds = max(30, min(900, (int) config('integrations.tolerance_seconds', 300)));

        $data = [
            'status' => 'ok',
            'service' => 'core2-operations',
            'protocol_version' => HmacRequestSigner::PROTOCOL_VERSION,
            'peer' => $caller->peer->value,
            'scope' => $caller->scope,
            'method' => $method,
            'key_slot' => $caller->keySlot,
            'server_time' => $now->toIso8601String(),
            'server_unix' => $now->getTimestamp(),
            'tolerance_window_seconds' => $toleranceSeconds,
        ];

        if ($method === 'POST') {
            $data['idempotency_key'] = $idempotencyKey;
        }

        return response()->json([
            'data' => $data,
            'request_id' => $caller->requestId,
        ], 200);
    }
}
