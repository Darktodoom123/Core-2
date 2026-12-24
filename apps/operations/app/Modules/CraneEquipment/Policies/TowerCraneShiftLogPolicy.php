<?php

namespace App\Modules\CraneEquipment\Policies;

use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Models\UnitLink;
use Illuminate\Database\Eloquent\Builder;

final class TowerCraneShiftLogPolicy
{
    public function viewAny(User $user): bool
    {
        return $user->can(PermissionName::EquipmentViewAll->value)
            || $user->can(PermissionName::EquipmentViewAssigned->value);
    }

    public function create(User $user, OperationalAsset $asset, ?DispatchJob $dispatchJob = null): bool
    {
        if (
            $user->hasRole(RoleName::OperationsManager->value)
            || $user->can(PermissionName::EquipmentMaintain->value)
        ) {
            return true;
        }

        if (! $user->hasRole(RoleName::CraneOperator->value)) {
            return false;
        }

        if ($dispatchJob !== null) {
            $jobHasOpenAsset = DispatchAssetAssignment::query()
                ->open()
                ->where('dispatch_job_id', $dispatchJob->id)
                ->where('operational_asset_id', $asset->id)
                ->exists();

            $jobHasOperator = $dispatchJob->personnelAssignments()
                ->open()
                ->where('user_id', $user->id)
                ->where(static function (Builder $query): void {
                    $query->whereNull('response_status')
                        ->orWhere('response_status', '!=', AssignmentResponse::Rejected->value);
                })
                ->exists();

            $hasMatchingUnitLink = UnitLink::query()
                ->open()
                ->where('user_id', $user->id)
                ->where('operational_asset_id', $asset->id)
                ->where('dispatch_job_id', $dispatchJob->id)
                ->exists();

            return $hasMatchingUnitLink || ($jobHasOpenAsset && $jobHasOperator);
        }

        if (
            UnitLink::query()
                ->open()
                ->where('user_id', $user->id)
                ->where('operational_asset_id', $asset->id)
                ->exists()
        ) {
            return true;
        }

        $assignedJobIds = DispatchPersonnelAssignment::query()
            ->open()
            ->where('user_id', $user->id)
            ->where(static function (Builder $responseQuery): void {
                $responseQuery
                    ->whereNull('response_status')
                    ->orWhere('response_status', '!=', AssignmentResponse::Rejected->value);
            })
            ->select('dispatch_job_id');

        return DispatchAssetAssignment::query()
            ->open()
            ->where('operational_asset_id', $asset->id)
            ->whereIn('dispatch_job_id', $assignedJobIds)
            ->whereHas('job', static function (Builder $jobQuery): void {
                $jobQuery->whereNotIn('status', [
                    DispatchStatus::Draft->value,
                    DispatchStatus::PendingApproval->value,
                    DispatchStatus::Completed->value,
                    DispatchStatus::Cancelled->value,
                ]);
            })
            ->exists();
    }
}
