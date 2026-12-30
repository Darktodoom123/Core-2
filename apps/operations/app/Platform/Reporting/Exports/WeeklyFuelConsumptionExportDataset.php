<?php

namespace App\Platform\Reporting\Exports;

use App\Modules\Fuel\Enums\FuelSource;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Actions\GenerateWeeklyFuelConsumptionSummary;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Platform\Reporting\Support\ReportPeriod;
use Generator;

/** The Fuel report as a file: one row per unit and the totals of the screen. Single fills are in `fuel_logs`. */
final class WeeklyFuelConsumptionExportDataset extends AbstractReportExportDataset
{
    /** Said instead of a zero spend when nothing was priced. */
    private const NO_PRICE = 'Not recorded';

    public function __construct(private readonly GenerateWeeklyFuelConsumptionSummary $summary) {}

    public function type(): ReportExportType
    {
        return ReportExportType::WeeklyFuelConsumption;
    }

    public function authorize(User $actor): bool
    {
        return $actor->can(PermissionName::FuelReport->value) || $actor->can(PermissionName::FuelViewAll->value);
    }

    public function dateBasisLabel(): string
    {
        return 'Time the fuel was logged (Manila)';
    }

    public function headers(): array
    {
        return [
            'Asset Code', 'Asset Name', 'Litres', 'Total Cost (PHP)', 'Flagged Fills', 'Average Burn Rate', 'Expected Burn Rate', 'Burn Rate Unit',
            'Over Expected (%)', 'Highest Over Expected (%)', 'Burn Rate Check', 'Litres Over Expected', 'Cost Over Expected (PHP)',
        ];
    }

    public function count(User $actor, array $filters): int
    {
        return $this->summary->countUnits($actor, ReportPeriod::fromFilters($filters), $this->fuelSource($filters));
    }

    public function rows(User $actor, array $filters): Generator
    {
        $report = $this->summary->forPeriod($actor, ReportPeriod::fromFilters($filters), $this->fuelSource($filters));
        $over = array_column($report['over_expected'], 'highest_over_percent', 'asset_id');
        $notEvaluated = array_column($report['not_evaluated'], 'reason', 'asset_id');

        foreach ($report['by_asset'] as $unit) {
            $id = $unit['asset_id'];

            yield [
                $unit['asset_code'], $unit['asset_name'], $unit['total_litres'], $unit['total_cost'] > 0 ? $unit['total_cost'] : self::NO_PRICE, $unit['anomaly_count'],
                $unit['average_burn_rate'], $unit['baseline_burn_rate'], $unit['burn_rate_unit'], $unit['over_percent'], $over[$id] ?? null,
                match (true) {
                    $id === null => 'No unit recorded',
                    isset($over[$id]) => 'Over expected',
                    ($notEvaluated[$id] ?? null) === 'no_meter_reading' => 'Not checked: no meter reading',
                    isset($notEvaluated[$id]) => 'Not checked: no expected rate',
                    default => 'Within expected',
                },
                // Blank when the unit could not be judged; negative when it used less than expected.
                $unit['over_litres'], $unit['over_litres'] === null ? null : ($unit['over_cost'] ?? self::NO_PRICE),
            ];
        }
    }

    public function summary(User $actor, array $filters): array
    {
        $report = $this->summary->forPeriod($actor, ReportPeriod::fromFilters($filters), $this->fuelSource($filters));
        $totals = $report['summary'];

        return [
            ['Litres requested', $totals['total_litres_requested']],
            ['Litres used', $totals['total_litres_consumed']],
            ['Difference (litres)', $totals['net_variance_litres']],
            ['Total cost (PHP)', $totals['priced_litres'] > 0 || $totals['total_litres_consumed'] <= 0 ? $totals['total_spend'] : self::NO_PRICE],
            ['Average price per litre (PHP)', $totals['average_price_per_litre'] ?? 'Not recorded'],
            ['Litres without a price', $totals['unpriced_litres']],
            ['Fills', $totals['logs_count']],
            ['Flagged fills', $totals['anomalies_count']],
            ['Units over the expected burn rate', count($report['over_expected'])],
            ['Units not checked', count($report['not_evaluated'])],
        ];
    }

    /** @param array<string, mixed> $filters */
    private function fuelSource(array $filters): ?FuelSource
    {
        return FuelSource::tryFrom(self::text($filters, 'fuel_source', ''));
    }
}
