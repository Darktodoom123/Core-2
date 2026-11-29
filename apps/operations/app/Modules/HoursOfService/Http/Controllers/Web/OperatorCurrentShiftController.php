<?php

namespace App\Modules\HoursOfService\Http\Controllers\Web;

use App\Http\Controllers\Controller;
use App\Modules\HoursOfService\Enums\ShiftStatus;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Modules\HoursOfService\Queries\CalculateHosClocksQuery;
use App\Modules\HoursOfService\Support\DoleOperatingLimit;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class OperatorCurrentShiftController extends Controller
{
    public function __invoke(Request $request, User $user, CalculateHosClocksQuery $hosClocks): JsonResponse
    {
        $viewer = $request->user();
        $authorized = $viewer !== null && (
            (int) $viewer->id === (int) $user->id
            || $viewer->can(PermissionName::DispatchViewAll->value)
            || $viewer->can(PermissionName::FleetViewAll->value)
            || $viewer->can(PermissionName::EquipmentViewAll->value)
            || $viewer->can(PermissionName::AssignmentsCreate->value)
        );

        if (! $authorized) {
            abort(403);
        }

        /** @var OperatorShift|null $activeShift */
        $activeShift = OperatorShift::query()
            ->with(['activeDutyLog.operationalAsset', 'dutyLogs.operationalAsset', 'operationalAsset'])
            ->where('user_id', $user->id)
            ->whereIn('status', ShiftStatus::openValues())
            ->latest('started_at')
            ->first();

        $thresholds = [
            'warning_minutes' => DoleOperatingLimit::WARNING_MINUTES,
            'cap_minutes' => DoleOperatingLimit::CAP_MINUTES,
        ];

        $operator = [
            'id' => (int) $user->id,
            'name' => $user->name,
        ];

        if ($activeShift === null) {
            return response()->json([
                'operator' => $operator,
                'shift' => null,
                'dole_thresholds' => $thresholds,
            ]);
        }

        $summary = $hosClocks->activeShiftSummary($activeShift);
        $limitCounterMinutes = (int) $summary['limit_counter_minutes'];

        return response()->json([
            'operator' => $operator,
            'shift' => array_merge($summary, [
                'id' => (int) $activeShift->id,
                'operator_id' => (int) $user->id,
                'operational_asset_id' => $activeShift->operational_asset_id !== null
                    ? (int) $activeShift->operational_asset_id
                    : null,
                'dispatch_job_id' => $activeShift->dispatch_job_id !== null
                    ? (int) $activeShift->dispatch_job_id
                    : null,
                'dole_limit_reached' => $limitCounterMinutes >= DoleOperatingLimit::CAP_MINUTES,
            ]),
            'dole_thresholds' => $thresholds,
        ]);
    }
}
