<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Http\Middleware;

use App\Platform\Integrations\Data\IntegrationCallerContext;
use App\Platform\Integrations\Enums\IntegrationPeer;
use App\Platform\Integrations\Exceptions\IntegrationMisconfiguredException;
use App\Platform\Integrations\Support\HmacRequestSigner;
use App\Platform\Integrations\Support\IntegrationPeerRegistry;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

final class VerifyExternalServiceSignature
{
    private static ?string $ephemeralDummySecret = null;

    public function __construct(
        private readonly IntegrationPeerRegistry $registry,
        private readonly HmacRequestSigner $signer,
    ) {}

    public function handle(
        Request $request,
        Closure $next,
        ?string $requiredScope = null,
        ?string $allowedPeersPipeList = null,
    ): Response {
        $requestId = $this->resolveRequestId($request);

        // 1. Fail closed on route wiring errors (missing/wildcard scope or unknown peer slug).
        $normalizedScope = is_string($requiredScope) ? trim($requiredScope) : '';
        if (
            $normalizedScope === ''
            || $normalizedScope === '*'
            || preg_match('/^[a-z0-9][a-z0-9._:-]{1,63}$/', $normalizedScope) !== 1
        ) {
            Log::critical('integration.route.misconfigured', [
                'reason' => 'invalid_required_scope',
                'path' => $request->getPathInfo(),
                'request_id' => $requestId,
            ]);

            return $this->jsonError(
                message: 'Integration route is misconfigured.',
                error: 'integration_misconfigured',
                status: 500,
                requestId: $requestId,
            );
        }

        /** @var list<IntegrationPeer> $allowedPeers */
        $allowedPeers = [];
        if (is_string($allowedPeersPipeList) && trim($allowedPeersPipeList) !== '') {
            foreach (explode('|', $allowedPeersPipeList) as $rawPeer) {
                $peerEnum = IntegrationPeer::tryFrom(trim($rawPeer));
                if ($peerEnum === null) {
                    Log::critical('integration.route.misconfigured', [
                        'reason' => 'unknown_route_peer',
                        'path' => $request->getPathInfo(),
                        'request_id' => $requestId,
                    ]);

                    return $this->jsonError(
                        message: 'Integration route is misconfigured.',
                        error: 'integration_misconfigured',
                        status: 500,
                        requestId: $requestId,
                    );
                }

                $allowedPeers[] = $peerEnum;
            }
        }

        // 2. Enforce payload size cap before reading/hashing the body.
        $maxPayloadBytes = max(4096, min(1048576, (int) config('integrations.max_payload_bytes', 262144)));
        $contentLengthHeader = $request->header('Content-Length');
        if (is_string($contentLengthHeader) && ctype_digit($contentLengthHeader) && (int) $contentLengthHeader > $maxPayloadBytes) {
            Log::warning('integration.inbound.rejected', [
                'reason' => 'payload_too_large',
                'path' => $request->getPathInfo(),
                'ip' => $request->ip(),
                'request_id' => $requestId,
            ]);

            return $this->jsonError(
                message: 'Request payload exceeds the maximum allowed integration size.',
                error: 'integration_payload_too_large',
                status: 413,
                requestId: $requestId,
            );
        }

        $rawBody = (string) $request->getContent();
        if (strlen($rawBody) > $maxPayloadBytes) {
            Log::warning('integration.inbound.rejected', [
                'reason' => 'payload_too_large',
                'path' => $request->getPathInfo(),
                'ip' => $request->ip(),
                'request_id' => $requestId,
            ]);

            return $this->jsonError(
                message: 'Request payload exceeds the maximum allowed integration size.',
                error: 'integration_payload_too_large',
                status: 413,
                requestId: $requestId,
            );
        }

        // 3. Enforce per-IP failed-auth flood protection before evaluating signatures.
        $failedAuthKey = 'integrations:failed_auth:'.($request->ip() ?: 'unknown');
        $failedAuthLimit = max(1, (int) config('integrations.failed_auth_rate_limit_per_minute', 30));

        if (RateLimiter::tooManyAttempts($failedAuthKey, $failedAuthLimit)) {
            $retryAfter = max(1, RateLimiter::availableIn($failedAuthKey));

            return $this->jsonError(
                message: 'Too many failed authentication attempts. Please slow down.',
                error: 'rate_limited',
                status: 429,
                requestId: $requestId,
                extraPayload: ['retry_after' => $retryAfter],
                extraHeaders: ['Retry-After' => (string) $retryAfter],
            );
        }

        // 4. Eagerly validate enabled peer secret configuration (disabled peers are skipped).
        try {
            $this->registry->assertEnabledPeersConfigurationValid();
        } catch (IntegrationMisconfiguredException $exception) {
            Log::critical('integration.config.invalid', [
                'peer' => $exception->peer?->value,
                'reason' => $exception->reasonCode,
                'request_id' => $requestId,
            ]);

            return $this->jsonError(
                message: 'Integration service is temporarily unavailable.',
                error: 'integration_unavailable',
                status: 503,
                requestId: $requestId,
            );
        }

        // 5. Extract and validate single-valued authentication headers.
        $serviceName = $this->singleRequiredHeader($request, 'X-Service-Name');
        if ($serviceName === null || preg_match('/^[a-z0-9][a-z0-9_-]{1,31}$/', $serviceName) !== 1) {
            return $this->rejectUnauthorized($request, $requestId, $failedAuthKey, 'invalid_service_name', null);
        }

        $timestampHeader = $this->singleRequiredHeader($request, 'X-Timestamp');
        if ($timestampHeader === null || preg_match('/^[1-9][0-9]{9,11}$/', $timestampHeader) !== 1) {
            return $this->rejectUnauthorized($request, $requestId, $failedAuthKey, 'invalid_timestamp', $serviceName);
        }

        $toleranceSeconds = max(30, min(900, (int) config('integrations.tolerance_seconds', 300)));
        if (abs(now()->getTimestamp() - (int) $timestampHeader) > $toleranceSeconds) {
            return $this->rejectUnauthorized($request, $requestId, $failedAuthKey, 'timestamp_expired', $serviceName);
        }

        $payloadDigest = $this->singleRequiredHeader($request, 'X-Payload-Digest');
        if ($payloadDigest === null || preg_match('/^[a-f0-9]{64}$/', $payloadDigest) !== 1) {
            return $this->rejectUnauthorized($request, $requestId, $failedAuthKey, 'invalid_payload_digest_header', $serviceName);
        }

        $signature = $this->singleRequiredHeader($request, 'X-Signature');
        if ($signature === null || preg_match('/^[a-f0-9]{64}$/', $signature) !== 1) {
            return $this->rejectUnauthorized($request, $requestId, $failedAuthKey, 'invalid_signature_header', $serviceName);
        }

        $idempotencyKey = $this->singleOptionalHeader($request, 'Idempotency-Key');
        if ($idempotencyKey === false) {
            return $this->rejectUnauthorized($request, $requestId, $failedAuthKey, 'invalid_idempotency_key_header', $serviceName);
        }

        // 6. Reject body smuggling on GET/HEAD and enforce unconditional SHA-256 body digest match.
        $method = strtoupper($request->getMethod());
        if (in_array($method, ['GET', 'HEAD'], true) && $rawBody !== '') {
            return $this->rejectUnauthorized($request, $requestId, $failedAuthKey, 'body_not_allowed_for_method', $serviceName);
        }

        $expectedDigest = hash('sha256', $rawBody);
        if (! hash_equals($expectedDigest, $payloadDigest)) {
            return $this->rejectUnauthorized($request, $requestId, $failedAuthKey, 'payload_digest_mismatch', $serviceName);
        }

        // 7. Canonicalize raw URI path and query without parse_url/parse_str quirks.
        $rawUri = $request->getRequestUri();
        $uriParts = explode('?', $rawUri, 2);
        $canonicalPath = $this->signer->validateAndCanonicalizePath($uriParts[0]);
        if ($canonicalPath === null) {
            return $this->rejectUnauthorized($request, $requestId, $failedAuthKey, 'non_canonical_path', $serviceName);
        }

        $canonicalQuery = $this->signer->canonicalizeRawQueryString($uriParts[1] ?? '');
        $canonicalTarget = $canonicalQuery !== '' ? $canonicalPath.'?'.$canonicalQuery : $canonicalPath;

        // 8. Resolve peer and verify enablement + HMAC on a unified constant-time path.
        $peerConfig = $this->registry->find($serviceName);
        $isActiveInboundPeer = $peerConfig !== null && $peerConfig->enabled && $peerConfig->inboundEnabled;

        $verification = $this->signer->verify(
            serviceName: $serviceName,
            method: $method,
            canonicalTarget: $canonicalTarget,
            timestamp: $timestampHeader,
            payloadDigest: $payloadDigest,
            providedSignature: $signature,
            primarySecret: $isActiveInboundPeer ? $peerConfig->signingSecret : self::dummySecret(),
            previousSecret: ($isActiveInboundPeer && $peerConfig->hasUsablePreviousSecret())
                ? $peerConfig->previousSigningSecret
                : null,
            idempotencyKey: $idempotencyKey,
        );

        if ($peerConfig === null) {
            return $this->rejectUnauthorized($request, $requestId, $failedAuthKey, 'unknown_peer', $serviceName);
        }

        if (! $peerConfig->enabled) {
            return $this->rejectUnauthorized($request, $requestId, $failedAuthKey, 'peer_disabled', $serviceName);
        }

        if (! $peerConfig->inboundEnabled) {
            return $this->rejectUnauthorized($request, $requestId, $failedAuthKey, 'inbound_disabled', $serviceName);
        }

        if (! $verification->valid || $verification->keySlot === null) {
            return $this->rejectUnauthorized($request, $requestId, $failedAuthKey, 'signature_mismatch', $serviceName);
        }

        if ($verification->keySlot === IntegrationCallerContext::KEY_SLOT_PREVIOUS) {
            Log::warning('integration.inbound.previous_secret_used', [
                'peer' => $peerConfig->peer->value,
                'path' => $canonicalPath,
                'request_id' => $requestId,
            ]);
        }

        // 9. Post-HMAC authorization: enforce peer route allowlist and required scope.
        if (
            ! $peerConfig->hasScope($normalizedScope)
            || ($allowedPeers !== [] && ! in_array($peerConfig->peer, $allowedPeers, true))
        ) {
            Log::warning('integration.inbound.scope_forbidden', [
                'peer' => $peerConfig->peer->value,
                'required_scope' => $normalizedScope,
                'path' => $canonicalPath,
                'request_id' => $requestId,
            ]);

            return $this->jsonError(
                message: 'Authenticated peer is not authorized for this integration scope.',
                error: 'integration_scope_forbidden',
                status: 403,
                requestId: $requestId,
            );
        }

        $request->attributes->set(
            IntegrationCallerContext::REQUEST_ATTRIBUTE,
            new IntegrationCallerContext(
                peer: $peerConfig->peer,
                scope: $normalizedScope,
                keySlot: $verification->keySlot,
                requestId: $requestId,
                idempotencyKey: $idempotencyKey !== '' ? $idempotencyKey : null,
            ),
        );

        return $next($request);
    }

