<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Http\Middleware;

use App\Platform\Integrations\Data\IntegrationCallerContext;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/**
 * Post-authentication per-peer rate limiter.
 *
 * Intentionally composes (never subclasses) ThrottleRequests so Laravel's
 * SortedMiddleware cannot reorder it ahead of VerifyExternalServiceSignature.
 */
final class ThrottleVerifiedIntegrationPeer
{
    public function __construct(private readonly ThrottleRequests $throttle) {}

    public function handle(Request $request, Closure $next, string $limiter = 'integrations'): Response
    {
        $caller = $request->attributes->get(IntegrationCallerContext::REQUEST_ATTRIBUTE);

        if (! $caller instanceof IntegrationCallerContext) {
            $rawId = $request->attributes->get('request_id') ?? $request->header('X-Request-Id');
            $requestId = is_string($rawId) && preg_match('/^[A-Za-z0-9._:-]{1,64}$/', $rawId) === 1
                ? $rawId
                : (string) Str::uuid();

            Log::critical('integration.route.misconfigured', [
                'reason' => 'throttle_invoked_without_verified_caller',
                'path' => $request->getPathInfo(),
                'request_id' => $requestId,
            ]);

            return response()->json([
                'message' => 'Integration route is misconfigured.',
                'error' => 'integration_misconfigured',
                'request_id' => $requestId,
            ], 500, [
                'X-Request-Id' => $requestId,
                'Cache-Control' => 'no-store, private',
                'Pragma' => 'no-cache',
            ]);
        }

        /** @var Response $response */
        $response = $this->throttle->handle($request, $next, $limiter);

        return $response;
    }
}
