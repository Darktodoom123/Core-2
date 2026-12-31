<?php

namespace App\Platform\Reporting\Exports;

use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Platform\Reporting\Models\JobReport;
use Generator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

final class JobReportsExportDataset extends AbstractReportExportDataset
{
    public function type(): ReportExportType
    {
        return ReportExportType::JobReports;
    }

    public function authorize(User $actor): bool
    {
        return $actor->can(PermissionName::ReportsViewAll->value) || $actor->can(PermissionName::ReportsViewOwn->value);
    }

    public function dateBasisLabel(): string
    {
        return 'Day the work started, or the day the report was sent when no start was recorded';
    }

    public function headers(): array
    {
        return [
            'Report ID',
            'Dispatch Reference',
            'Job Title',
            'Author',
            'Started At',
            'Ended At',
            'Duration (Minutes)',
            'Ending Meter',
            'Meter Unit',
            'Client Sign-Off',
            'Signed At',
            'Attachments',
            'Submitted At',
            'Work Summary',
        ];
    }

    public function count(User $actor, array $filters): int
    {
        return $this->query($actor, $filters)->count();
    }

    public function rows(User $actor, array $filters): Generator
    {
        foreach ($this->query($actor, $filters)->with(['job', 'author'])->withCount('attachments')->orderBy('id')->lazyById(500) as $report) {
            $duration = $report->started_at !== null && $report->ended_at !== null && $report->ended_at->gte($report->started_at)
                ? (int) round($report->started_at->diffInMinutes($report->ended_at))
                : null;

            yield [
                $report->id,
                $report->job->reference,
                $report->job->title,
                $report->author?->name,
                self::manila($report->started_at),
                self::manila($report->ended_at),
                $duration,
                $report->ending_meter_value,
                match ($report->meter_type) {
                    'engine_hours', 'hour_meter' => 'hrs',
                    'odometer_km', 'odometer' => 'km',
                    default => null,
                },
                $report->signer_name,
                self::manila($report->signed_at),
                (int) $report->attachments_count,
                self::manila($report->submitted_at),
                $report->work_summary,
            ];
        }
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return Builder<JobReport>
     */
    private function query(User $actor, array $filters): Builder
    {
        return $this->applyDateFilters(JobReport::visibleTo($actor), $filters, DB::raw(JobReport::WORK_DAY));
    }
}
