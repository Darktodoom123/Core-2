<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Support;

use App\Platform\Integrations\Data\IntegrationCallerContext;
use App\Platform\Integrations\Data\SignatureVerificationResult;
use App\Platform\Integrations\Data\SignedRequestHeaders;
use InvalidArgumentException;
use SensitiveParameter;

final class HmacRequestSigner
{
    public const string PROTOCOL_VERSION = 'CORE2-INT-V1';

    /**
     * Build signed headers using the 7-line CORE2-INT-V1 canonical signing contract.
     *
     * @param  array<array-key, mixed>  $query
     */
    public function sign(
        string $serviceName,
        string $method,
        string $path,
        #[SensitiveParameter] string $secret,
        string $rawBody = '',
        array $query = [],
        ?string $idempotencyKey = null,
        ?int $timestamp = null,
    ): SignedRequestHeaders {
        $normalizedService = strtolower(trim($serviceName));
        if (preg_match('/^[a-z0-9][a-z0-9_-]{1,31}$/', $normalizedService) !== 1) {
            throw new InvalidArgumentException('Invalid integration service name for HMAC signing.');
        }

        $normalizedMethod = strtoupper(trim($method));
        if ($normalizedMethod === '' || preg_match('/^[A-Z]+$/', $normalizedMethod) !== 1) {
            throw new InvalidArgumentException('Invalid HTTP method for HMAC signing.');
        }

        $parts = explode('?', $path, 2);
        $rawPath = $parts[0];
        $rawQueryFromPath = $parts[1] ?? '';

        $canonicalPath = $this->validateAndCanonicalizePath($rawPath);
        if ($canonicalPath === null) {
            throw new InvalidArgumentException('Invalid or non-canonical request path for HMAC signing.');
        }

        $canonicalQuery = $this->mergeAndCanonicalizeQuery($rawQueryFromPath, $query);
        $canonicalTarget = $canonicalQuery !== '' ? $canonicalPath.'?'.$canonicalQuery : $canonicalPath;

        $effectiveTimestamp = (string) ($timestamp ?? time());
        $payloadDigest = hash('sha256', $rawBody);
        $canonicalIdempotencyKey = $this->normalizeIdempotencyKeyForSigning($idempotencyKey);

        $stringToSign = $this->buildCanonicalString(
            serviceName: $normalizedService,
            method: $normalizedMethod,
            canonicalTarget: $canonicalTarget,
            timestamp: $effectiveTimestamp,
            payloadDigest: $payloadDigest,
            idempotencyKey: $canonicalIdempotencyKey,
        );

        $signature = hash_hmac('sha256', $stringToSign, $secret);

        $headers = [
            'X-Service-Name' => $normalizedService,
            'X-Timestamp' => $effectiveTimestamp,
            'X-Payload-Digest' => $payloadDigest,
            'X-Signature' => $signature,
            'Accept' => 'application/json',
        ];

        if ($canonicalIdempotencyKey !== '') {
            $headers['Idempotency-Key'] = $canonicalIdempotencyKey;
        }

        return new SignedRequestHeaders(
            headers: $headers,
            canonicalTarget: $canonicalTarget,
            timestamp: $effectiveTimestamp,
            payloadDigest: $payloadDigest,
            signature: $signature,
        );
    }

    /**
     * Verify a signature in constant time against primary and optional previous signing secrets.
     */
    public function verify(
        string $serviceName,
        string $method,
        string $canonicalTarget,
        string $timestamp,
        string $payloadDigest,
        string $providedSignature,
        #[SensitiveParameter] string $primarySecret,
        #[SensitiveParameter] ?string $previousSecret = null,
        string $idempotencyKey = '',
    ): SignatureVerificationResult {
        $stringToSign = $this->buildCanonicalString(
            serviceName: strtolower($serviceName),
            method: strtoupper($method),
            canonicalTarget: $canonicalTarget,
            timestamp: $timestamp,
            payloadDigest: $payloadDigest,
            idempotencyKey: $idempotencyKey,
        );

        $expectedPrimary = hash_hmac('sha256', $stringToSign, $primarySecret);
        if (hash_equals($expectedPrimary, $providedSignature)) {
            return SignatureVerificationResult::matched(IntegrationCallerContext::KEY_SLOT_PRIMARY);
        }

        if ($previousSecret !== null && $previousSecret !== '') {
            $expectedPrevious = hash_hmac('sha256', $stringToSign, $previousSecret);
            if (hash_equals($expectedPrevious, $providedSignature)) {
                return SignatureVerificationResult::matched(IntegrationCallerContext::KEY_SLOT_PREVIOUS);
            }
        }

        return SignatureVerificationResult::rejected('signature_mismatch');
    }

