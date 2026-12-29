<?php

declare(strict_types=1);

namespace App\Modules\Assignment\Queries;

use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Assignment\Services\DispatchResourceEligibility;
use App\Modules\Assignment\Support\OperatorDayState;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

/**
 * What people are booked on: right now, and on a Manila day. One query each.
 *
 * @phpstan-import-type JobNow from OperatorDayState
 *
 * @phpstan-type BookedJob array{job_id: int, reference: string, starts_at: string|null, ends_at: string|null, status: array{value: string, label: string}}
 * @phpstan-type Commitment array{job_id: int, reference: string, title: string, site: string|null, starts_at: string|null, ends_at: string|null, status: array{value: string, label: string}, assignment_type: string, assignment_label: string, response: array{value: string, label: string}}
 */
final class OperatorCommitments
{
    /** The crew is out on these jobs, whatever was planned; most advanced first. */
    private const array RUNNING = [DispatchStatus::Working, DispatchStatus::Arrived, DispatchStatus::EnRoute];

    private const string TIMEZONE = 'Asia/Manila';

    private const int MAX_BOOKED_JOBS = 5;

    public function __construct(private readonly DispatchResourceEligibility $eligibility) {}

    /**
     * The job each person is on right now. People who are on none are left out.
     *
     * @param  list<int>  $userIds
     * @return array<int, JobNow>
     */
    public function now(array $userIds): array
    {
        return $this->open($userIds, static fn (Builder $job) => $job->whereIn('status', self::RUNNING))
            ->sortBy(static fn (DispatchPersonnelAssignment $assignment): array => [
                array_search($assignment->job->status, self::RUNNING, true), (int) $assignment->job->id,
            ])
            ->groupBy('user_id')
            ->map(static function (Collection $assignments): array {
                $job = $assignments->firstOrFail()->job;

                return [
                    'id' => (int) $job->id,
                    'reference' => $job->reference,
                    'title' => $job->title,
                    'status' => ['value' => $job->status->value, 'label' => $job->status->label()],
                ];
            })
            ->all();
    }

    /**
     * Every open assignment touching the day, soonest first. A job without a
     * full schedule may fall on any day, and one still running is on today.
     *
     * @param  list<int>  $userIds
     * @param  CarbonImmutable  $day  00:00 Manila
     * @return array<int, array{commitments: list<Commitment>, has_overlap: bool}>
     */
    public function onDay(array $userIds, CarbonImmutable $day): array
    {
        return $this->touching($userIds, $day, $day->addDay())
            ->groupBy('user_id')
            ->map(fn (Collection $assignments): array => [
                'commitments' => array_values($assignments->map($this->commitment(...))->all()),
                'has_overlap' => $this->overlaps(array_values($assignments->map(static fn (DispatchPersonnelAssignment $assignment): DispatchJob => $assignment->job)->unique('id')->all())),
            ])
            ->all();
    }

    /**
     * The other open jobs each person has on the Manila day or days of this
     * job, soonest first. People who have none are left out.
     *
     * @param  list<int>  $userIds
     * @return array<int, array{jobs: list<BookedJob>, total: int}>
     */
    public function besides(DispatchJob $job, array $userIds): array
    {
        if ($job->scheduled_start === null || $job->scheduled_end === null) {
            return [];
        }

        $from = $job->scheduled_start->toImmutable()->timezone(self::TIMEZONE)->startOfDay();
        // A job that ends at midnight does not touch the next day.
        $to = $job->scheduled_end->toImmutable()->timezone(self::TIMEZONE)->subSecond()->startOfDay()->addDay();

        return $this->touching($userIds, $from, $to)
            ->reject(static fn (DispatchPersonnelAssignment $assignment): bool => (int) $assignment->dispatch_job_id === (int) $job->id)
            ->groupBy('user_id')
            ->map(static function (Collection $assignments): array {
                $jobs = $assignments->map(static fn (DispatchPersonnelAssignment $assignment): DispatchJob => $assignment->job)->unique('id');

                return [
                    'jobs' => array_values($jobs->take(self::MAX_BOOKED_JOBS)->map(static fn (DispatchJob $booked): array => [
                        'job_id' => (int) $booked->id,
                        'reference' => $booked->reference,
                        'starts_at' => $booked->scheduled_start?->toIso8601String(),
                        'ends_at' => $booked->scheduled_end?->toIso8601String(),
                        'status' => ['value' => $booked->status->value, 'label' => $booked->status->label()],
                    ])->all()),
                    'total' => $jobs->count(),
                ];
            })
            ->all();
    }

    /**
     * Open assignments between two Manila midnights, soonest first.
     *
     * @param  list<int>  $userIds
     * @return Collection<int, DispatchPersonnelAssignment>
     */
    private function touching(array $userIds, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        $now = CarbonImmutable::now();
        $includesNow = $now->greaterThanOrEqualTo($from) && $now->lessThan($to);

        return $this->open($userIds, static fn (Builder $job) => $job
            ->whereNotIn('status', [DispatchStatus::Completed, DispatchStatus::Cancelled])
            ->where(static fn (Builder $window) => $window
                ->whereNull('scheduled_start')
                ->orWhereNull('scheduled_end')
                ->when($includesNow, static fn (Builder $running) => $running->orWhereIn('status', self::RUNNING))
                ->orWhere(static fn (Builder $dated) => $dated
                    ->where('scheduled_start', '<', $to->utc())
                    ->where('scheduled_end', '>', $from->utc()))))
            ->sortBy(static fn (DispatchPersonnelAssignment $assignment): array => [
                $assignment->job->scheduled_start === null ? PHP_INT_MAX : $assignment->job->scheduled_start->getTimestamp(), (int) $assignment->id,
            ]);
    }

    /**
     * @param  list<int>  $userIds
     * @param  callable(Builder<DispatchJob>): mixed  $jobs
     * @return Collection<int, DispatchPersonnelAssignment>
     */
    private function open(array $userIds, callable $jobs): Collection
    {
        if ($userIds === []) {
            return collect();
        }

        return DispatchPersonnelAssignment::query()
            ->whereIn('user_id', $userIds)
            ->whereNull('active_until')
            ->whereHas('job', static function (Builder $job) use ($jobs): void {
                $jobs($job);
            })
            ->with('job:id,reference,title,site,status,scheduled_start,scheduled_end')
            ->get(['id', 'user_id', 'dispatch_job_id', 'assignment_type', 'response_status'])
            ->toBase();
    }

    /** @return Commitment */
    private function commitment(DispatchPersonnelAssignment $assignment): array
    {
        $job = $assignment->job;

        return [
            'job_id' => (int) $job->id,
            'reference' => $job->reference,
            'title' => $job->title,
            'site' => $job->site,
            'starts_at' => $job->scheduled_start?->toIso8601String(),
            'ends_at' => $job->scheduled_end?->toIso8601String(),
            'status' => ['value' => $job->status->value, 'label' => $job->status->label()],
            'assignment_type' => $assignment->assignment_type,
            'assignment_label' => $this->eligibility->personnelAssignmentLabel($assignment->assignment_type),
            'response' => ['value' => $assignment->response_status->value, 'label' => $assignment->response_status->label()],
        ];
    }

    /** @param  list<DispatchJob>  $jobs  soonest first */
    private function overlaps(array $jobs): bool
    {
        $busyUntil = null;
        foreach ($jobs as $job) {
            if ($job->scheduled_start === null || $job->scheduled_end === null) {
                continue;
            }
            if ($busyUntil !== null && $job->scheduled_start->lessThan($busyUntil)) {
                return true;
            }
            $busyUntil = $job->scheduled_end;
        }

        return false;
    }
}
