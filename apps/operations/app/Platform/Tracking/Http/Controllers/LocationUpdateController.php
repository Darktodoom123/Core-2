<?php

namespace App\Platform\Tracking\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Tracking\Models\LocationUpdate;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Gate;

final class LocationUpdateController extends Controller
{
    public function index(): JsonResponse
    {
        Gate::authorize(PermissionName::TrackingViewAll->value);

        return response()->json([
            'data' => LocationUpdate::query()
                ->with(['user:id,name', 'asset:id,code,name,location', 'job:id,reference,title,site'])
                ->latest('captured_at')
                ->paginate(100),
        ]);
    }
}
