<?php

namespace App\Platform\Security\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class EnforceFetchMetadata
{
    /**
     * @var list<string>
     */
    private const array VARY_HEADERS = [
        'Sec-Fetch-Dest',
        'Sec-Fetch-Mode',
        'Sec-Fetch-Site',
    ];

    /**
     * @var list<string>
     */
    private const array ALLOWED_SITES = [
        'same-origin',
        'none',
    ];

    /**
     * @var list<string>
     */
    private const array DISALLOWED_NAVIGATE_DESTS = [
        'object',
        'embed',
        'iframe',
        'frame',
    ];

    /**
     * Enforce Fetch Metadata resource isolation before authentication or authorization.
     */
    public function handle(Request $request, Closure $next): Response
    {
        if (! $this->shouldSkipEnforcement($request) && ! $this->isAllowedRequest($request)) {
            $response = $this->buildForbiddenResponse($request);
            $this->appendVaryHeaders($response);

            return $response;
        }

        /** @var Response $response */
        $response = $next($request);
        $this->appendVaryHeaders($response);

        return $response;
    }

    private function shouldSkipEnforcement(Request $request): bool
    {
        return $request->is('api/*') || $request->is('security/csp-report');
    }

    private function isAllowedRequest(Request $request): bool
    {
        $site = $this->normalizeHeader($request, 'Sec-Fetch-Site');

        // Allow non-browser clients, mobile apps, tests, and legacy browsers that omit Sec-Fetch-Site.
        if ($site === '') {
            return true;
        }

        // Allow same-origin and user-initiated direct navigations (bookmarks/typed URLs).
        if (in_array($site, self::ALLOWED_SITES, true)) {
            return true;
        }

        $mode = $this->normalizeHeader($request, 'Sec-Fetch-Mode');
        $dest = $this->normalizeHeader($request, 'Sec-Fetch-Dest');

        // Allow top-level cross-site and same-site GET navigations, excluding embedded contexts.
        if (
            in_array($site, ['cross-site', 'same-site'], true)
            && $mode === 'navigate'
            && $request->isMethod('GET')
            && ! in_array($dest, self::DISALLOWED_NAVIGATE_DESTS, true)
        ) {
            return true;
        }

        return false;
    }

    private function buildForbiddenResponse(Request $request): Response
    {
        if ($request->expectsJson()) {
            $requestId = $request->attributes->get('request_id') ?? $request->header('X-Request-Id');
            $payload = [
                'message' => 'Cross-site request blocked by Fetch Metadata policy.',
                'error' => 'forbidden',
            ];

            if (is_string($requestId) && $requestId !== '') {
                $payload['request_id'] = $requestId;
            }

            return response()->json($payload, Response::HTTP_FORBIDDEN);
        }

        return response('Forbidden', Response::HTTP_FORBIDDEN);
    }

    private function normalizeHeader(Request $request, string $name): string
    {
        $value = $request->header($name);

        return is_string($value) ? strtolower(trim($value)) : '';
    }

    private function appendVaryHeaders(Response $response): void
    {
        $existingValues = $response->headers->all('Vary');
        $tokens = [];
        $seenLower = [];

        foreach ($existingValues as $headerValue) {
            if (! is_string($headerValue)) {
                continue;
            }

            foreach (explode(',', $headerValue) as $part) {
                $trimmed = trim($part);
                if ($trimmed === '') {
                    continue;
                }

                $lower = strtolower($trimmed);
                if (! isset($seenLower[$lower])) {
                    $seenLower[$lower] = true;
                    $tokens[] = $trimmed;
                }
            }
        }

        foreach (self::VARY_HEADERS as $varyHeader) {
            $lower = strtolower($varyHeader);
            if (! isset($seenLower[$lower])) {
                $seenLower[$lower] = true;
                $tokens[] = $varyHeader;
            }
        }

        $response->headers->set('Vary', implode(', ', $tokens));
    }
}
