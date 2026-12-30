<?php

declare(strict_types=1);

namespace App\Platform\Reporting\Reports;

use App\Modules\Dispatch\Enums\DelayReason;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\DispatchJobDelay;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Support\ReportPage;
use App\Platform\Reporting\Support\ReportPeriod;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

/**
 * How the dispatches scheduled to start in a period ended (FR-RPT-003). Every dispatch has
 * exactly one outcome; "delayed" is counted beside it because any dispatch can have a delay.
 */
final class DispatchOutcomeReport
{
    public const OUTCOMES = [
        'on_time' => 'On time',
        'late' => 'Finished late',
        'after_delay' => 'Finished in time after a delay',
        'not_judged' => 'Completed, times not recorded',
        'cancelled' => 'Cancelled',
        'open' => 'Still open',
    ];

    private const COMPLETED = ['on_time', 'late', 'after_delay', 'not_judged'];

    public const FILTERS = ['all', 'completed', 'on_time', 'late', 'after_delay', 'not_judged', 'delayed', 'cancelled', 'open'];

    public const DEFINITION = 'On time means completed by the scheduled end with no delay reported. Finished late means completed after the scheduled end.';

    private const OUTCOME_SQL = "CASE
        WHEN dispatch_jobs.status = 'cancelled' THEN 'cancelled'
        WHEN dispatch_jobs.status <> 'completed' THEN 'open'
        WHEN dispatch_jobs.completed_at IS NULL OR dispatch_jobs.scheduled_end IS NULL THEN 'not_judged'
        WHEN dispatch_jobs.completed_at > dispatch_jobs.scheduled_end THEN 'late'
        WHEN ".self::DELAYED_SQL." THEN 'after_delay'
        ELSE 'on_time' END";

    private const DELAYED_SQL = 'EXISTS (SELECT 1 FROM dispatch_job_delays WHERE dispatch_job_delays.dispatch_job_id = dispatch_jobs.id)';

    public static function canView(User $user): bool
    {
        return $user->can(PermissionName::DispatchViewAll->value);
    }

    /** @return array<string, mixed> */
    public function build(User $user, ReportPeriod $period, string $outcome, int $page): array
    {
        $totals = $this->totals($user, $period);
        $rows = $this->query($user, $period, $outcome)->with('delays')->forPage($page, ReportPage::SIZE)->get();

        return [
            'period' => $period->toArray(),
            'definition' => self::DEFINITION,
            'totals' => $totals,
            'reasons' => $this->reasons($user, $period),
            'outcome' => $outcome,
            'rows' => $rows->map(fn (DispatchJob $job): array => $this->row($job))->values()->all(),
            'meta' => ReportPage::meta($page, $this->matching($totals, $outcome)),
        ];
    }

    /**
     * @return array{scheduled: int, completed: int, on_time: int, late: int, after_delay: int, not_judged: int, delayed: int, cancelled: int, open: int, on_time_percent: float|null}
     */
    public function totals(User $user, ReportPeriod $period): array
    {
        /** @var Collection<int, object{outcome: string, jobs: int|string, delayed: int|string}> $groups */
        $groups = $this->base($user, $period)
            ->toBase()
            ->selectRaw(self::OUTCOME_SQL.' AS outcome, COUNT(*) AS jobs, SUM(CASE WHEN '.self::DELAYED_SQL.' THEN 1 ELSE 0 END) AS delayed')
            ->groupByRaw('1')
            ->get();
        $counts = $groups->pluck('jobs', 'outcome')->map(static fn (int|string $jobs): int => (int) $jobs);
        $completed = (int) $counts->only(self::COMPLETED)->sum();
        $judged = $completed - (int) $counts->get('not_judged', 0);
        $onTime = (int) $counts->get('on_time', 0);

        return [
            'scheduled' => (int) $counts->sum(),
            'completed' => $completed,
            'on_time' => $onTime,
            'late' => (int) $counts->get('late', 0),
            'after_delay' => (int) $counts->get('after_delay', 0),
            'not_judged' => (int) $counts->get('not_judged', 0),
            'delayed' => (int) $groups->sum(static fn (object $group): int => (int) $group->delayed),
            'cancelled' => (int) $counts->get('cancelled', 0),
            'open' => (int) $counts->get('open', 0),
            'on_time_percent' => $judged > 0 ? round($onTime / $judged * 100, 1) : null,
        ];
    }

