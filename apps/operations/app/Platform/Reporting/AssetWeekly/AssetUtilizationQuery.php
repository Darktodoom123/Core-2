<?php

declare(strict_types=1);

namespace App\Platform\Reporting\AssetWeekly;

use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Loads the recorded inputs for FR-AST-006 and hands them to AssetUtilizationCalculator.
 * It only reads; it holds no business rule of its own beyond which rows overlap the week.
 */
final class AssetUtilizationQuery
{
    public function __construct(private readonly AssetUtilizationCalculator $calculator) {}

    /**
     * Assignments on the asset whose window overlaps the week. Cancelled or archived
     * jobs need no status filter: cancel and archive already close the assignment.
     *
     * @return Collection<int, DispatchAssetAssignment>
     */
    public function overlappingAssignments(int $assetId, CarbonInterface $fromUtc, CarbonInterface $toUtc): Collection
    {
        return DispatchAssetAssignment::query()
            ->select('dispatch_asset_assignments.*')
            ->join('dispatch_jobs', 'dispatch_jobs.id', '=', 'dispatch_asset_assignments.dispatch_job_id')
            ->where('dispatch_asset_assignments.operational_asset_id', $assetId)
            ->whereRaw('COALESCE(dispatch_asset_assignments.active_from, dispatch_jobs.scheduled_start, dispatch_asset_assignments.created_at) <= ?', [$toUtc])
            ->where(function (Builder $q) use ($fromUtc): void {
                $q->whereRaw('COALESCE(dispatch_asset_assignments.active_until, dispatch_jobs.scheduled_end) >= ?', [$fromUtc])
                    ->orWhere(fn (Builder $open) => $open->whereNull('dispatch_asset_assignments.active_until')->whereNull('dispatch_jobs.scheduled_end'));
            })
            ->with(['job' => fn ($q) => $q->withTrashed()->select(['id', 'scheduled_start', 'scheduled_end'])])
            ->get();
    }

    /**
     * Each assignment as [start, end] where end may be null (open). Assignments with no
     * usable start are dropped.
     *
     * @param  Collection<int, DispatchAssetAssignment>  $assignments
     * @return list<array{0: CarbonInterface, 1: CarbonInterface|null}>
     */
    public static function windows(Collection $assignments): array
    {
        $windows = [];

        foreach ($assignments as $assignment) {
            // The overlap query inner-joins the job and eager-loads it, so the relation is always present.
            $job = $assignment->job;
            $start = self::instant($assignment->active_from)
                ?? self::instant($job->scheduled_start)
                ?? self::instant($assignment->created_at);

            if ($start === null) {
                continue;
            }

            $windows[] = [$start, self::instant($assignment->active_until) ?? self::instant($job->scheduled_end)];
        }

        return $windows;
    }

    /** Accepts only real date values, so a stray string can never reach the calculator. */
    private static function instant(mixed $value): ?CarbonInterface
    {
        return $value instanceof CarbonInterface ? $value : null;
    }

    /** Operating plus driving minutes of every shift on the asset overlapping the window. */
    public function usedMinutes(int $assetId, CarbonInterface $fromUtc, CarbonInterface $toUtc): int
    {
        return (int) OperatorShift::query()
            ->where('operational_asset_id', $assetId)
            ->where('started_at', '<=', $toUtc)
            ->where(fn ($q) => $q->whereNull('ended_at')->orWhere('ended_at', '>=', $fromUtc))
            ->sum(DB::raw('COALESCE(operating_minutes, 0) + COALESCE(driving_minutes, 0)'));
    }

    /**
     * Utilization payload for the asset detail pane, for the Monday-Sunday week beginning $weekStart.
     *
     * @return array<string, mixed>
     */
    public function forWeek(OperationalAsset $asset, CarbonImmutable $weekStart, ?CarbonInterface $now = null): array
    {
        $now ??= CarbonImmutable::now();
        $fromUtc = $weekStart->utc();
        $periodEnd = $weekStart->addWeek()->utc();
        $toUtc = $weekStart->addWeek()->subSecond()->utc();

        $assignments = $this->overlappingAssignments($asset->id, $fromUtc, $toUtc);
        $measuredUntil = $now->lessThan($periodEnd) ? $now : $periodEnd;

        return [
            'asset_id' => $asset->id,
            'week_start' => $weekStart->toDateString(),
            'week_end' => $weekStart->addWeek()->subDay()->toDateString(),
            'timezone' => AssetWeeklyReportBuilder::TIMEZONE,
            'measured_until' => CarbonImmutable::instance($measuredUntil)
                ->setTimezone(AssetWeeklyReportBuilder::TIMEZONE)
                ->toIso8601String(),
            ...$this->calculator->calculate(
                $this->usedMinutes($asset->id, $fromUtc, $toUtc),
                self::windows($assignments),
                $fromUtc,
                $periodEnd,
                $now,
            ),
        ];
    }
}
