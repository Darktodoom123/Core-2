<?php

namespace App\Platform\Workspace\Http\Middleware;

use App\Platform\Identity\Models\User;
use App\Platform\Workspace\Support\ActiveSosIncidents;
use Illuminate\Http\Request;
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
        $user = $request->user();
        $role = $user?->operationalRole();

        return [
            ...parent::share($request),
            'name' => config('app.name'),
            'flash' => fn (): mixed => $request->session()->get('flash'),
            'auth' => [
                'user' => $user,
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
}
