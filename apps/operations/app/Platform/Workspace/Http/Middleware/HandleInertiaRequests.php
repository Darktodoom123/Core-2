<?php

namespace App\Platform\Workspace\Http\Middleware;

use App\Platform\Identity\Models\User;
use App\Platform\Workspace\Support\ActiveSosIncidents;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Middleware;

final class HandleInertiaRequests extends Middleware
{
    /** @var string */
    protected $rootView = 'app';

    public function version(Request $request): ?string
    {
        return parent::version($request);
    }

    /**
     * @return array<string, mixed>
     */
    public function share(Request $request): array
    {
        $this->keepUnseenFlash($request);

        $user = $request->user();
        $role = $user?->operationalRole();

        Inertia::encryptHistory($this->shouldEncryptHistory($request, $user));

        return [
            ...parent::share($request),
            'name' => config('app.name'),
            'flash' => fn (): mixed => $this->flash($request),
            'auth' => [
                'user' => $this->serializeUser($user),
                'role' => $role?->value,
                'role_label' => $role?->label(),
                'prototype_role' => $role?->prototypeValue(),
                'permissions' => fn (): array => $user?->getAllPermissions()
                    ->pluck('name')->sort()->values()->all() ?? [],
            ],
            // v3: the SOS strip stays on every in-app screen while an incident is open.
            'sos_strip' => fn (): array => $user instanceof User
                ? ActiveSosIncidents::for($user)
                : [],
        ];
    }

    /** The id lets the browser tell a new message from one its history hands back. */
    private function flash(Request $request): mixed
    {
        $flash = $request->session()->get('flash');

        return is_array($flash) ? [...$flash, 'id' => (string) Str::uuid()] : $flash;
    }

    /**
     * A background request (a poll, or a partial reload that does not ask for the
     * message) can land between a save and the page that follows it. It must not
     * use up the message that page is about to show.
     */
    private function keepUnseenFlash(Request $request): void
    {
        if (! $request->isMethod('GET') || ! $request->hasSession() || ! $request->session()->has('flash')) {
            return;
        }

        $partial = $request->header('X-Inertia-Partial-Data');
        $showsFlash = $request->header('X-Inertia') !== null
            ? $partial === null || in_array('flash', explode(',', $partial), true)
            : ! $request->expectsJson();

        if (! $showsFlash) {
            $request->session()->flash('flash', $request->session()->get('flash'));
        }
    }

    /**
     * Project an explicit allowlist of public identity fields so sensitive columns
     * or eager-loaded relations on User never leak into serialized Inertia payloads.
     *
     * @return array{
     *     id: int,
     *     name: string,
     *     username: string,
     *     email: string,
     *     email_verified_at: string|null,
     *     is_active: bool
     * }|null
     */
    private function serializeUser(?User $user): ?array
    {
        if (! $user instanceof User) {
            return null;
        }

        return [
            'id' => (int) $user->getKey(),
            'name' => $user->name,
            'username' => $user->username,
            'email' => $user->email,
            'email_verified_at' => $user->email_verified_at?->toIso8601String(),
            'is_active' => (bool) $user->is_active,
        ];
    }

    /**
     * Encrypt Inertia browser history state for authenticated pages whenever the
     * browser is in a secure context (HTTPS or loopback) where Web Crypto is available.
     */
    private function shouldEncryptHistory(Request $request, ?User $user): bool
    {
        if (! $user instanceof User) {
            return false;
        }

        return $request->isSecure()
            || in_array(strtolower($request->getHost()), ['localhost', '127.0.0.1', '::1'], true);
    }
}
