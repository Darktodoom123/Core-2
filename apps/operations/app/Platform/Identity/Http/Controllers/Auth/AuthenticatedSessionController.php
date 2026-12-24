<?php

namespace App\Platform\Identity\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Http\Middleware\EnsureWebWorkspaceRole;
use App\Platform\Identity\Http\Middleware\ValidateActiveSession;
use App\Platform\Identity\Http\Requests\Auth\LoginRequest;
use App\Platform\Identity\Models\EmailOneTimeCode;
use App\Platform\Identity\Services\DeviceTrustService;
use App\Platform\Identity\Services\EmailOtpService;
use App\Platform\Identity\Support\UserAgentParser;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\Response as SymfonyResponse;

final class AuthenticatedSessionController extends Controller
{
    public function create(): Response
    {
        return Inertia::render('auth/login', ['status' => session('status')]);
    }

    public function store(
        LoginRequest $request,
        EmailOtpService $otpService,
        DeviceTrustService $trustService,
        RecordAuditEvent $audit,
    ): RedirectResponse {
        $user = $request->validateCredentials();

        // Checked after the password so the response doesn't reveal an account's role.
        if ($user->isFieldOnly()) {
            throw ValidationException::withMessages(['username' => EnsureWebWorkspaceRole::MESSAGE]);
        }

        // Check whether this browser is already trusted for this user
        $trustCookie = DeviceTrustService::readCookieToken($request);
        $trustedDevice = $trustService->verifyTrust($user, $trustCookie);

        if ($user->requiresDeviceVerification() && ! $trustedDevice) {
            $result = $otpService->generateCode(
                user: $user,
                purpose: EmailOneTimeCode::PURPOSE_LOGIN,
                ip: $request->ip(),
            );

            $otpExpiresAt = Carbon::parse($result['expires_at'])->timestamp;

            $request->session()->put('login.two_factor', [
                'user_id' => $user->id,
                'challenge_id' => $result['challenge_id'],
                'expires_at' => $otpExpiresAt,
                'session_expires_at' => now()->addMinutes(TwoFactorChallengeController::CHALLENGE_SESSION_TTL_MINUTES)->timestamp,
            ]);

            return redirect()->route('login.challenge');
        }

        Auth::login($user, false);
        $request->session()->regenerate();
        ValidateActiveSession::track($user, $request);

        $deviceInfo = UserAgentParser::parse($request->userAgent());
        $audit->handle($user, $user, 'user.login', null, [
            'auth_type' => $trustedDevice ? 'trusted_device' : 'password',
            'device' => $deviceInfo['label'],
            'user_agent' => $request->userAgent(),
            'outcome' => 'success',
        ]);

        return redirect()->intended(route('home', absolute: false));
    }

    public function destroy(
        Request $request,
        RecordAuditEvent $audit,
        DeviceTrustService $trustService,
    ): SymfonyResponse {
        $user = $request->user();
        if ($user) {
            $deviceInfo = UserAgentParser::parse($request->userAgent());
            $audit->handle($user, $user, 'user.logout', null, [
                'device' => $deviceInfo['label'],
                'user_agent' => $request->userAgent(),
                'outcome' => 'success',
            ]);
        }

        $forgetDevice = $request->boolean('forget_device');
        if ($user && $forgetDevice) {
            $trustCookie = DeviceTrustService::readCookieToken($request);
            if ($trustCookie !== null) {
                $trustService->revokeByToken($user, $trustCookie);
            }
        }

        ValidateActiveSession::forget($request);
        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();
        Inertia::clearHistory();

        $response = Inertia::location(route('login'));
        $response->headers->set(
            'Clear-Site-Data',
            $forgetDevice ? '"cookies", "storage", "cache"' : '"cache"',
        );

        if ($forgetDevice) {
            foreach (DeviceTrustService::forgetCookies() as $expiredCookie) {
                $response->headers->setCookie($expiredCookie);
            }
        }

        return $response;
    }
}
