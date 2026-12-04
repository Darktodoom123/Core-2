<?php

namespace App\Platform\Security\Http\Controllers;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use JsonException;
use Symfony\Component\HttpFoundation\Response;

final class CspReportController extends Controller
{
    private const int MAX_PAYLOAD_BYTES = 32768;

    private const int MAX_REPORTS_PER_REQUEST = 5;

    private const int MAX_SAMPLE_LENGTH = 40;

    private const int MAX_URL_LENGTH = 512;

    private const int MAX_FIELD_LENGTH = 128;

    public function __invoke(Request $request): Response
    {
        $contentLength = $request->header('Content-Length');
        if (is_string($contentLength) && is_numeric($contentLength) && (int) $contentLength > self::MAX_PAYLOAD_BYTES) {
            return response('', Response::HTTP_REQUEST_ENTITY_TOO_LARGE);
        }

        $rawBody = $request->getContent();
        if (strlen($rawBody) > self::MAX_PAYLOAD_BYTES) {
            return response('', Response::HTTP_REQUEST_ENTITY_TOO_LARGE);
        }

        if (trim($rawBody) === '') {
            return response()->noContent();
        }

        try {
            $decoded = json_decode($rawBody, true, 16, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            return response()->noContent();
        }

        if (! is_array($decoded)) {
            return response()->noContent();
        }

        $requestId = $request->attributes->get('request_id') ?? $request->header('X-Request-Id');
        $resolvedRequestId = is_string($requestId) && $requestId !== '' ? $requestId : null;

        foreach ($this->extractReports($decoded) as $report) {
            Log::warning('security.csp_violation', [
                ...$report,
                'request_id' => $resolvedRequestId,
            ]);
        }

        return response()->noContent();
    }

    /**
     * Extract up to MAX_REPORTS_PER_REQUEST normalized violation payloads from either
     * Reporting API v1 (application/reports+json) or legacy CSP report payloads.
     *
     * @param  array<mixed>  $decoded
     * @return list<array{
     *     format: string,
     *     type: string,
     *     document_url: string|null,
     *     blocked_url: string|null,
     *     effective_directive: string|null,
     *     violated_directive: string|null,
     *     disposition: string|null,
     *     sample: string|null,
     *     source_file: string|null,
     *     line_number: int|null,
     *     column_number: int|null,
     * }>
     */
    private function extractReports(array $decoded): array
    {
        $reports = [];

        if (array_is_list($decoded)) {
            foreach ($decoded as $item) {
                if (! is_array($item) || ! isset($item['body']) || ! is_array($item['body'])) {
                    continue;
                }

                $type = $this->sanitizeString($item['type'] ?? null) ?? 'csp-violation';
                $reports[] = $this->normalizeBody($item['body'], 'reporting-api', $type, $item['url'] ?? null);

                if (count($reports) >= self::MAX_REPORTS_PER_REQUEST) {
                    break;
                }
            }

            return $reports;
        }

        if (isset($decoded['csp-report']) && is_array($decoded['csp-report'])) {
            $reports[] = $this->normalizeBody($decoded['csp-report'], 'csp-report', 'csp-violation', null);

            return $reports;
        }

        if (isset($decoded['body']) && is_array($decoded['body'])) {
            $type = $this->sanitizeString($decoded['type'] ?? null) ?? 'csp-violation';
            $reports[] = $this->normalizeBody($decoded['body'], 'reporting-api', $type, $decoded['url'] ?? null);
        }

        return $reports;
    }

    /**
     * @param  array<mixed>  $body
     * @return array{
     *     format: string,
     *     type: string,
     *     document_url: string|null,
     *     blocked_url: string|null,
     *     effective_directive: string|null,
     *     violated_directive: string|null,
     *     disposition: string|null,
     *     sample: string|null,
     *     source_file: string|null,
     *     line_number: int|null,
     *     column_number: int|null,
     * }
     */
    private function normalizeBody(array $body, string $format, string $type, mixed $fallbackUrl): array
    {
        return [
            'format' => $format,
            'type' => $type,
            'document_url' => $this->sanitizeUrl($body['documentURL'] ?? $body['document-uri'] ?? $fallbackUrl),
            'blocked_url' => $this->sanitizeUrl($body['blockedURL'] ?? $body['blocked-uri'] ?? null),
            'effective_directive' => $this->sanitizeString($body['effectiveDirective'] ?? $body['effective-directive'] ?? null),
            'violated_directive' => $this->sanitizeString($body['violatedDirective'] ?? $body['violated-directive'] ?? null),
            'disposition' => $this->sanitizeString($body['disposition'] ?? null),
            'sample' => $this->sanitizeSample($body['sample'] ?? $body['script-sample'] ?? null),
            'source_file' => $this->sanitizeUrl($body['sourceFile'] ?? $body['source-file'] ?? null),
            'line_number' => $this->sanitizeInt($body['lineNumber'] ?? $body['line-number'] ?? null),
            'column_number' => $this->sanitizeInt($body['columnNumber'] ?? $body['column-number'] ?? null),
        ];
    }

    /**
     * Strip query strings, fragments, and credentials so tokens/PII in URLs never reach logs.
     */
    private function sanitizeUrl(mixed $value): ?string
    {
        if (! is_string($value)) {
            return null;
        }

        $trimmed = trim($value);
        if ($trimmed === '') {
            return null;
        }

        // Preserve standard CSP keyword tokens (e.g. inline, eval, data, blob, trusted-types-sink).
        if (preg_match("/^[a-z0-9._'-]{1,40}$/i", $trimmed) === 1) {
            return $trimmed;
        }

        $parsed = parse_url($trimmed);
        if (! is_array($parsed)) {
            return null;
        }

        $scheme = isset($parsed['scheme']) ? strtolower((string) $parsed['scheme']) : null;
        $host = isset($parsed['host']) ? (string) $parsed['host'] : null;

        if ($scheme === null) {
            $path = isset($parsed['path']) ? (string) $parsed['path'] : '';
            if ($path !== '' && str_starts_with($path, '/') && ! str_starts_with($path, '//')) {
                return mb_substr($this->stripControlChars($path), 0, self::MAX_URL_LENGTH);
            }

            return null;
        }

        if (! in_array($scheme, ['http', 'https', 'ws', 'wss'], true)) {
            return "{$scheme}:";
        }

        if ($host === null || $host === '') {
            return null;
        }

        $port = isset($parsed['port']) ? ':'.(int) $parsed['port'] : '';
        $path = isset($parsed['path']) ? (string) $parsed['path'] : '';

        return mb_substr($this->stripControlChars("{$scheme}://{$host}{$port}{$path}"), 0, self::MAX_URL_LENGTH);
    }

    private function sanitizeSample(mixed $value): ?string
    {
        if (! is_string($value)) {
            return null;
        }

        $trimmed = trim($this->stripControlChars($value));
        if ($trimmed === '') {
            return null;
        }

        return mb_substr($trimmed, 0, self::MAX_SAMPLE_LENGTH);
    }

    private function sanitizeString(mixed $value): ?string
    {
        if (! is_string($value)) {
            return null;
        }

        $trimmed = trim($this->stripControlChars($value));
        if ($trimmed === '') {
            return null;
        }

        return mb_substr($trimmed, 0, self::MAX_FIELD_LENGTH);
    }

    private function sanitizeInt(mixed $value): ?int
    {
        if (is_int($value)) {
            return $value >= 0 ? $value : null;
        }

        if (is_string($value) && ctype_digit(trim($value))) {
            return (int) trim($value);
        }

        return null;
    }

    private function stripControlChars(string $value): string
    {
        $cleaned = preg_replace('/[\r\n\t\x00-\x1F\x7F]+/', ' ', $value);

        return is_string($cleaned) ? $cleaned : $value;
    }
}