    /** @param array<string, int|float|null> $totals */
    private function matching(array $totals, string $outcome): int
    {
        return (int) $totals[$outcome === 'all' ? 'scheduled' : $outcome];
    }

    /**
     * The dispatches of one outcome in schedule order, each with its `outcome`.
     *
     * @return Builder<DispatchJob>
     */
    public function query(User $user, ReportPeriod $period, string $outcome): Builder
    {
        $query = $this->base($user, $period)
            ->select('dispatch_jobs.*')
            ->selectRaw(self::OUTCOME_SQL.' AS outcome')
            ->orderBy('scheduled_start')
            ->orderBy('dispatch_jobs.id');

        return match ($outcome) {
            'all' => $query,
            'completed' => $query->where('dispatch_jobs.status', DispatchStatus::Completed->value),
            'delayed' => $query->whereRaw(self::DELAYED_SQL),
            default => $query->whereRaw(self::OUTCOME_SQL.' = ?', [$outcome]),
        };
    }

    /**
     * Reported delays by cause. Minutes are the estimates the crew gave, null when nobody gave one.
     *
     * @return list<array{reason: string, label: string, jobs: int, reports: int, minutes: int|null, reports_without_minutes: int}>
     */
    private function reasons(User $user, ReportPeriod $period): array
    {
        return array_values(DispatchJobDelay::query()
            ->whereIn('dispatch_job_id', $this->base($user, $period)->select('dispatch_jobs.id'))
            ->toBase()
            ->selectRaw('reason, COUNT(DISTINCT dispatch_job_id) AS jobs, COUNT(*) AS reports, SUM(estimated_minutes) AS minutes, COUNT(estimated_minutes) AS timed')
            ->groupBy('reason')
            ->orderByDesc('jobs')
            ->orderBy('reason')
            ->get()
            ->map(static fn (object $row): array => [
                'reason' => (string) $row->reason,
                'label' => DelayReason::tryFrom((string) $row->reason)?->label() ?? 'Other',
                'jobs' => (int) $row->jobs,
                'reports' => (int) $row->reports,
                'minutes' => $row->minutes === null ? null : (int) $row->minutes,
                'reports_without_minutes' => (int) $row->reports - (int) $row->timed,
            ])
            ->all());
    }

    /** @return array<string, mixed> */
    public function row(DispatchJob $job): array
    {
        $outcome = (string) $job->getAttribute('outcome');
        $minutes = $job->delays->pluck('estimated_minutes')->filter(static fn (?int $value): bool => $value !== null);

        return [
            'id' => (int) $job->id,
            'reference' => $job->reference,
            'title' => $job->title,
            'client' => $job->client,
            'site' => $job->site,
            'status' => ['value' => $job->status->value, 'label' => $job->status->label()],
            'outcome' => ['value' => $outcome, 'label' => self::OUTCOMES[$outcome]],
            'is_delayed' => $job->delays->isNotEmpty(),
            'scheduled_start' => $job->scheduled_start?->toIso8601String(),
            'scheduled_end' => $job->scheduled_end?->toIso8601String(),
            'completed_at' => $job->completed_at?->toIso8601String(),
            'cancelled_at' => $outcome === 'cancelled' ? $job->cancelled_at?->toIso8601String() : null,
            'late_minutes' => $outcome === 'late' ? (int) ceil($job->scheduled_end->diffInMinutes($job->completed_at)) : null,
            'delay_reasons' => $job->delays->map(static fn (DispatchJobDelay $delay): string => $delay->reason->label())->unique()->values()->all(),
            'delay_minutes' => $minutes->isEmpty() ? null : (int) $minutes->sum(),
            'cancellation_reason' => $outcome === 'cancelled' ? $job->cancellation_reason : null,
        ];
    }

    /** @return Builder<DispatchJob> */
    private function base(User $user, ReportPeriod $period): Builder
    {
        return DispatchJob::visibleTo($user)
            ->where('dispatch_jobs.scheduled_start', '>=', $period->startUtc())
            ->where('dispatch_jobs.scheduled_start', '<', $period->endUtc());
    }
}
