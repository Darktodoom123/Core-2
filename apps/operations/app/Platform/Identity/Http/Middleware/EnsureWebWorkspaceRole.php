<?php

namespace App\Platform\Identity\Http\Middleware;

use App\Platform\Identity\Models\User;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\Response;

/**
 * The web workspace is for office roles only. Operators work in the field
 * app, so any web session that belongs to one is ended here.
 */
final class EnsureWebWorkspaceRole
{
    public const string MESSAGE = 'Operators sign in with the Core 2 field app. The web workspace is for office staff.';

    public function handle(Request $request, Closure $next): Response
    {
        $user = Auth::guard('web')->user();

        if (! $user instanceof User || ! $user->isFieldOnly()) {
            return $next($request);
        }

        ValidateActiveSession::forget($request);
        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        // Page loads go back to sign-in with the reason; writes and data calls are refused.
        if ($request->isMethod('GET') && ! $request->expectsJson()) {
            Inertia::clearHistory();
            $redirect = redirect()->route('login')->withErrors(['username' => self::MESSAGE]);
            $response = Inertia::location($redirect);
            $response->headers->set('Clear-Site-Data', '"cache"');

            return $response;
        }

        if ($request->expectsJson()) {
            return response()->json([
                'message' => self::MESSAGE,
                'error' => 'web_access_denied',
            ], Response::HTTP_FORBIDDEN);
        }

        abort(Response::HTTP_FORBIDDEN, self::MESSAGE);
    }
}
