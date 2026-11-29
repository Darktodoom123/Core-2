<?php

namespace App\Platform\Identity\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Laravel\Sanctum\PersonalAccessToken;
use Symfony\Component\HttpFoundation\Response;

final class EnsurePersonalAccessToken
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if (! $user?->currentAccessToken() instanceof PersonalAccessToken) {
            return response()->json([
                'message' => 'A bearer device token is required for this API.',
            ], Response::HTTP_UNAUTHORIZED);
        }

        if (! $user->tokenCan('api-token')) {
            return response()->json([
                'message' => 'This bearer token lacks the required api-token ability.',
            ], Response::HTTP_FORBIDDEN);
        }

        return $next($request);
    }
}
