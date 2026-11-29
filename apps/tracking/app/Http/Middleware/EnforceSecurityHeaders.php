<?php

namespace Tracking\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class EnforceSecurityHeaders
{
    /**
     * Apply baseline security headers and strip server disclosure headers.
     */
    public function handle(Request $request, Closure $next): Response
    {
        /** @var Response $response */
        $response = $next($request);

        foreach (['X-Powered-By', 'Server'] as $header) {
            $response->headers->remove($header);
            if (function_exists('header_remove')) {
                @header_remove($header);
            }
        }

        $response->headers->set('X-Content-Type-Options', 'nosniff');
        $response->headers->set('X-Frame-Options', 'DENY');
        $response->headers->set('Referrer-Policy', 'no-referrer');

        return $response;
    }
}
