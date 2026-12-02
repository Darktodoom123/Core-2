<?php

namespace App\Platform\Identity\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Platform\Identity\Models\EmailOneTimeCode;
use App\Platform\Identity\Models\User;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Auth\Passwords\PasswordBroker;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password as PasswordRule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

final class NewPasswordController extends Controller
{
    public function create(Request $request): Response
    {
        $email = Str::lower(trim($request->string('email')->toString()));
        $rawToken = $request->route('token');
        $token = is_string($rawToken) ? trim($rawToken) : '';

        $user = $email !== '' ? User::query()->where('email', $email)->first() : null;
        $broker = Password::broker();

        $linkValid = $user instanceof User
            && $token !== ''
            && $broker instanceof PasswordBroker
            && $broker->tokenExists($user, $token);

        return Inertia::render('auth/reset-password', [
            'email' => $email,
            'token' => $token,
            'link_valid' => $linkValid,
            'strict_password_policy' => ! app()->environment(['local', 'testing']),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $rawEmail = $request->input('email');
        $rawToken = $request->input('token');

        $normalized = [];

        if (is_string($rawEmail)) {
            $normalized['email'] = Str::lower(trim($rawEmail));
        }

        if (is_string($rawToken)) {
            $normalized['token'] = trim($rawToken);
        }

        if ($normalized !== []) {
            $request->merge($normalized);
        }

        $request->validate([
            'token' => ['required', 'string'],
            'email' => ['required', 'string', 'email'],
            'password' => ['required', 'string', 'confirmed', PasswordRule::defaults()],
        ]);

        $status = Password::reset(
            [
                'email' => Str::lower(trim($request->string('email')->toString())),
                'token' => trim($request->string('token')->toString()),
                'password' => $request->string('password')->toString(),
                'password_confirmation' => $request->string('password_confirmation')->toString(),
            ],
            function (User $user, string $password): void {
                $user->forceFill([
                    'password' => Hash::make($password),
                    'remember_token' => Str::random(60),
                ])->save();

                // Revoke device trust, active web sessions, API tokens, and pending challenges
                $user->trustedDevices()->delete();
                $user->tokens()->delete();
                DB::table('sessions')->where('user_id', $user->id)->delete();
                EmailOneTimeCode::query()->where('user_id', $user->id)->delete();

                event(new PasswordReset($user));
            },
        );

        if ($status !== Password::PasswordReset) {
            throw ValidationException::withMessages(['email' => __(Password::InvalidToken)]);
        }

        return redirect()->route('login')->with('status', __(Password::PasswordReset));
    }
}
