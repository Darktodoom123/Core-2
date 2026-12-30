<?php

declare(strict_types=1);

namespace App\Platform\Reporting\AssetWeekly;

use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Modules\HoursOfService\Support\ShiftMinutes;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Loads the recorded inputs for FR-AST-006 and hands them to AssetUtilizationCalculator.
 * It only reads. Every utilization figure (asset pane, weekly report, utilization report) comes from here.
 *
 * @phpstan-type UtilizationFigures array{utilized_minutes: int, scheduled_minutes: int, utilization_percent: float|null, utilization_capped: bool, actual_percent: float|null}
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
     * Figures for many assets over one period, with the same number of queries for one asset or all of them.
     *
     * @param  list<int>  $assetIds
     * @return array<int, UtilizationFigures> keyed by asset id, in the order given
     */
    public function forAssets(array $assetIds, CarbonInterface $fromUtc, CarbonInterface $periodEnd, CarbonInterface $now): array
    {
        $scheduled = $this->scheduledMinutesByAsset($assetIds, $fromUtc, $periodEnd, $now);
        $used = $this->usedMinutesByAsset($assetIds, $fromUtc, $periodEnd, $now);

        $figures = [];
        foreach ($assetIds as $id) {
            $figures[$id] = $this->calculator->figures($used[$id] ?? 0, $scheduled[$id] ?? 0);
        }

        return $figures;
    }

    /**
     * Operating plus driving minutes of every shift on each asset that overlaps the period. The
     * recorded minutes of a shift count whole, as FR-AST-006 decides; a duty still running counts
     * up to now, inside the period.
     *
     * @param  list<int>  $assetIds
     * @return array<int, int> minutes keyed by asset id
     */
    private function usedMinutesByAsset(array $assetIds, CarbonInterface $fromUtc, CarbonInterface $periodEnd, CarbonInterface $now): array
    {
        $measuredUntil = $now->lessThan($periodEnd) ? $now : $periodEnd;

        return $this->shiftsOverlapping($fromUtc, $periodEnd)
            ->whereIn('operational_asset_id', $assetIds)
            ->get(['id', 'operational_asset_id', 'status', 'operating_minutes', 'driving_minutes'])
            ->toBase()
            ->groupBy('operational_asset_id')
            ->map(static fn (Collection $shifts): int => (int) $shifts->sum(
                static fn (OperatorShift $shift): int => self::usedMinutes($shift, $measuredUntil, $fromUtc),
            ))
            ->all();
    }

    /**
     * Shifts of the period that name no unit, so no unit's figure can count them.
     *
     * @return array{shifts: int, minutes: int}
     */
    public function unnamedShifts(CarbonInterface $fromUtc, CarbonInterface $periodEnd, CarbonInterface $now): array
    {
        $measuredUntil = $now->lessThan($periodEnd) ? $now : $periodEnd;
        $shifts = $this->shiftsOverlapping($fromUtc, $periodEnd)
            ->whereNull('operational_asset_id')
            ->get(['id', 'status', 'operating_minutes', 'driving_minutes']);

        return [
            'shifts' => $shifts->count(),
            'minutes' => (int) $shifts->sum(static fn (OperatorShift $shift): int => self::usedMinutes($shift, $measuredUntil, $fromUtc)),
        ];
    }

    /** @return Builder<OperatorShift> */
    private function shiftsOverlapping(CarbonInterface $fromUtc, CarbonInterface $periodEnd): Builder
    {
        return OperatorShift::query()
            ->with('activeDutyLog')
            ->where('started_at', '<', $periodEnd)
            ->where(fn (Builder $open) => $open->whereNull('ended_at')->orWhere('ended_at', '>=', $fromUtc));
    }

    /** Operating plus driving minutes of one shift, as FR-AST-006 counts them. */
    private static function usedMinutes(OperatorShift $shift, CarbonInterface $measuredUntil, CarbonInterface $fromUtc): int
    {
        $minutes = ShiftMinutes::upTo($shift, $shift->runningDutyLog(), $measuredUntil, $fromUtc);

        return $minutes['operating'] + $minutes['driving'];
    }

    /**
     * Same windows as overlappingAssignments(), for many assets at once.
     *
     * @param  list<int>  $assetIds
     * @return array<int, int> minutes keyed by asset id
     */
    private function scheduledMinutesByAsset(array $assetIds, CarbonInterface $fromUtc, CarbonInterface $periodEnd, CarbonInterface $now): array
    {
        $start = 'COALESCE(dispatch_asset_assignments.active_from, dispatch_jobs.scheduled_start, dispatch_asset_assignments.created_at)';
        $end = 'COALESCE(dispatch_asset_assignments.active_until, dispatch_jobs.scheduled_end)';

        $windows = DB::table('dispatch_asset_assignments')
            ->join('dispatch_jobs', 'dispatch_jobs.id', '=', 'dispatch_asset_assignments.dispatch_job_id')
            ->whereIn('dispatch_asset_assignments.operational_asset_id', $assetIds)
            ->whereRaw("{$start} < ?", [self::stored($periodEnd)])
            ->where(fn (QueryBuilder $open) => $open->whereRaw("{$end} > ?", [self::stored($fromUtc)])->orWhereRaw("{$end} IS NULL"))
            ->selectRaw('dispatch_asset_assignments.operational_asset_id AS asset_id')
            ->selectRaw("{$start} AS window_start, {$end} AS window_end");

        $minutes = [];
        foreach ($windows->get()->groupBy('asset_id') as $assetId => $rows) {
            $minutes[(int) $assetId] = $this->calculator->scheduledMinutes(
                array_values($rows->map(static fn (object $row): array => [
                    CarbonImmutable::parse($row->window_start, 'UTC'),
                    $row->window_end !== null ? CarbonImmutable::parse($row->window_end, 'UTC') : null,
                ])->all()),
                $fromUtc,
                $periodEnd,
                $now,
            );
        }

        return $minutes;
    }

    private static function stored(CarbonInterface $moment): string
    {
        return CarbonImmutable::instance($moment)->utc()->format('Y-m-d H:i:s');
    }

    /**
     * Utilization payload for the asset detail pane, for the Monday-Sunday week beginning $weekStart.
     *
     * @return array<string, mixed>
     */
    public function forWeek(OperationalAsset $asset, CarbonImmutable $weekStart, ?CarbonInterface $now = null): array
    {
        $now ??= CarbonImmutable::now();
        $periodEnd = $weekStart->addWeek()->utc();
        $measuredUntil = $now->lessThan($periodEnd) ? $now : $periodEnd;

        return [
            'asset_id' => $asset->id,
            'week_start' => $weekStart->toDateString(),
            'week_end' => $weekStart->addWeek()->subDay()->toDateString(),
            'timezone' => AssetWeeklyReportBuilder::TIMEZONE,
            'measured_until' => CarbonImmutable::instance($measuredUntil)
                ->setTimezone(AssetWeeklyReportBuilder::TIMEZONE)
                ->toIso8601String(),
            ...$this->forAssets([$asset->id], $weekStart->utc(), $periodEnd, $now)[$asset->id],
        ];
    }
}
