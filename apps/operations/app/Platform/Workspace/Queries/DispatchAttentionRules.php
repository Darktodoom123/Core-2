<?php

declare(strict_types=1);

namespace App\Platform\Workspace\Queries;

use App\Modules\Dispatch\Models\ApprovalRequest;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Facades\DB;

/**
 * Why an open dispatch needs a person (FR-DSP-053). The desk filter and its
 * counts, the causes sent with each job, which Today lists, and the Dispatch
 * sidebar badge all read these rules, so they cannot disagree.
 */
final class DispatchAttentionRules
{
    public const array PREPARATION = ['draft', 'pending_approval', 'scheduled'];

    public const array EXECUTION = ['dispatched', 'accepted', 'en_route', 'arrived', 'working'];

    /** Sent out or about to be, but nobody has set off (accepted is legacy, BR-DSP-021). */
    private const array NOT_YET_STARTED = ['scheduled', 'dispatched', 'accepted'];

    private const array PERSONNEL_TYPES = ['driver', 'crane_operator'];

    private const array ASSET_TYPES = ['truck', 'vehicle', 'crane', 'mobile_crane', 'tower_crane', 'equipment'];

    /** @param Builder<DispatchJob> $query */
    public function apply(Builder $query, User $user): void
    {
        $causes = $this->causes($user);
        $query->whereIn('status', [...self::PREPARATION, ...self::EXECUTION])
            ->where(static function (Builder $attention) use ($causes): void {
                foreach ($causes as $cause) {
                    $attention->orWhere($cause);
                }
            });
    }

    /**
     * The causes that hold for each job, in the order a person should read them.
     *
     * @param  list<int|string>  $jobIds
     * @return array<int, list<string>>
     */
    public function causesFor(User $user, array $jobIds): array
    {
        if ($jobIds === []) {
            return [];
        }

        $rows = null;
        $causes = $this->causes($user);
        foreach ($causes as $name => $cause) {
            $matching = DispatchJob::query()
                ->whereKey($jobIds)
                ->whereIn('status', [...self::PREPARATION, ...self::EXECUTION])
                ->where($cause)
                ->toBase()
                ->select('dispatch_jobs.id')
                ->selectRaw('CAST(? AS VARCHAR(40)) as cause', [$name]);
            $rows = $rows === null ? $matching : $rows->unionAll($matching);
        }

        $byJob = [];
        foreach ($rows?->get() ?? [] as $row) {
            $byJob[(int) $row->id][] = (string) $row->cause;
        }
        $order = array_keys($causes);

        return array_map(static fn (array $found): array => array_values(array_intersect($order, $found)), $byJob);
    }

    /**
     * Someone declined and nobody took the place. A person limited to their
     * own assignments is not told about a colleague's decline.
     *
     * @param  Builder<DispatchJob>  $job
     */
    public function declined(Builder $job, User $user): void
    {
        $job->whereIn('status', [...self::PREPARATION, ...self::EXECUTION])
            ->whereHas('personnelAssignments', static fn (Builder $assignments) => $assignments
                ->unreplacedDecline()
                ->when(
                    ! $user->can(PermissionName::AssignmentsViewAll->value),
                    static fn (Builder $own) => $own->where('user_id', $user->id),
                ));
    }

    /**
     * A reported delay is current while the job is running; none is ever closed.
     *
     * @param  Builder<DispatchJob>  $job
     */
    public function delayed(Builder $job): void
    {
        $job->whereIn('status', self::EXECUTION)->whereHas('delays');
    }

    /**
     * Planned start has passed and the job has not started. Information only.
     *
     * @param  Builder<DispatchJob>  $job
     */
    public function notStarted(Builder $job): void
    {
        $job->whereIn('status', self::NOT_YET_STARTED)->where('scheduled_start', '<', now());
    }

    /**
     * Planned end has passed and the job is still open. Information only.
     *
     * @param  Builder<DispatchJob>  $job
     */
    public function pastEnd(Builder $job): void
    {
        $job->whereIn('status', [...self::PREPARATION, ...self::EXECUTION])->where('scheduled_end', '<', now());
    }

    /**
     * Late against its schedule, or with a current delay; each job once.
     *
     * @param  Builder<DispatchJob>  $job
     */
    public function lateOrDelayed(Builder $job): void
    {
        $job->where(function (Builder $either): void {
            $either->where(fn (Builder $delayed) => $this->delayed($delayed))
                ->orWhere(fn (Builder $waiting) => $this->notStarted($waiting))
                ->orWhere(fn (Builder $overrun) => $this->pastEnd($overrun));
        });
    }

    /**
     * Saved in full but never activated, with the start due before the end of
     * tomorrow in Manila. Anything that would stop activation is its own cause.
     *
     * @param  Builder<DispatchJob>  $job
     */
    public function readyToSend(Builder $job): void
    {
        $this->unsent($job);
        $job->whereNot(fn (Builder $missing) => $this->planMissing($missing));
    }