    public function buildCanonicalString(
        string $serviceName,
        string $method,
        string $canonicalTarget,
        string $timestamp,
        string $payloadDigest,
        string $idempotencyKey = '',
    ): string {
        return implode("\n", [
            self::PROTOCOL_VERSION,
            $serviceName,
            $method,
            $canonicalTarget,
            $timestamp,
            $payloadDigest,
            $idempotencyKey,
        ]);
    }

    /**
     * Validate a raw request path and reject traversal, double slashes, encoded slashes, and trailing slashes.
     */
    public function validateAndCanonicalizePath(string $rawPath): ?string
    {
        if ($rawPath === '' || ! str_starts_with($rawPath, '/')) {
            return null;
        }

        if (preg_match('/[\x00-\x20\x7F]/', $rawPath) === 1) {
            return null;
        }

        if (
            str_contains($rawPath, '://')
            || str_contains($rawPath, '//')
            || str_contains($rawPath, '\\')
            || str_contains($rawPath, '?')
            || str_contains($rawPath, '#')
            || preg_match('/%2f|%5c|%00/i', $rawPath) === 1
        ) {
            return null;
        }

        if (strlen($rawPath) > 1 && str_ends_with($rawPath, '/')) {
            return null;
        }

        $segments = explode('/', ltrim($rawPath, '/'));
        foreach ($segments as $segment) {
            $decoded = rawurldecode($segment);
            if ($decoded === '.' || $decoded === '..' || str_contains($decoded, '/') || str_contains($decoded, '\\')) {
                return null;
            }
        }

        return $rawPath;
    }

    /**
     * Manually canonicalize a raw RFC-3986 query string without PHP parse_str() key mangling.
     */
    public function canonicalizeRawQueryString(string $rawQuery): string
    {
        if ($rawQuery === '') {
            return '';
        }

        $pairs = $this->parseRawQueryPairs($rawQuery);

        return $this->encodeAndSortQueryPairs($pairs);
    }

    /**
     * Merge an optional raw query string with an associative query parameter array and canonicalize per RFC 3986.
     *
     * @param  array<array-key, mixed>  $params
     */
    public function mergeAndCanonicalizeQuery(string $rawQuery, array $params): string
    {
        $pairs = $rawQuery !== '' ? $this->parseRawQueryPairs($rawQuery) : [];

        if ($params !== []) {
            $this->flattenQueryArray($params, '', $pairs);
        }

        return $this->encodeAndSortQueryPairs($pairs);
    }

    /**
     * @return list<array{0: string, 1: string}>
     */
    private function parseRawQueryPairs(string $rawQuery): array
    {
        $pairs = [];

        foreach (explode('&', $rawQuery) as $segment) {
            if ($segment === '') {
                continue;
            }

            $parts = explode('=', $segment, 2);
            $key = rawurldecode($parts[0]);
            $value = array_key_exists(1, $parts) ? rawurldecode($parts[1]) : '';
            $pairs[] = [$key, $value];
        }

        return $pairs;
    }

    /**
     * @param  array<array-key, mixed>  $params
     * @param  list<array{0: string, 1: string}>  $pairs
     */
    private function flattenQueryArray(array $params, string $prefix, array &$pairs): void
    {
        foreach ($params as $key => $value) {
            if ($value === null) {
                continue;
            }

            $fullKey = $prefix === '' ? (string) $key : "{$prefix}[{$key}]";

            if (is_array($value)) {
                $this->flattenQueryArray($value, $fullKey, $pairs);
            } elseif (is_bool($value)) {
                $pairs[] = [$fullKey, $value ? '1' : '0'];
            } else {
                $pairs[] = [$fullKey, (string) $value];
            }
        }
    }

    /**
     * @param  list<array{0: string, 1: string}>  $pairs
     */
    private function encodeAndSortQueryPairs(array $pairs): string
    {
        if ($pairs === []) {
            return '';
        }

        $encoded = array_map(
            static fn (array $pair): array => [rawurlencode($pair[0]), rawurlencode($pair[1])],
            $pairs,
        );

        usort(
            $encoded,
            static fn (array $a, array $b): int => strcmp($a[0], $b[0]) ?: strcmp($a[1], $b[1]),
        );

        return implode('&', array_map(
            static fn (array $pair): string => $pair[0].'='.$pair[1],
            $encoded,
        ));
    }

    private function normalizeIdempotencyKeyForSigning(?string $idempotencyKey): string
    {
        if ($idempotencyKey === null || $idempotencyKey === '') {
            return '';
        }

        if ($idempotencyKey !== trim($idempotencyKey) || preg_match('/[\x00-\x20\x7F,]/', $idempotencyKey) === 1 || strlen($idempotencyKey) > 128) {
            throw new InvalidArgumentException('Invalid Idempotency-Key header value for HMAC signing.');
        }

        return $idempotencyKey;
    }
}
