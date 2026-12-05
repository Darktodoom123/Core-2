<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

final class IntegrationResponseHeaders
{
    public function handle(Request $request, Closure $next): Response
    {
        $rawId = $request->attributes->get('request_id') ?? $request->header('X-Request-Id');
        $requestId = is_string($rawId) && preg_match('/^[A-Za-z0-9._:-]{1,64}$/', $rawId) === 1
            ? $rawId
            : (string) Str::uuid();

        $request->attributes->set('request_id', $requestId);
        $request->headers->set('X-Request-Id', $requestId);

        /** @var Response $response */
        $response = $next($request);

        $response->headers->set('Cache-Control', 'no-store, private');
        $response->headers->set('Pragma', 'no-cache');
        $response->headers->set('X-Request-Id', $requestId);

        return $response;
    }
}
