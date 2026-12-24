<?php

namespace App\Modules\CraneEquipment\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Modules\CraneEquipment\Http\Requests\StoreTowerCraneShiftLogRequest;
use App\Modules\Dispatch\Actions\RecordTowerCraneShiftLog;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\TowerCraneShiftLog;
use App\Platform\Idempotency\Services\IdempotentCommandService;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Symfony\Component\HttpFoundation\Response;

final class TowerCraneShiftLogController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        Gate::authorize('viewAny', TowerCraneShiftLog::class);

        /** @var User $user */
        $user = $request->user();

        $query = TowerCraneShiftLog::query()
            ->with(['operator:id,name', 'operationalAsset:id,code,name', 'dispatchJob:id,reference']);

        if (! $user->can(PermissionName::EquipmentViewAll->value)) {
            $query->where(static function (Builder $scope) use ($user): void {
                $scope->where('operator_id', $user->id)
                    ->orWhereIn('operational_asset_id', OperationalAsset::query()->visibleTo($user)->select('id'));
            });
        }

        if ($request->filled('operational_asset_id')) {
            $query->where('operational_asset_id', $request->integer('operational_asset_id'));
        }

        if ($request->filled('dispatch_job_id')) {
            $query->where('dispatch_job_id', $request->integer('dispatch_job_id'));
        }

        if ($request->filled('shift_date')) {
            $query->whereDate('shift_date', (string) $request->query('shift_date'));
        }

        return response()->json(
            $query->orderByDesc('shift_date')
                ->orderByDesc('id')
                ->paginate(25)
        );
    }

    public function store(
        StoreTowerCraneShiftLogRequest $request,
        RecordTowerCraneShiftLog $action,
        IdempotentCommandService $idempotency,
    ): Response {
        $commandId = (string) $idempotency->resolveCommandId($request, required: true);
        $data = $request->validated();

        /** @var OperationalAsset $asset */
        $asset = OperationalAsset::query()->findOrFail((int) $data['operational_asset_id']);
        $job = isset($data['dispatch_job_id'])
            ? DispatchJob::query()->findOrFail((int) $data['dispatch_job_id'])
            : null;

        /** @var User $user */
        $user = $request->user();
        Gate::forUser($user)->authorize('create', [TowerCraneShiftLog::class, $asset, $job]);

        $payload = [
            'operational_asset_id' => (int) $data['operational_asset_id'],
            'dispatch_job_id' => isset($data['dispatch_job_id']) ? (int) $data['dispatch_job_id'] : null,
            'shift_date' => isset($data['shift_date']) && is_string($data['shift_date']) ? $data['shift_date'] : null,
            'shift_type' => isset($data['shift_type']) && is_string($data['shift_type']) ? $data['shift_type'] : 'day',
            'pre_climb_harness_inspected' => (bool) ($data['pre_climb_harness_inspected'] ?? false),
            'pre_climb_ladder_cleared' => (bool) ($data['pre_climb_ladder_cleared'] ?? false),
            'anemometer_verified' => (bool) ($data['anemometer_verified'] ?? false),
            'operating_hours' => (float) $data['operating_hours'],
            'lift_count' => (int) $data['lift_count'],
            'free_slew_engaged' => (bool) ($data['free_slew_engaged'] ?? false),
            'notes' => isset($data['notes']) && is_string($data['notes']) ? $data['notes'] : null,
        ];
        if (array_key_exists('pre_climb_passed', $data)) {
            $payload['pre_climb_passed'] = (bool) $data['pre_climb_passed'];
        }

        return $idempotency->process(
            $user,
            $commandId,
            'tower_crane.shift_log.create',
            null,
            static function () use ($action, $user, $payload): JsonResponse {
                $log = $action->handle($user, $payload);

                return response()->json([
                    'data' => $log->load(['operator:id,name', 'operationalAsset:id,code,name', 'dispatchJob:id,reference']),
                ], 201);
            },
            $data,
        );
    }
}