    /**
     * The same, held back by the resource plan that activation asks for.
     *
     * @param  Builder<DispatchJob>  $job
     */
    public function unsentWithoutPlan(Builder $job): void
    {
        $this->unsent($job);
        $job->where(fn (Builder $missing) => $this->planMissing($missing));
    }

    /**
     * Never activated, due before the end of tomorrow in Manila, and nothing
     * wrong with the crew or units themselves.
     *
     * @param  Builder<DispatchJob>  $job
     */
    private function unsent(Builder $job): void
    {
        $job->whereIn('status', self::PREPARATION)
            ->where('scheduled_start', '<', CarbonImmutable::now('Asia/Manila')->addDays(2)->startOfDay()->utc())
            ->whereNot(fn (Builder $missing) => $this->incomplete($missing))
            ->whereDoesntHave('personnelAssignments', static fn (Builder $assignments) => $assignments->unreplacedDecline())
            ->whereNotExists($this->overlapQuery('dispatch_asset_assignments', 'operational_asset_id'))
            ->whereNotExists($this->overlapQuery('dispatch_personnel_assignments', 'user_id'))
            ->whereNot(fn (Builder $blocked) => $this->unitProblem($blocked));
    }

    /**
     * The "Record … before activation" blockers of DispatchResourceRequirements:
     * a manual booking with no plan, or a plan with a side that asks for nothing.
     *
     * @param  Builder<DispatchJob>  $job
     */
    private function planMissing(Builder $job): void
    {
        $job->whereDoesntHave('projectShift')->where(function (Builder $plan): void {
            $plan->where(static fn (Builder $manual) => $manual
                ->whereNull('resource_requirements')
                ->whereNull('source_type')
                ->whereHas('canonicalHandoff', static fn (Builder $handoff) => $handoff->where('source_type', 'manual')))
                ->orWhere(fn (Builder $partial) => $partial
                    ->whereNotNull('resource_requirements')
                    ->where(fn (Builder $side) => $side
                        ->whereNot(fn (Builder $crew) => $this->asksFor($crew, 'personnel', self::PERSONNEL_TYPES))
                        ->orWhereNot(fn (Builder $units) => $this->asksFor($units, 'assets', self::ASSET_TYPES))));
        });
    }

    /**
     * @param  Builder<DispatchJob>  $job
     * @param  list<string>  $types
     */
    private function asksFor(Builder $job, string $group, array $types): void
    {
        foreach ($types as $type) {
            $job->orWhere(new JsonInteger("dispatch_jobs.resource_requirements->{$group}->{$type}"), '>', 0);
        }
    }

    /**
     * A unit that is only out on its job is not a problem.
     *
     * @param  Builder<DispatchJob>  $job
     */
    private function unitProblem(Builder $job): void
    {
        $job->whereHas('assetAssignments', static fn (Builder $assignments) => $assignments
            ->whereNull('active_until')
            ->whereIn('operational_asset_id', NonDispatchableAssetFilter::needsAttention(OperationalAsset::query())->select('operational_assets.id')));
    }

    /**
     * Jobs still being prepared without the crew or equipment they need.
     *
     * @param  Builder<DispatchJob>  $job
     */
    public function incomplete(Builder $job): void
    {
        $job->where(function (Builder $missing): void {
            $missing->where(fn (Builder $crew) => $this->crewMissing($crew))
                ->orWhere(fn (Builder $equipment) => $this->equipmentMissing($equipment));
        });
    }

    /** @param Builder<DispatchJob> $job */
    private function crewMissing(Builder $job): void
    {
        $this->short($job, 'personnelAssignments', 'personnel', self::PERSONNEL_TYPES);
    }

    /** @param Builder<DispatchJob> $job */
    private function equipmentMissing(Builder $job): void
    {
        $this->short($job, 'assetAssignments', 'assets', self::ASSET_TYPES);
    }

