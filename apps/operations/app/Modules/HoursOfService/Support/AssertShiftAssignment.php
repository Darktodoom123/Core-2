<?php

namespace App\Modules\HoursOfService\Support;

use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Models\UnitLink;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Validation\ValidationException;

final class AssertShiftAssignment
{
    public static function assertAssigned(
        User $user,
        ?int $operationalAssetId,
        ?int $dispatchJobId,
    ): void {
        if ($dispatchJobId !== null && ! self::isAssignedToJob($user, $dispatchJobId)) {
            throw ValidationException::withMessages([
                'dispatch_job_id' => 'Choose a dispatch job actively assigned to you.',
            ]);
        }

        if ($operationalAssetId !== null && ! self::isAssignedToAsset($user, $operationalAssetId, $dispatchJobId)) {
            throw ValidationException::withMessages([
                'operational_asset_id' => 'Choose an operational asset actively assigned to you.',
            ]);
        }
    }

    /**
     * Allow finishing or certifying a shift with the asset/job already recorded
     * on that shift (or its duty logs) even if the assignment has since ended,
     * while still rejecting unrelated spoofed IDs.
     */
    public static function assertAssignedOrOnShift(
        User $user,
        ?OperatorShift $shift,
        ?int $operationalAssetId,
        ?int $dispatchJobId,
    ): void {
        if ($dispatchJobId !== null && ! self::isJobOnShift($shift, $dispatchJobId) && ! self::isAssignedToJob($user, $dispatchJobId)) {
            throw ValidationException::withMessages([
                'dispatch_job_id' => 'Choose a dispatch job actively assigned to you.',
            ]);
        }

        if ($operationalAssetId !== null && ! self::isAssetOnShift($shift, $operationalAssetId) && ! self::isAssignedToAsset($user, $operationalAssetId, $dispatchJobId)) {
            throw ValidationException::withMessages([
                'operational_asset_id' => 'Choose an operational asset actively assigned to you.',
            ]);
        }
    }

    private static function isJobOnShift(?OperatorShift $shift, int $dispatchJobId): bool
    {
        if ($shift === null) {
            return false;
        }

        if ($shift->dispatch_job_id !== null && (int) $shift->dispatch_job_id === $dispatchJobId) {
            return true;
        }

        return $shift->dutyLogs()->where('dispatch_job_id', $dispatchJobId)->exists();
    }

    private static function isAssetOnShift(?OperatorShift $shift, int $operationalAssetId): bool
    {
        if ($shift === null) {
            return false;
        }

        if ($shift->operational_asset_id !== null && (int) $shift->operational_asset_id === $operationalAssetId) {
            return true;
        }

        return $shift->dutyLogs()->where('operational_asset_id', $operationalAssetId)->exists();
    }

    private static function isAssignedToJob(User $user, int $dispatchJobId): bool
    {
        if (self::activePersonnelAssignmentsQuery($user)->where('dispatch_job_id', $dispatchJobId)->exists()) {
            return true;
        }

        return UnitLink::query()
            ->open()
            ->where('user_id', $user->id)
            ->where('dispatch_job_id', $dispatchJobId)
            ->exists();
    }

    private static function isAssignedToAsset(User $user, int $operationalAssetId, ?int $dispatchJobId): bool
    {
        $hasOpenUnitLink = UnitLink::query()
            ->open()
            ->where('user_id', $user->id)
            ->where('operational_asset_id', $operationalAssetId)
            ->when($dispatchJobId !== null, fn (Builder $query) => $query->where('dispatch_job_id', $dispatchJobId))
            ->exists();

        if ($hasOpenUnitLink) {
            return true;
        }

        $assignedJobIds = self::activePersonnelAssignmentsQuery($user)
            ->when($dispatchJobId !== null, fn (Builder $query) => $query->where('dispatch_job_id', $dispatchJobId))
            ->select('dispatch_job_id');

        return self::startsWithinEarlyWindow(DispatchAssetAssignment::query()->open())
            ->where('operational_asset_id', $operationalAssetId)
            ->whereIn('dispatch_job_id', $assignedJobIds)
            ->exists();
    }

    /** @return Builder<DispatchPersonnelAssignment> */
    private static function activePersonnelAssignmentsQuery(User $user): Builder
    {
        return self::startsWithinEarlyWindow(DispatchPersonnelAssignment::query()->open())
            ->where('user_id', $user->id)
            ->where(function (Builder $query): void {
                $query->whereNull('response_status')
                    ->orWhere('response_status', '!=', AssignmentResponse::Rejected->value);
            });
    }

    /**
     * Accept assignments that are already active or become active within the
     * configured early-start window, so operators can log the drive to site.
     *
     * @template TModel of DispatchPersonnelAssignment|DispatchAssetAssignment
     *
     * @param  Builder<TModel>  $query
     * @return Builder<TModel>
     */
    private static function startsWithinEarlyWindow(Builder $query): Builder
    {
        $earliestActiveFrom = now()->addMinutes(max(0, (int) config('hours_of_service.shift_early_start_minutes', 0)));

        return $query->where(function (Builder $query) use ($earliestActiveFrom): void {
            $query->whereNull('active_from')->orWhere('active_from', '<=', $earliestActiveFrom);
        });
    }
}
