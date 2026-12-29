<?php

declare(strict_types=1);

namespace App\Modules\HoursOfService\Queries;

use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Platform\Identity\Models\User;
use App\Platform\Workspace\ViewModels\OperationsWorkspaceViewModel;
use Illuminate\Database\Eloquent\Builder;

/**
 * Whose shift still runs after a manager took them off a job (BR-HOS-007). It
 * only reads: the person ends the shift in the app, or a manager closes it in
 * Hours with a reason.
 *
 * @phpstan-type OpenShift array{user_id: int, name: string, hours_url: string|null, can_close: bool}
 */
final class OpenShiftsAfterReplacement
{
    /**
     * @param  list<int>  $endedAssignmentIds
     * @return list<OpenShift>
     */
    public function for(DispatchJob $job, array $endedAssignmentIds, User $viewer): array
    {
        if ($endedAssignmentIds === []) {
            return [];
        }

        $shifts = OperatorShift::query()
            ->active()
            ->with('user:id,name')
            ->whereIn('user_id', $this->assignments($job)->whereKey($endedAssignmentIds)->select('user_id'))
            ->whereNotIn('user_id', $this->assignments($job)->whereNull('active_until')->select('user_id'))
            // The shift goes on for a reason while the person still works on another live job.
            ->whereDoesntHave('dispatchJob', fn (Builder $other): Builder => $other
                ->whereKeyNot($job->id)
                ->whereNotIn('status', [DispatchStatus::Completed, DispatchStatus::Cancelled])
                ->whereHas('personnelAssignments', fn (Builder $assignment): Builder => $assignment
                    ->whereNull('active_until')
                    ->whereColumn('dispatch_personnel_assignments.user_id', 'operator_shifts.user_id')))
            ->orderBy('id')
            ->get(['id', 'user_id']);
        $canOpenHours = self::canOpenHours($viewer);

        return array_values($shifts->unique('user_id')->map(static fn (OperatorShift $shift): array => [
            'user_id' => (int) $shift->user_id,
            'name' => $shift->user->name,
            'hours_url' => $canOpenHours ? "/?view=reports&report=hours&operator_id={$shift->user_id}&days=all" : null,
            'can_close' => $canOpenHours && ShiftHistoryQuery::canForceClose($viewer),
        ])->all());
    }

    /** @return Builder<DispatchPersonnelAssignment> */
    private function assignments(DispatchJob $job): Builder
    {
        return DispatchPersonnelAssignment::query()->where('dispatch_job_id', $job->id);
    }

    /** Reports is not on everyone's menu, and Hours has its own audience. */
    private static function canOpenHours(User $viewer): bool
    {
        return ShiftHistoryQuery::canView($viewer)
            && in_array('reports', array_column(OperationsWorkspaceViewModel::navigation($viewer), 'id'), true);
    }
}
