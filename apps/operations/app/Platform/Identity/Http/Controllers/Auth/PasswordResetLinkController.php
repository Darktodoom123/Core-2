<?php

namespace App\Platform\Identity\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;

final class PasswordResetLinkController extends Controller
{
    public function create(): Response
    {
        return Inertia::render('auth/forgot-password', ['status' => session('status')]);
    }

    public function store(Request $request): RedirectResponse
    {
        $rawEmail = $request->input('email');

        if (is_string($rawEmail)) {
            $request->merge([
                'email' => Str::lower(trim($rawEmail)),
            ]);
        }

        $request->validate([
            'email' => ['required', 'string', 'email'],
        ]);

        $email = Str::lower(trim($request->string('email')->toString()));

        Password::sendResetLink(['email' => $email]);

        return back()->with('status', 'If the account exists, a password reset link has been sent.');
    }
}