    private function singleRequiredHeader(Request $request, string $name): ?string
    {
        $values = $request->headers->all($name);
        if (count($values) !== 1) {
            return null;
        }

        $value = $values[0];
        if (
            ! is_string($value)
            || $value === ''
            || $value !== trim($value)
            || preg_match('/[\x00-\x1F\x7F]/', $value) === 1
        ) {
            return null;
        }

        return $value;
    }

    /**
     * @return string|false Empty string when absent, valid string when single-valued, false when malformed or duplicated.
     */
    private function singleOptionalHeader(Request $request, string $name): string|false
    {
        $values = $request->headers->all($name);
        if ($values === []) {
            return '';
        }

        if (count($values) !== 1) {
            return false;
        }

        $value = $values[0];
        if (
            ! is_string($value)
            || strlen($value) > 128
            || $value !== trim($value)
            || preg_match('/[\x00-\x20\x7F,]/', $value) === 1
        ) {
            return false;
        }

        return $value;
    }

    private function rejectUnauthorized(
        Request $request,
        string $requestId,
        string $failedAuthKey,
        string $reason,
        ?string $peer,
    ): JsonResponse {
        RateLimiter::hit($failedAuthKey, 60);

        Log::warning('integration.inbound.rejected', [
            'peer' => $peer,
            'reason' => $reason,
            'path' => $request->getPathInfo(),
            'ip' => $request->ip(),
            'request_id' => $requestId,
        ]);

        return $this->jsonError(
            message: 'Invalid or missing service authentication.',
            error: 'integration_unauthorized',
            status: 401,
            requestId: $requestId,
        );
    }

    private function resolveRequestId(Request $request): string
    {
        $rawId = $request->attributes->get('request_id') ?? $request->header('X-Request-Id');

        return is_string($rawId) && preg_match('/^[A-Za-z0-9._:-]{1,64}$/', $rawId) === 1
            ? $rawId
            : (string) Str::uuid();
    }

    private static function dummySecret(): string
    {
        return self::$ephemeralDummySecret ??= bin2hex(random_bytes(32));
    }

    /**
     * @param  array<string, mixed>  $extraPayload
     * @param  array<string, string>  $extraHeaders
     */
    private function jsonError(
        string $message,
        string $error,
        int $status,
        string $requestId,
        array $extraPayload = [],
        array $extraHeaders = [],
    ): JsonResponse {
        return response()->json([
            'message' => $message,
            'error' => $error,
            'request_id' => $requestId,
            ...$extraPayload,
        ], $status, [
            'X-Request-Id' => $requestId,
            'Cache-Control' => 'no-store, private',
            'Pragma' => 'no-cache',
            ...$extraHeaders,
        ]);
    }
}
