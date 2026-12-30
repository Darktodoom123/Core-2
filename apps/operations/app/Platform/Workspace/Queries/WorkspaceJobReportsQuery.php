<?php

namespace App\Platform\Workspace\Queries;

use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Models\JobReport;
use App\Platform\Reporting\Support\ReportPeriod;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

final class WorkspaceJobReportsQuery
{
    /**
     * @param  array{
     *     search?: string|null,
     *     job_id?: int|null,
     *     meter_flagged?: bool|null,
     *     period?: ReportPeriod|null,
     *     page?: int|null,
     *     per_page?: int|null,
     * }  $filters
     * @return LengthAwarePaginator<int, JobReport>
     */
    public function paginate(User $user, array $filters = []): LengthAwarePaginator
    {
        if (! $user->can(PermissionName::ReportsViewAll->value)
            && ! $user->can(PermissionName::ReportsViewDispatch->value)
            && ! $user->can(PermissionName::ReportsViewOwn->value)) {
            /** @var LengthAwarePaginator<int, JobReport> $emptyPaginator */
            $emptyPaginator = new LengthAwarePaginator([], 0, 25, 1, ['path' => request()->url()]);

            return $emptyPaginator;
        }

        $query = $this->withinPeriod(JobReport::query()->visibleTo($user), $filters['period'] ?? null);

        if (! empty($filters['job_id'])) {
            $query->where('dispatch_job_id', (int) $filters['job_id']);
        }

        if (! empty($filters['meter_flagged'])) {
            $flaggedIds = $this->activeMeterFlaggedReportIds($user);
            if ($flaggedIds === []) {
                $query->whereRaw('1 = 0');
            } else {
                $query->whereIn('id', $flaggedIds);
            }
        }

        $search = QueryText::from($filters['search'] ?? null);
        if ($search !== '') {
            $pattern = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], mb_strtolower($search)).'%';
            $query->where(function (Builder $q) use ($pattern, $search): void {
                $q->whereRaw("LOWER(work_summary) LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereRaw("LOWER(remarks) LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereHas('author', fn ($u) => $u->whereRaw("LOWER(name) LIKE ? ESCAPE '!'", [$pattern]))
                    ->orWhereHas('job', fn ($j) => $j->whereRaw("LOWER(reference) LIKE ? ESCAPE '!'", [$pattern])
                        ->orWhereRaw("LOWER(title) LIKE ? ESCAPE '!'", [$pattern]));

                if (is_numeric($search)) {
                    $q->orWhere('id', (int) $search)
                        ->orWhere('dispatch_job_id', (int) $search);
                }
            });
        }

        $perPage = max(1, min(100, (int) ($filters['per_page'] ?? 25)));
        $pageNumber = max(1, (int) ($filters['page'] ?? 1));

        /** @var LengthAwarePaginator<int, JobReport> $paginator */
        $paginator = $this->withWorkspaceRelations($query)
            ->orderByRaw('COALESCE(submitted_at, created_at) DESC')
            ->orderByDesc('id')
            ->paginate($perPage, ['*'], 'report_page', $pageNumber);

        return $paginator;
    }

    public function findVisibleById(User $user, int $id): ?JobReport
    {
        if ($id <= 0
            || (! $user->can(PermissionName::ReportsViewAll->value)
                && ! $user->can(PermissionName::ReportsViewDispatch->value)
                && ! $user->can(PermissionName::ReportsViewOwn->value))) {
            return null;
        }

        /** @var JobReport|null $report */
        $report = $this->withWorkspaceRelations(
            JobReport::query()->visibleTo($user)->whereKey($id),
        )->first();

        return $report;
    }

    /**
     * Reports of whole Manila days, by the same day as the `job_reports` export.
     *
     * @param  Builder<JobReport>  $query
     * @return Builder<JobReport>
     */
    private function withinPeriod(Builder $query, ?ReportPeriod $period): Builder
    {
        return $period === null ? $query : $query
            ->where(DB::raw(JobReport::WORK_DAY), '>=', $period->startUtc())
            ->where(DB::raw(JobReport::WORK_DAY), '<', $period->endUtc());
    }

    /**
     * @param  Builder<JobReport>  $query
     * @return Builder<JobReport>
     */
    private function withWorkspaceRelations(Builder $query): Builder
    {
        return $query->with([
            'job:id,reference,title',
            'job.assetAssignments.asset:id,code,name,kind,meter_type,meter_value',
            'job.dvirInspections:id,dispatch_job_id,inspection_type,has_defects,critical_defects_count',
            'job.fuelRequests:id,dispatch_job_id,reference,quantity_litres',
            'author:id,name',
            'attachments',
        ]);
    }

    /** @param  array{job_id?: int|null, meter_flagged?: bool|null, period?: ReportPeriod|null}  $filters */
    public function count(User $user, array $filters = []): int
    {
        if (! $user->can(PermissionName::ReportsViewAll->value)
            && ! $user->can(PermissionName::ReportsViewDispatch->value)
            && ! $user->can(PermissionName::ReportsViewOwn->value)) {
            return 0;
        }

        $jobId = $filters['job_id'] ?? null;
        $query = $this->withinPeriod(JobReport::query()->visibleTo($user), $filters['period'] ?? null)
            ->when($jobId !== null && $jobId !== 0, fn (Builder $query) => $query->where('dispatch_job_id', $jobId));

        if (! empty($filters['meter_flagged'])) {
            $flaggedIds = $this->activeMeterFlaggedReportIds($user);
            if ($flaggedIds === []) {
                return 0;
            }
            $query->whereIn('id', $flaggedIds);
        }

        return $query->count();
    }

    /**
     * Report IDs whose current ending_meter_value matches an active
     * job_report.meter_below_current audit flag (clears automatically when a
     * higher valid reading is resubmitted).
     *
     * @return list<int>
     */
    private function activeMeterFlaggedReportIds(User $user): array
    {
        $events = AuditEvent::query()
            ->where('action', 'job_report.meter_below_current')
            ->where('subject_type', (new JobReport)->getMorphClass())
            ->orderByDesc('occurred_at')
            ->orderByDesc('id')
            ->get(['subject_id', 'after']);

        if ($events->isEmpty()) {
            return [];
        }

        $latestReportedByReport = [];
        foreach ($events as $event) {
            $reportId = (int) $event->subject_id;
            if ($reportId <= 0 || isset($latestReportedByReport[$reportId])) {
                continue;
            }
            $after = is_array($event->after) ? $event->after : [];
            if (isset($after['reported_meter_value']) && is_numeric($after['reported_meter_value'])) {
                $latestReportedByReport[$reportId] = (float) $after['reported_meter_value'];
            }
        }

        if ($latestReportedByReport === []) {
            return [];
        }

        $reports = JobReport::query()
            ->visibleTo($user)
            ->whereIn('id', array_keys($latestReportedByReport))
            ->whereNotNull('ending_meter_value')
            ->pluck('ending_meter_value', 'id');

        $flagged = [];
        foreach ($reports as $reportId => $endingMeter) {
            $id = (int) $reportId;
            if (isset($latestReportedByReport[$id]) && abs((float) $endingMeter - $latestReportedByReport[$id]) < 0.001) {
                $flagged[] = $id;
            }
        }

        return $flagged;
    }
}
