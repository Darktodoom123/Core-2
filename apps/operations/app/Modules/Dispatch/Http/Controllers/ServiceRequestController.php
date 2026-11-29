<?php

namespace App\Modules\Dispatch\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Dispatch\Models\ServiceRequest;
use App\Platform\Identity\Enums\PermissionName;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Gate;

/**
 * Read-only: service requests (job orders) arrive from Core 1 (IF-C1-001).
 * Core-2 has no local entry; seed data stands in until Core 1 is connected.
 */
final class ServiceRequestController extends Controller
{
    public function index(): JsonResponse
    {
        Gate::authorize(PermissionName::DispatchViewAll->value);

        return response()->json(['data' => ServiceRequest::query()->with('client')->latest('scheduled_date')->paginate(50)]);
    }
}
