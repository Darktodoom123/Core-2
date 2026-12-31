<?php

namespace App\Platform\Reporting\Exports;

use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Platform\Reporting\Models\JobReport;
use Generator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

final class DailyAccomplishmentExportDataset extends AbstractReportExportDataset
{
    public function type(): ReportExportType
    {
        return ReportExportType::DailyAccomplishment;
    }

    public function authorize(User $actor): bool
    {
        return $actor->can(PermissionName::ReportsViewAll->value)
            || $actor->can(PermissionName::ReportsViewOwn->value);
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
            'Project Site',
            'Lead Foreman / Operator',
            'Operating Hours',
            'Work & Lift Accomplishment Summary',
            'Date Submitted',
        ];
    }

    public function count(User $actor, array $filters): int
    {
        return $this->query($actor, $filters)->count();
    }

    public function rows(User $actor, array $filters): Generator
    {
        /** @var JobReport $report */
        foreach ($this->query($actor, $filters)->with(['job', 'author'])->orderByDesc('id')->lazyById(200) as $report) {
            $hours = 0;
            if ($report->started_at !== null && $report->ended_at !== null) {
                $hours = round($report->started_at->diffInMinutes($report->ended_at) / 60, 2);
            }

            yield [
                $report->id,
                $report->job->reference,
                $report->job->site ?: 'Not recorded',
                $report->author?->name,
                $hours > 0 ? "{$hours} hrs" : 'Not recorded',
                $report->work_summary,
                self::manila($report->submitted_at ?? $report->created_at),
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
