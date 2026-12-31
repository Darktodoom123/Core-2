<?php

declare(strict_types=1);

namespace App\Modules\Assignment\Queries;

use App\Modules\Assignment\Services\DispatchResourceEligibility;
use App\Modules\Assignment\Support\CrewNeed;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Models\User;
use App\Platform\Workspace\Queries\DispatchAttentionRules;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

/** Jobs still short of crew that one Operator could be put on (FR-ASG-007). It assigns nobody. */
final class OpenJobsForOperator
{
    private const int SHOWN = 20;

    /** The soonest jobs judged; far above what is ever open at once. */
    private const int JUDGED = 500;

    public function __construct(
        private readonly DispatchResourceEligibility $eligibility,
        private readonly DispatchAttentionRules $attention,
    ) {}

    /** @return array{data: list<array<string, mixed>>, total: int} */
    public function list(User $viewer, User $operator): array
    {
        $operator->load([
            'roles:id,name',
            'personnelProfile:user_id,availability_status',
            'personnelCredentials:id,user_id,kind,credential_type,status,issued_at,expires_at',
            'dispatchAssignments' => static fn ($query) => $query
                ->whereNull('active_until')
                ->with('job:id,reference,status,scheduled_start,scheduled_end'),
            'rentalOperatorAssignments' => static fn ($query) => $query
                ->where(static fn ($rental) => $rental->whereNull('active_until')->orWhere('active_until', '>', now()))
                ->with('reservation:id,reference,status,dispatch_job_id'),
        ]);

        $rows = [];
        foreach ($this->jobs($viewer, $operator) as $job) {
            $need = CrewNeed::of($job);
            if ($need->isShort) {
                $rows[] = $this->row($job, $operator, $need);
            }
        }
        // The jobs arrive soonest first, and sorting keeps that order within each half.
        usort($rows, static fn (array $left, array $right): int => $right['eligible'] <=> $left['eligible']);

        return ['data' => array_slice($rows, 0, self::SHOWN), 'total' => count($rows)];
    }

    /**
     * Only jobs the picker can still add people to: scheduled, not started, and
     * not a coverage shift, whose crew follows its plan.
     *
     * @return Collection<int, DispatchJob>
     */
    private function jobs(User $viewer, User $operator): Collection
    {
        return DispatchJob::query()
            ->visibleTo($viewer)
            ->select(['id', 'reference', 'title', 'client', 'site', 'status', 'source_type', 'source_id', 'scheduled_start', 'scheduled_end', 'resource_requirements'])
            ->whereIn('status', [DispatchStatus::Draft, DispatchStatus::PendingApproval, DispatchStatus::Scheduled])
            ->whereNotNull('scheduled_start')
            ->where('scheduled_end', '>', now())
            ->whereDoesntHave('projectShift')
            ->whereDoesntHave('personnelAssignments', static fn (Builder $own) => $own->whereNull('active_until')->where('user_id', $operator->id))
            ->where(fn (Builder $short) => $short
                ->where(fn (Builder $job) => $this->attention->incomplete($job))
                ->orWhere(fn (Builder $job) => $this->attention->declined($job, $viewer)))
            ->with([
                'personnelAssignments' => static fn ($query) => $query
                    ->whereNull('active_until')
                    ->select(['id', 'dispatch_job_id', 'assignment_type', 'active_until']),
                ...DispatchJob::declinesVisibleTo($viewer),
            ])
            ->orderBy('scheduled_start')
            ->orderBy('id')
            ->limit(self::JUDGED)
            ->get()
            ->toBase();
    }

    /** @return array<string, mixed> */
    private function row(DispatchJob $job, User $operator, CrewNeed $need): array
    {
        $roles = $need->byRole === [] ? ['crane_operator', 'driver'] : array_keys($need->byRole);
        $role = $roles[0];
        $assessment = $this->eligibility->personnel($operator, $role, $job);
        foreach (array_slice($roles, 1) as $other) {
            if ($assessment['eligible']) {
                break;
            }
            $second = $this->eligibility->personnel($operator, $other, $job);
            if ($second['eligible']) {
                [$role, $assessment] = [$other, $second];
            }
        }

        return [
            'id' => (int) $job->id,
            'reference' => $job->reference,
            'title' => $job->title,
            'client' => $job->client,
            'site' => $job->site,
            'starts_at' => $job->scheduled_start?->toIso8601String(),
            'ends_at' => $job->scheduled_end?->toIso8601String(),
            'needs' => $need->words(),
            'eligible' => $assessment['eligible'],
            'reason' => $assessment['reasons'][0] ?? null,
            'assignment_type' => $role,
        ];
    }
}
