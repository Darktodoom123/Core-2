<?php

namespace App\Platform\Reporting\Exports;

use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportType;
use Generator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

final class DispatchesExportDataset extends AbstractReportExportDataset
{
    public function type(): ReportExportType
    {
        return ReportExportType::Dispatches;
    }

    public function authorize(User $actor): bool
    {
        return $actor->can(PermissionName::DispatchViewAll->value);
    }

    public function dateBasisLabel(): string
    {
        return 'Scheduled start, or the day created when nothing is scheduled';
    }

    public function headers(): array
    {
        return ['Job ID', 'Reference Number', 'Title', 'Status', 'Priority', 'Scheduled Start', 'Scheduled End', 'Created At'];
    }

    public function count(User $actor, array $filters): int
    {
        return $this->query($actor, $filters)->count();
    }

    public function rows(User $actor, array $filters): Generator
    {
        foreach ($this->query($actor, $filters)->orderBy('id')->lazyById(500) as $job) {
            yield [$job->id, $job->reference, $job->title, $job->status->value, $job->priority->value, self::manila($job->scheduled_start), self::manila($job->scheduled_end), self::manila($job->created_at)];
        }
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return Builder<DispatchJob>
     */
    private function query(User $actor, array $filters): Builder
    {
        return $this->applyDateFilters(DispatchJob::visibleTo($actor), $filters, DB::raw('COALESCE(scheduled_start, created_at)'));
    }
}
