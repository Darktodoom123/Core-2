<?php

declare(strict_types=1);

namespace App\Platform\Reporting\Fuel;

use App\Modules\Fuel\Actions\CalculateFuelVarianceAndBurnRate;
use App\Modules\Fuel\Models\FuelLog;
use App\Modules\Fuel\Support\BurnRateComparison;
use App\Modules\Fuel\ViewModels\FuelWorkspaceViewModel;
use Illuminate\Database\Eloquent\Collection;

/**
 * Explains one week of fuel logs: which units burned more than expected, which
 * could not be judged and which fills went over the request (FR-FUL-022).
 */
final class WeeklyFuelInsights
{
    public const LOGS_PER_PAGE = 25;

    /**
     * Units with at least one fill 15% or more over the expected burn rate (BR-FUL-032), worst average first.
     *
     * @param  list<array<string, mixed>>  $byAsset  the `by_asset` rows
     * @param  Collection<int, FuelLog>  $logs
     * @return list<array<string, mixed>>
     */
    public function overExpected(array $byAsset, Collection $logs): array
    {
        $ratios = $this->ratiosByAsset($logs);
        $units = [];

        foreach ($byAsset as $row) {
            $assetRatios = $ratios[$row['asset_id'] ?? 0] ?? [];
            $over = array_filter(
                $assetRatios,
                static fn (float $ratio): bool => round($ratio, 6) >= CalculateFuelVarianceAndBurnRate::ANOMALY_BURN_RATE_EXCESS_RATIO,
            );
            if ($over === []) {
                continue;
            }

            arsort($over);
            $units[] = [
                'asset_id' => $row['asset_id'],
                'asset_code' => $row['asset_code'],
                'asset_name' => $row['asset_name'],
                'average_burn_rate' => $row['average_burn_rate'],
                'baseline_burn_rate' => $row['baseline_burn_rate'],
                'burn_rate_unit' => $row['burn_rate_unit'],
                'over_percent' => $row['over_percent'],
                'highest_over_percent' => AssetBurnRate::percent(max($over)),
                'over_litres' => $row['over_litres'],
                'over_cost' => $row['over_cost'],
                'litres' => $row['total_litres'],
                'logs' => $this->overLogs($over, $logs, $row['burn_rate_unit']),
            ];
        }

        usort($units, static fn (array $a, array $b): int => [$b['over_percent'], $b['highest_over_percent'], $a['asset_code']]
            <=> [$a['over_percent'], $a['highest_over_percent'], $b['asset_code']]);

        return $units;
    }

    /**
     * @param  list<array<string, mixed>>  $byAsset  the `by_asset` rows
     * @param  Collection<int, FuelLog>  $logs
     * @return list<array{asset_id: int, asset_code: string, asset_name: string, reason: 'no_baseline'|'no_meter_reading'}>
     */
    public function notEvaluated(array $byAsset, Collection $logs): array
    {
        $measured = [];
        foreach ($logs as $log) {
            if ($log->effective_burn_rate !== null && $log->request->operational_asset_id !== null) {
                $measured[$log->request->operational_asset_id] = true;
            }
        }
        $units = [];

        foreach ($byAsset as $row) {
            if ($row['asset_id'] === null || $row['over_percent'] !== null) {
                continue;
            }
            $hasBaseline = $row['baseline_burn_rate'] !== null && $row['baseline_burn_rate'] > 0.0;
            $units[] = [
                'asset_id' => $row['asset_id'],
                'asset_code' => $row['asset_code'],
                'asset_name' => $row['asset_name'],
                'reason' => $hasBaseline && ! isset($measured[$row['asset_id']]) ? 'no_meter_reading' : 'no_baseline',
            ];
        }

        return $units;
    }

    /**
     * Fills 15% or more over the requested litres (BR-FUL-032), largest first.
     *
     * @param  Collection<int, FuelLog>  $logs
     * @return list<array<string, mixed>>
     */
    public function flaggedQuantity(Collection $logs): array
    {
        return array_values($logs
            ->filter(static fn (FuelLog $log): bool => $log->variance_percentage !== null
                && (float) $log->variance_percentage >= CalculateFuelVarianceAndBurnRate::ANOMALY_VARIANCE_PERCENT_THRESHOLD)
            ->sortByDesc(static fn (FuelLog $log): float => (float) $log->variance_percentage)
            ->map(static fn (FuelLog $log): array => [
                'log_id' => $log->id,
                'fuel_request_id' => $log->fuel_request_id,
                'reference' => $log->request->reference,
                'asset_id' => $log->request->asset?->id,
                'asset_code' => $log->request->asset?->code,
                'recorded_at' => $log->recorded_at?->toIso8601String(),
                'pumped_at' => $log->pumpedAt()?->toIso8601String(),
                'is_proxy_recorded' => (bool) $log->is_proxy_recorded,
                'station' => $log->fuel_station,
                'requested_litres' => (float) $log->request->quantity_litres,
                'quantity_litres' => (float) $log->quantity_litres,
                'variance_litres' => $log->variance_litres !== null ? (float) $log->variance_litres : null,
                'variance_percentage' => (float) $log->variance_percentage,
                'reason' => $log->anomaly_reason,
            ])
            ->all());
    }

