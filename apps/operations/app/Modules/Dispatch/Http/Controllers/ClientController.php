<?php

namespace App\Modules\Dispatch\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Dispatch\Models\Client;
use App\Platform\Identity\Enums\PermissionName;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Gate;

/**
 * Read-only: Core 1 owns clients (IF-C1-001). Core-2 has no local client
 * creation; seed data stands in until Core 1 is connected.
 */
final class ClientController extends Controller
{
    public function index(): JsonResponse
    {
        Gate::authorize(PermissionName::DispatchViewAll->value);

        return response()->json(['data' => Client::query()->orderBy('company_name')->paginate(50)]);
    }
}
