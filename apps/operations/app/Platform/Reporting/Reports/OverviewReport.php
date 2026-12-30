<?php

declare(strict_types=1);

namespace App\Platform\Reporting\Reports;

use App\Modules\Dvir\Models\DvirInspection;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Actions\GenerateWeeklyFuelConsumptionSummary;
use App\Platform\Reporting\Support\ReportPeriod;
use App\Platform\Workspace\Queries\WorkspaceAssetsQuery;
use App\Shared\Assets\Models\OperationalAsset;

/**
 * One line for each of the five modules over a period (FR-RPT-002). Every figure comes from the
 * report it links to. A module the user may not see has no line.
 *
 * @phpstan-type Figure array{key: string, label: string, value: int|float|null, unit: string}
 * @phpstan-type Attention array{key: string, label: string, count: int, href: string}
 * @phpstan-type Line array{module: string, label: string, headline: string, figures: list<Figure>, attention: list<Attention>, href: string}
 */
final class OverviewReport
{
    public function __construct(
        private readonly DispatchOutcomeReport $dispatch,
        private readonly OperatorSummaryReport $operators,
        private readonly UtilizationReport $utilization,
        private readonly GenerateWeeklyFuelConsumptionSummary $fuel,
    ) {}

    /** Same audience as the daily summary. */
    public static function canView(User $user): bool
    {
        return $user->canAny([
            PermissionName::ReportsViewAll->value,
            PermissionName::ReportsViewDispatch->value,
            PermissionName::ReportsViewOwn->value,
        ]);
    }

    /** @return array{period: array<string, mixed>, unnamed_note: string|null, modules: list<Line>} */
    public function build(User $user, ReportPeriod $period): array
    {
        $lines = [];
        if (DispatchOutcomeReport::canView($user)) {
            $lines[] = $this->dispatchLine($user, $period);
        }
        if (OperatorSummaryReport::canView($user)) {
            $lines[] = $this->assignmentLine($period);
        }
        if (UtilizationReport::canView($user)) {
            $critical = $this->criticalInspections($user, $period);
            $lines[] = $this->unitLine($user, $period, 'fleet', 'Fleet', 'trucks and vehicles', $critical['fleet']);
            $lines[] = $this->unitLine($user, $period, 'equipment', 'Equipment', 'cranes and equipment', $critical['equipment']);
        }
        if ($user->canAny([PermissionName::FuelReport->value, PermissionName::FuelViewAll->value, PermissionName::ReportsViewAll->value])) {
            $lines[] = $this->fuelLine($user, $period);
        }

        return [
            'period' => $period->toArray(),
            // Once for the two lines of units, which cannot count these hours.
            'unnamed_note' => UtilizationReport::canView($user) ? $this->utilization->unnamedNote($period) : null,
            'modules' => $lines,
        ];
    }

    /** @return Line */
    private function dispatchLine(User $user, ReportPeriod $period): array
    {
        $totals = $this->dispatch->totals($user, $period);

        return [
            'module' => 'dispatch',
            'label' => 'Dispatch',
            'headline' => "{$totals['completed']} of {$totals['scheduled']} scheduled dispatches completed",
            'figures' => [
                self::figure('scheduled', 'Scheduled', $totals['scheduled']),
                self::figure('completed', 'Completed', $totals['completed']),
                self::figure('on_time_percent', 'On time', $totals['on_time_percent'], 'percent'),
                self::figure('open', 'Still open', $totals['open']),
            ],
            'attention' => self::attention([
                ['late', 'Finished late', $totals['late'], $period->reportHref('dispatch', ['outcome' => 'late'])],
                ['delayed', 'Delayed', $totals['delayed'], $period->reportHref('dispatch', ['outcome' => 'delayed'])],
                ['cancelled', 'Cancelled', $totals['cancelled'], $period->reportHref('dispatch', ['outcome' => 'cancelled'])],
            ]),
            'href' => $period->reportHref('dispatch'),
        ];
    }

    /** @return Line */
    private function assignmentLine(ReportPeriod $period): array
    {
        $totals = $this->operators->totals($this->operators->rows($period), $period);
        $href = $period->reportHref('operators');
        $listedFirst = static fn (string $first): string => $period->reportHref('operators', ['first' => $first]);

        return [
            'module' => 'assignment',
            'label' => 'Assignment',
            'headline' => "{$totals['operators']} operators, ".self::hours($totals['operating_minutes']).' operating hours',
            'figures' => [
                self::figure('jobs_assigned', 'Jobs with an operator assigned', $totals['jobs_assigned']),
                self::figure('operating_minutes', 'Operating time', $totals['operating_minutes'], 'minutes'),
                self::figure('days_at_warning', 'Days at 9 hours or more', $totals['days_at_warning']),
                self::figure('declines', 'Declined', $totals['declines']),
            ],
            'attention' => self::attention([
                ['days_at_cap', 'Days at the 10-hour limit', $totals['days_at_cap'], $period->reportHref('hours', ['flag' => 'cap_reached'])],
                ['expired_qualifications', 'Operators with an expired qualification', $totals['operators_with_expired'], $listedFirst('expired')],
                ['expiring_qualifications', 'Operators with a qualification expiring in 30 days', $totals['operators_with_expiring'], $listedFirst('expiring')],
                ['operators_without_credential', 'Operators with no certificate or licence recorded', $totals['operators_without_credential'], $listedFirst('none')],
            ]),
            'href' => $href,
        ];
    }

