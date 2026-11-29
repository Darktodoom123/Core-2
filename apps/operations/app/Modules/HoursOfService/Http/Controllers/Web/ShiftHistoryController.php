<?php

namespace App\Modules\HoursOfService\Http\Controllers\Web;

use App\Http\Controllers\Controller;
use App\Modules\HoursOfService\Queries\ShiftHistoryQuery;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Past and open operator shifts for office review of DOLE-OSHC hours. */
final class ShiftHistoryController extends Controller
{
    public function __invoke(Request $request, ShiftHistoryQuery $history): JsonResponse
    {
        /** @var User $viewer */
        $viewer = $request->user();

        // Same office audience as the current-shift view.
        abort_unless(
            $viewer->can(PermissionName::DispatchViewAll->value)
            || $viewer->can(PermissionName::FleetViewAll->value)
            || $viewer->can(PermissionName::EquipmentViewAll->value)
            || $viewer->can(PermissionName::AssignmentsCreate->value),
            403,
        );

        return response()->json($history->handle($request));
    }
}
