<?php

namespace App\Modules\CraneEquipment\Http\Controllers\Web;

use App\Http\Controllers\Controller;
use App\Modules\Dispatch\Models\TowerCraneShiftLog;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

final class TowerCraneShiftLogController extends Controller
{
    public function index(Request $request, OperationalAsset $operationalAsset): JsonResponse
    {
        Gate::authorize('viewAny', TowerCraneShiftLog::class);

        /** @var User $user */
        $user = $request->user();
        if (! $user->can(PermissionName::EquipmentViewAll->value)) {
            abort_unless(
                OperationalAsset::query()->visibleTo($user)->whereKey($operationalAsset->id)->exists(),
                404,
            );
        }

        $logs = TowerCraneShiftLog::query()
            ->where('operational_asset_id', $operationalAsset->id)
            ->with(['operator:id,name', 'dispatchJob:id,reference'])
            ->orderByDesc('shift_date')
            ->orderByDesc('id')
            ->paginate(25);

        return response()->json($logs);
    }
}