    /** @return Line */
    private function unitLine(User $user, ReportPeriod $period, string $scope, string $label, string $units, int $critical): array
    {
        $totals = $this->utilization->totals($this->utilization->rows($user, $period, $scope));
        $inUse = $totals['units'] - $totals['idle_units'];

        return [
            'module' => $scope,
            'label' => $label,
            'headline' => "{$inUse} of {$totals['units']} {$units} used, ".self::hours($totals['used_minutes']).' hours',
            'figures' => [
                self::figure('units', 'Units', $totals['units']),
                self::figure('used_minutes', 'Used time', $totals['used_minutes'], 'minutes'),
                self::figure('scheduled_minutes', 'Scheduled time', $totals['scheduled_minutes'], 'minutes'),
                self::figure('actual_percent', 'Utilization', $totals['actual_percent'], 'percent'),
            ],
            'attention' => self::attention([
                ['critical_inspections', 'Operator checks with a critical defect', $critical, $period->reportHref('inspections', ['scope' => $scope])],
                ['idle_units', 'Units not used', $totals['idle_units'], $period->reportHref('utilization', ['scope' => $scope, 'sort' => 'lowest'])],
            ]),
            'href' => $period->reportHref('utilization', ['scope' => $scope]),
        ];
    }

    /** @return Line */
    private function fuelLine(User $user, ReportPeriod $period): array
    {
        $totals = $this->fuel->totals($user, $period);
        $href = $period->reportHref('fuel');
        // Without a priced litre the cost is unknown, not zero.
        $spend = $totals['priced_litres'] > 0 ? $totals['total_spend'] : null;
        $unpriced = $spend === null && $totals['logs_count'] > 0 ? ', cost not recorded' : '';

        return [
            'module' => 'fuel',
            'label' => 'Fuel',
            'headline' => number_format($totals['total_litres_consumed'], 2)." litres in {$totals['logs_count']} fills{$unpriced}",
            'figures' => [
                self::figure('total_litres_consumed', 'Litres', $totals['total_litres_consumed'], 'litres'),
                self::figure('total_spend', 'Cost', $spend, 'php'),
                self::figure('average_price_per_litre', 'Average price per litre', $totals['average_price_per_litre'], 'php'),
                self::figure('logs_count', 'Fills', $totals['logs_count']),
            ],
            'attention' => self::attention([
                ['anomalies', 'Flagged fills', $totals['anomalies_count'], $href],
            ]),
            'href' => $href,
        ];
    }

    /** @return array{fleet: int, equipment: int} operator checks with a critical defect in the period */
    private function criticalInspections(User $user, ReportPeriod $period): array
    {
        $byKind = DvirInspection::query()
            ->join('operational_assets', 'operational_assets.id', '=', 'dvir_inspections.operational_asset_id')
            ->whereIn('operational_assets.id', OperationalAsset::query()->visibleTo($user)->select('operational_assets.id'))
            ->where('dvir_inspections.critical_defects_count', '>', 0)
            ->where('dvir_inspections.completed_at', '>=', $period->startUtc())
            ->where('dvir_inspections.completed_at', '<', $period->endUtc())
            ->toBase()
            ->groupBy('operational_assets.kind')
            ->selectRaw('operational_assets.kind, COUNT(*) AS checks')
            ->pluck('checks', 'kind');
        $count = static fn (string $scope): int => (int) $byKind->only(WorkspaceAssetsQuery::SCOPE_KINDS[$scope])->sum();

        return ['fleet' => $count('fleet'), 'equipment' => $count('equipment')];
    }

    /** @return Figure */
    private static function figure(string $key, string $label, int|float|null $value, string $unit = 'count'): array
    {
        return ['key' => $key, 'label' => $label, 'value' => $value, 'unit' => $unit];
    }

    /**
     * Only what needs a look: rows with a count of zero are left out.
     *
     * @param  list<array{0: string, 1: string, 2: int, 3: string}>  $items
     * @return list<Attention>
     */
    private static function attention(array $items): array
    {
        return array_values(array_map(
            static fn (array $item): array => ['key' => $item[0], 'label' => $item[1], 'count' => $item[2], 'href' => $item[3]],
            array_filter($items, static fn (array $item): bool => $item[2] > 0),
        ));
    }

    private static function hours(int $minutes): string
    {
        return number_format($minutes / 60, 1);
    }
}