    /** @return array<string, Closure(Builder<DispatchJob>): mixed> */
    private function causes(User $user): array
    {
        $causes = [
            'crew_declined' => fn (Builder $job) => $this->declined($job, $user),
            'delayed' => fn (Builder $job) => $this->delayed($job),
            'not_started' => fn (Builder $job) => $this->notStarted($job),
            'past_end' => fn (Builder $job) => $this->pastEnd($job),
            'schedule_overlap' => fn (Builder $job) => $job
                ->whereExists($this->overlapQuery('dispatch_asset_assignments', 'operational_asset_id'))
                ->orWhereExists($this->personnelOverlapQuery($user)),
            'unit_problem' => fn (Builder $job) => $this->unitProblem($job),
            'crew_missing' => fn (Builder $job) => $this->crewMissing($job),
            'equipment_missing' => fn (Builder $job) => $this->equipmentMissing($job),
        ];

        if ($user->can(PermissionName::DispatchActivate->value)) {
            $causes['ready_to_send'] = fn (Builder $job) => $this->readyToSend($job);
            $causes['plan_missing'] = fn (Builder $job) => $this->unsentWithoutPlan($job);
        }

        $approvalKinds = ApprovalRequest::pendingDispatchKindsFor($user);
        if ($approvalKinds !== []) {
            // Same rule as ApprovalRequestPolicy::decide.
            $mayDecideOwn = $user->hasAnyRole([RoleName::SystemAdministrator->value, RoleName::OperationsManager->value]);
            $causes['approval_pending'] = static fn (Builder $job) => $job->whereHas('approvals', static fn (Builder $approvals) => $approvals
                ->whereIn('kind', $approvalKinds)
                ->where('status', 'pending')
                ->when(! $mayDecideOwn, static fn (Builder $others) => $others->where('requested_by', '<>', $user->id)));
        }

        if ($user->can(PermissionName::GptUseDispatch->value)) {
            $causes['advice_conflict'] = static fn (Builder $job) => $job->whereExists(static fn (QueryBuilder $recommendations) => $recommendations
                ->selectRaw('1')->from('gpt_recommendations')
                ->whereColumn('gpt_recommendations.subject_id', 'dispatch_jobs.id')
                ->where('gpt_recommendations.subject_type', (new DispatchJob)->getMorphClass())
                ->where('gpt_recommendations.purpose', 'dispatch_assignment')
                ->where('gpt_recommendations.status', 'pending_review')
                ->where(static fn (QueryBuilder $expiry) => $expiry
                    ->whereNull('gpt_recommendations.expires_at')
                    ->orWhere('gpt_recommendations.expires_at', '>', now()))
                ->whereJsonLength('gpt_recommendations.conflicts', '>', 0));
        }

        return $causes;
    }

    /**
     * Still being prepared with nobody (or nothing) assigned, or with fewer of
     * a type than the typed plan asks for. Coverage shifts follow their own plan.
     *
     * @param  Builder<DispatchJob>  $job
     * @param  list<string>  $types
     */
    private function short(Builder $job, string $relation, string $group, array $types): void
    {
        $table = $relation === 'personnelAssignments' ? 'dispatch_personnel_assignments' : 'dispatch_asset_assignments';

        $job->whereIn('status', self::PREPARATION)
            ->where(static function (Builder $missing) use ($relation, $table, $group, $types): void {
                $missing->whereDoesntHave($relation, static fn (Builder $assignments) => $assignments->whereNull('active_until'))
                    ->orWhere(static fn (Builder $planned) => $planned
                        ->whereDoesntHave('projectShift')
                        ->where(static function (Builder $anyType) use ($table, $group, $types): void {
                            foreach ($types as $type) {
                                $assigned = DB::table($table, 'assigned')
                                    ->selectRaw('COUNT(*)')
                                    ->whereColumn('assigned.dispatch_job_id', 'dispatch_jobs.id')
                                    ->whereNull('assigned.active_until')
                                    ->where('assigned.assignment_type', $type);
                                $anyType->orWhere(new JsonInteger("dispatch_jobs.resource_requirements->{$group}->{$type}"), '>', $assigned);
                            }
                        }));
            });
    }

    /** The same person or unit is open on another unfinished job at the same time. */
    private function overlapQuery(string $table, string $resourceColumn): QueryBuilder
    {
        return DB::table("{$table} as current_assignment")
            ->join("{$table} as other_assignment", static function ($join) use ($resourceColumn): void {
                $join->on("other_assignment.{$resourceColumn}", '=', "current_assignment.{$resourceColumn}")
                    ->whereColumn('other_assignment.dispatch_job_id', '<>', 'current_assignment.dispatch_job_id');
            })
            ->join('dispatch_jobs as other_job', 'other_job.id', '=', 'other_assignment.dispatch_job_id')
            ->whereColumn('current_assignment.dispatch_job_id', 'dispatch_jobs.id')
            ->whereNull('current_assignment.active_until')->whereNull('other_assignment.active_until')
            ->whereNull('other_job.deleted_at')->whereNotIn('other_job.status', ['completed', 'cancelled'])
            ->whereNotNull('dispatch_jobs.scheduled_start')->whereNotNull('dispatch_jobs.scheduled_end')
            ->whereNotNull('other_job.scheduled_start')->whereNotNull('other_job.scheduled_end')
            ->whereColumn('dispatch_jobs.scheduled_end', '>', 'dispatch_jobs.scheduled_start')
            ->whereColumn('other_job.scheduled_end', '>', 'other_job.scheduled_start')
            ->whereColumn('dispatch_jobs.scheduled_start', '<', 'other_job.scheduled_end')
            ->whereColumn('other_job.scheduled_start', '<', 'dispatch_jobs.scheduled_end')
            ->selectRaw('1');
    }

    private function personnelOverlapQuery(User $user): QueryBuilder
    {
        return $this->overlapQuery('dispatch_personnel_assignments', 'user_id')
            ->when(
                ! $user->can(PermissionName::AssignmentsViewAll->value),
                static fn (QueryBuilder $own) => $own->where('current_assignment.user_id', $user->id),
            );
    }
}
