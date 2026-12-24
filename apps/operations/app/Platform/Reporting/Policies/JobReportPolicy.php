<?php

namespace App\Platform\Reporting\Policies;

use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Assignment\Models\EquipmentHandover;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Models\JobReport;

class JobReportPolicy
{
    public function viewAny(User $user): bool
    {
        return $user->can(PermissionName::ReportsViewAll->value)
            || $user->can(PermissionName::ReportsViewDispatch->value)
            || $user->can(PermissionName::ReportsViewOwn->value);
    }

    public function view(User $user, JobReport $report): bool
    {
        if ($user->can(PermissionName::ReportsViewAll->value) || $user->can(PermissionName::ReportsViewDispatch->value)) {
            return true;
        }

        if ((int) $user->id === (int) $report->author_id) {
            return true;
        }

        if ($user->can(PermissionName::ReportsViewOwn->value) || $user->can(PermissionName::DispatchUpdateOwnStatus->value)) {
            return $report->job()
                ->whereHas('personnelAssignments', static function ($query) use ($user): void {
                    $query->where(static function ($open): void {
                        $open->whereNull('active_until')->orWhere('active_until', '>', now());
                    })
                        ->where('user_id', $user->id)
                        ->where(static function ($statusQuery): void {
                            $statusQuery->whereNull('response_status')
                                ->orWhere('response_status', '!=', AssignmentResponse::Rejected->value);
                        });
                })
                ->exists();
        }

        return false;
    }

    public function create(User $user, DispatchJob $job): bool
    {
        if (self::isAdministrator($user)) {
            return false;
        }

        if ($user->can(PermissionName::ReportsViewAll->value) || $user->can(PermissionName::DispatchViewAll->value)) {
            return true;
        }

        if ($user->can(PermissionName::ReportsViewOwn->value) || $user->can(PermissionName::DispatchUpdateOwnStatus->value)) {
            $hasOpenAssignment = $job->personnelAssignments()
                ->open()
                ->where('user_id', $user->id)
                ->where(static function ($query): void {
                    $query->whereNull('response_status')
                        ->orWhere('response_status', '!=', AssignmentResponse::Rejected->value);
                })
                ->exists();

            if ($hasOpenAssignment) {
                return true;
            }

            return EquipmentHandover::query()
                ->where('dispatch_job_id', $job->id)
                ->where('outgoing_user_id', $user->id)
                ->whereNotNull('claimed_at')
                ->whereNull('cancelled_at')
                ->exists();
        }

        return false;
    }

    /** Administrators hold every permission but do not file field reports. */
    public static function isAdministrator(User $user): bool
    {
        return $user->hasRole(RoleName::SystemAdministrator->value);
    }
}
