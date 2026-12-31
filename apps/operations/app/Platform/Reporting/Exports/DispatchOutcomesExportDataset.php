<?php

declare(strict_types=1);

namespace App\Platform\Reporting\Exports;

use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Platform\Reporting\Reports\DispatchOutcomeReport;
use App\Platform\Reporting\Support\ReportPeriod;
use Generator;

/** The Dispatch report as a file: same dispatches, outcomes and totals. */
final class DispatchOutcomesExportDataset extends AbstractReportExportDataset
{
    public function __construct(private readonly DispatchOutcomeReport $report) {}

    public function type(): ReportExportType
    {
        return ReportExportType::DispatchOutcomes;
    }

    public function authorize(User $actor): bool
    {
        return DispatchOutcomeReport::canView($actor);
    }

    public function dateBasisLabel(): string
    {
        return 'Scheduled start';
    }

    public function headers(): array
    {
        return [
            'Reference', 'Title', 'Client', 'Site', 'Status', 'Outcome', 'Scheduled Start', 'Scheduled End', 'Completed At',
            'Late (Minutes)', 'Delayed', 'Delay Causes', 'Delay (Minutes)', 'Cancelled At', 'Cancelled Because',
        ];
    }

    public function count(User $actor, array $filters): int
    {
        return $this->report->query($actor, ReportPeriod::fromFilters($filters), $this->outcome($filters))->toBase()->getCountForPagination();
    }

    public function rows(User $actor, array $filters): Generator
    {
        $jobs = $this->report->query($actor, ReportPeriod::fromFilters($filters), $this->outcome($filters))->with('delays');

        foreach ($jobs->lazy(500) as $job) {
            $row = $this->report->row($job);

            yield [
                $row['reference'], $row['title'], $row['client'], $row['site'], $row['status']['label'], $row['outcome']['label'],
                self::manila($job->scheduled_start), self::manila($job->scheduled_end), self::manila($job->completed_at),
                $row['late_minutes'], $row['is_delayed'] ? 'YES' : 'NO', implode('; ', $row['delay_reasons']),
                $row['is_delayed'] ? ($row['delay_minutes'] ?? 'Not recorded') : null,
                $row['cancelled_at'] === null ? null : self::manila($job->cancelled_at), $row['cancellation_reason'],
            ];
        }
    }

    public function summary(User $actor, array $filters): array
    {
        $totals = $this->report->totals($actor, ReportPeriod::fromFilters($filters));

        return [
            ['Scheduled', $totals['scheduled']],
            ['Completed', $totals['completed']],
            ['Completed on time', $totals['on_time']],
            ['Finished late', $totals['late']],
            ['Finished in time after a delay', $totals['after_delay']],
            ['Completed, times not recorded', $totals['not_judged']],
            ['Delayed', $totals['delayed']],
            ['Cancelled', $totals['cancelled']],
            ['Still open', $totals['open']],
            ['On time (%)', $totals['on_time_percent'] ?? 'Not available'],
            ['Meaning', DispatchOutcomeReport::DEFINITION],
        ];
    }

    /** @param array<string, mixed> $filters */
    private function outcome(array $filters): string
    {
        return self::text($filters, 'outcome', 'all');
    }
}