    /**
     * One page of the same logs the totals were made from, newest first.
     *
     * @param  Collection<int, FuelLog>  $logs
     * @return array{data: list<array<string, mixed>>, meta: array{current_page: int, last_page: int, per_page: int, total: int}}
     */
    public function logsPage(Collection $logs, int $page): array
    {
        $rows = $logs
            ->sort(static fn (FuelLog $a, FuelLog $b): int => [$b->recorded_at, $b->id] <=> [$a->recorded_at, $a->id])
            ->forPage($page, self::LOGS_PER_PAGE)
            ->loadMissing(['recorder:id,name', 'anomalyReviewer:id,name', 'attachments']);

        return [
            'data' => array_values($rows->map(static fn (FuelLog $log): array => [
                'request' => self::requestRow($log),
                'log' => FuelWorkspaceViewModel::log($log),
            ])->all()),
            'meta' => [
                'current_page' => $page,
                'last_page' => max(1, (int) ceil($logs->count() / self::LOGS_PER_PAGE)),
                'per_page' => self::LOGS_PER_PAGE,
                'total' => $logs->count(),
            ],
        ];
    }

    /** @return array<string, mixed> */
    private static function requestRow(FuelLog $log): array
    {
        $request = $log->request;

        return [
            'id' => $request->id,
            'reference' => $request->reference,
            'po_number' => $request->po_number,
            'quantity_litres' => (string) $request->quantity_litres,
            'fuel_type' => $request->fuel_type,
            'fuel_source' => $request->fuel_source === null ? null : [
                'value' => $request->fuel_source->value,
                'label' => $request->fuel_source->label(),
                'short_label' => $request->fuel_source->shortLabel(),
            ],
            'asset' => $request->asset === null ? null : [
                'id' => $request->asset->id,
                'code' => $request->asset->code,
                'name' => $request->asset->name,
            ],
            'job' => $request->job === null ? null : [
                'id' => $request->job->id,
                'reference' => $request->job->reference,
                'title' => $request->job->title,
            ],
        ];
    }

    /**
     * @param  array<int, float>  $over  excess ratio by log ID, worst first
     * @param  Collection<int, FuelLog>  $logs
     * @return list<array<string, mixed>>
     */
    private function overLogs(array $over, Collection $logs, ?string $displayUnit): array
    {
        $byId = $logs->keyBy('id');
        $rows = [];

        foreach ($over as $logId => $ratio) {
            /** @var FuelLog $log */
            $log = $byId->get($logId);
            $rate = BurnRateComparison::convert((float) $log->effective_burn_rate, $log->burn_rate_unit ?? $displayUnit, $displayUnit);
            $rows[] = [
                'log_id' => $log->id,
                'fuel_request_id' => $log->fuel_request_id,
                'reference' => $log->request->reference,
                'recorded_at' => $log->recorded_at?->toIso8601String(),
                'pumped_at' => $log->pumpedAt()?->toIso8601String(),
                'is_proxy_recorded' => (bool) $log->is_proxy_recorded,
                'station' => $log->fuel_station,
                'quantity_litres' => (float) $log->quantity_litres,
                'burn_rate' => $rate !== null ? round($rate, 2) : null,
                'over_percent' => AssetBurnRate::percent($ratio),
                'over_litres' => AssetBurnRate::overExpected($log, $log->request->asset)['litres'] ?? null,
                'over_cost' => AssetBurnRate::overExpected($log, $log->request->asset)['cost'] ?? null,
                'reason' => $log->anomaly_reason,
            ];
        }

        return $rows;
    }

    /**
     * @param  Collection<int, FuelLog>  $logs
     * @return array<int, array<int, float>> excess ratio by asset ID, then log ID
     */
    private function ratiosByAsset(Collection $logs): array
    {
        $ratios = [];

        foreach ($logs as $log) {
            $asset = $log->request->asset;
            if ($asset === null) {
                continue;
            }
            $ratio = AssetBurnRate::excessRatio($log, $asset);
            if ($ratio !== null) {
                $ratios[$asset->id][$log->id] = $ratio;
            }
        }

        return $ratios;
    }
}
