<?php

declare(strict_types=1);

namespace App\Platform\Reporting\Reports;

use App\Platform\Identity\Models\User;
use App\Platform\Reporting\AssetWeekly\AssetUtilizationCalculator;
use App\Platform\Reporting\AssetWeekly\AssetUtilizationQuery;
use App\Platform\Reporting\AssetWeekly\AssetWeeklyReportBuilder;
use App\Platform\Reporting\Support\ReportPage;
use App\Platform\Reporting\Support\ReportPeriod;
use App\Platform\Workspace\Queries\WorkspaceAssetsQuery;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;

/** Used and scheduled hours of every unit in a period (FR-RPT-005), with the same rule as one unit's week (FR-AST-006). */
final class UtilizationReport
{
    public const SCOPES = ['all', 'fleet', 'equipment', 'cranes'];

    public const SORTS = ['highest', 'lowest'];

    private const CRANE_KINDS = ['crane', 'mobile_crane', 'tower_crane'];

    public function __construct(
        private readonly AssetUtilizationQuery $utilization,
        private readonly AssetUtilizationCalculator $calculator,
    ) {}

    public static function canView(User $user): bool
    {
        return AssetWeeklyReportBuilder::canView($user);
    }

    /** @return array<string, mixed> */
    public function build(User $user, ReportPeriod $period, string $scope, string $sort, int $page): array
    {
        $rows = $this->rows($user, $period, $scope, $sort);

        return [
            'period' => $period->toArray(),
            'measured_until' => $this->measuredUntil($period)->setTimezone(ReportPeriod::TIMEZONE)->toIso8601String(),
            'scope' => $scope,
            'sort' => $sort,
            'unnamed_note' => $this->unnamedNote($period),
            'totals' => $this->totals($rows),
            'rows' => array_slice($rows, ($page - 1) * ReportPage::SIZE, ReportPage::SIZE),
            'meta' => ReportPage::meta($page, count($rows)),
        ];
    }

    /**
     * Every visible unit of the scope. Units nobody scheduled have no percentage and come last under
     * "highest", first under "lowest".
     *
     * @return list<array{asset_id: int, asset_code: string, asset_name: string, kind: string|null, used_minutes: int, scheduled_minutes: int, utilization_percent: float|null, is_capped: bool, actual_percent: float|null, is_idle: bool, idle_reason: string|null}>
     */
    public function rows(User $user, ReportPeriod $period, string $scope, string $sort = 'highest'): array
    {
        $assets = $this->units($user, $scope)
            ->orderBy('code')
            ->orderBy('id')
            ->get(['id', 'code', 'name', 'kind']);
        $ids = array_values($assets->map(static fn (OperationalAsset $asset): int => (int) $asset->id)->all());
        $figures = $this->utilization->forAssets($ids, $period->startUtc(), $period->endUtc(), CarbonImmutable::now());

        $rows = [];
        foreach ($assets as $asset) {
            $figure = $figures[(int) $asset->id];
            $isIdle = $figure['utilized_minutes'] === 0;
            $rows[] = [
                'asset_id' => (int) $asset->id,
                'asset_code' => $asset->code,
                'asset_name' => $asset->name,
                'kind' => $asset->kind,
                'used_minutes' => $figure['utilized_minutes'],
                'scheduled_minutes' => $figure['scheduled_minutes'],
                'utilization_percent' => $figure['utilization_percent'],
                'is_capped' => $figure['utilization_capped'],
                'actual_percent' => $figure['actual_percent'],
                'is_idle' => $isIdle,
                'idle_reason' => $isIdle ? ($figure['scheduled_minutes'] > 0 ? 'not_used' : 'not_scheduled') : null,
            ];
        }

        $direction = $sort === 'lowest' ? 1 : -1;
        usort($rows, static fn (array $a, array $b): int => $direction * (($a['actual_percent'] ?? -1.0) <=> ($b['actual_percent'] ?? -1.0))
            ?: $direction * ($a['used_minutes'] <=> $b['used_minutes'])
            ?: $a['asset_code'] <=> $b['asset_code']);

        return $rows;
    }

    /**
     * @param  list<array{used_minutes: int, scheduled_minutes: int, is_capped: bool, is_idle: bool, ...}>  $rows
     * @return array{units: int, used_minutes: int, scheduled_minutes: int, utilization_percent: float|null, is_capped: bool, actual_percent: float|null, idle_units: int, over_scheduled_units: int, unscheduled_units: int}
     */
    public function totals(array $rows): array
    {
        $figures = $this->calculator->figures(
            array_sum(array_column($rows, 'used_minutes')),
            array_sum(array_column($rows, 'scheduled_minutes')),
        );

        return [
            'units' => count($rows),
            'used_minutes' => $figures['utilized_minutes'],
            'scheduled_minutes' => $figures['scheduled_minutes'],
            'utilization_percent' => $figures['utilization_percent'],
            'is_capped' => $figures['utilization_capped'],
            'actual_percent' => $figures['actual_percent'],
            'idle_units' => count(array_filter(array_column($rows, 'is_idle'))),
            'over_scheduled_units' => count(array_filter(array_column($rows, 'is_capped'))),
            // Used with no scheduled time: no percentage, so never "more than scheduled".
            'unscheduled_units' => count(array_filter($rows, static fn (array $row): bool => $row['used_minutes'] > 0 && $row['scheduled_minutes'] === 0)),
        ];
    }

    /** Said beside every utilization figure, so a unit's zero is never silent about hours that name none. */
    public function unnamedNote(ReportPeriod $period): ?string
    {
        ['shifts' => $shifts, 'minutes' => $minutes] = $this->utilization->unnamedShifts($period->startUtc(), $period->endUtc(), CarbonImmutable::now());

        if ($shifts === 0) {
            return null;
        }

        $hours = number_format($minutes / 60, 1);

        return $shifts === 1
            ? "1 shift ({$hours} h) names no unit and is not counted here"
            : "{$shifts} shifts ({$hours} h) name no unit and are not counted here";
    }

    public function countUnits(User $user, string $scope): int
    {
        return $this->units($user, $scope)->count();
    }

    /** @return Builder<OperationalAsset> */
    private function units(User $user, string $scope): Builder
    {
        return OperationalAsset::query()
            ->visibleTo($user)
            ->when($scope !== 'all', static fn (Builder $query) => $query->whereIn('kind', self::kinds($scope)));
    }

    private function measuredUntil(ReportPeriod $period): CarbonImmutable
    {
        return CarbonImmutable::now()->min($period->endUtc());
    }

    /** @return list<string> */
    private static function kinds(string $scope): array
    {
        return $scope === 'cranes' ? self::CRANE_KINDS : WorkspaceAssetsQuery::SCOPE_KINDS[$scope];
    }
}
