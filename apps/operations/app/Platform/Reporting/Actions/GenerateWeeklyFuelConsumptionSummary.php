<?php

namespace App\Platform\Reporting\Actions;

use App\Modules\Fuel\Enums\FuelBurnRateUnit;
use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Enums\FuelSource;
use App\Modules\Fuel\Models\FuelLog;
use App\Modules\Fuel\Models\FuelRequest;
use App\Platform\Identity\Models\User;
use Carbon\CarbonInterface;

class GenerateWeeklyFuelConsumptionSummary
{
    /** @return array<string, mixed> */
    public function execute(User $user, ?CarbonInterface $date = null, ?FuelSource $fuelSource = null): array
    {
        $targetDate = $date ?? now();
        $startOfWeek = $targetDate->copy()->startOfWeek();
        $endOfWeek = $targetDate->copy()->endOfWeek();

        $visibleRequestIds = FuelRequest::query()
            ->visibleTo($user)
            ->when($fuelSource !== null, static fn ($q) => $q->where('fuel_source', $fuelSource->value))
            ->select('id');

        $logsQuery = FuelLog::query()
            ->with(['request.asset', 'request.job', 'recorder'])
            ->whereIn('fuel_request_id', $visibleRequestIds)
            ->whereBetween('recorded_at', [$startOfWeek, $endOfWeek]);

        $logs = $logsQuery->get();

        $totalLitresRequested = (float) FuelRequest::query()
            ->visibleTo($user)
            ->when($fuelSource !== null, static fn ($q) => $q->where('fuel_source', $fuelSource->value))
            ->whereIn('id', $logs->pluck('fuel_request_id'))
            ->sum('quantity_litres');

        $totalLitresConsumed = 0.0;
        $pricedLitres = 0.0;
        $totalSpend = 0.0;
        $anomaliesCount = 0;
        $proxyLoggedCount = 0;
        $anomaliesList = [];
        $assetStats = [];
        $jobStats = [];
        $fuelTypeStats = [];
        $sourceStats = [];
        $stationStats = [];

        foreach ($logs as $log) {
            $qty = (float) $log->quantity_litres;
            $cost = $log->total_cost !== null ? (float) $log->total_cost : 0.0;
            $isPriced = $log->total_cost !== null && $cost > 0.0;
            $totalLitresConsumed += $qty;
            $totalSpend += $cost;
            if ($isPriced) {
                $pricedLitres += $qty;
            }
            if ($log->is_proxy_recorded) {
                $proxyLoggedCount++;
            }

            if ($log->is_anomaly) {
                $anomaliesCount++;
                $anomaliesList[] = [
                    'log_id' => $log->id,
                    'reference' => $log->request->reference,
                    'po_number' => $log->request->po_number,
                    'fuel_source' => $log->request->fuel_source?->value,
                    'asset_code' => $log->request->asset?->code,
                    'quantity_litres' => $qty,
                    'variance_litres' => $log->variance_litres !== null ? (float) $log->variance_litres : null,
                    'variance_percentage' => $log->variance_percentage !== null ? (float) $log->variance_percentage : null,
                    'effective_burn_rate' => $log->effective_burn_rate !== null ? (float) $log->effective_burn_rate : null,
                    'burn_rate_unit' => $log->burn_rate_unit,
                    'display_burn_rate' => $log->displayBurnRate(),
                    'display_burn_rate_unit' => $log->displayBurnRateUnit(),
                    'anomaly_reason' => $log->anomaly_reason,
                    'recorded_at' => $log->recorded_at?->toIso8601String(),
                ];
            }

            // Asset Breakdown
            $asset = $log->request->asset;
            $assetKey = $asset !== null ? (string) $asset->id : 'unassigned';
            if (! isset($assetStats[$assetKey])) {
                $assetStats[$assetKey] = [
                    'asset_id' => $asset?->id,
                    'asset_code' => $asset !== null ? $asset->code : 'N/A',
                    'asset_name' => $asset !== null ? $asset->name : 'Unassigned Equipment',
                    'total_litres' => 0.0,
                    'total_cost' => 0.0,
                    'burn_rates' => [],
                    'log_burn_rate_unit' => null,
                    'burn_rate_unit' => $asset?->burn_rate_unit,
                    'baseline_burn_rate' => $asset?->baseline_burn_rate !== null ? (float) $asset->baseline_burn_rate : null,
                    'anomaly_count' => 0,
                ];
            }
            $assetStats[$assetKey]['total_litres'] += $qty;
            $assetStats[$assetKey]['total_cost'] += $cost;
            if ($log->effective_burn_rate !== null) {
                $assetStats[$assetKey]['burn_rates'][] = (float) $log->effective_burn_rate;
                $assetStats[$assetKey]['log_burn_rate_unit'] ??= $log->burn_rate_unit;
            }
            if ($log->is_anomaly) {
                $assetStats[$assetKey]['anomaly_count']++;
            }

            // Job Breakdown
            $job = $log->request->job;
            if ($job !== null) {
                $jobKey = (string) $job->id;
                if (! isset($jobStats[$jobKey])) {
                    $jobStats[$jobKey] = [
                        'job_id' => $job->id,
                        'reference' => $job->reference,
                        'client' => $job->client,
                        'title' => $job->title,
                        'total_litres' => 0.0,
                        'total_cost' => 0.0,
                        'logs_count' => 0,
                    ];
                }
                $jobStats[$jobKey]['total_litres'] += $qty;
                $jobStats[$jobKey]['total_cost'] += $cost;
                $jobStats[$jobKey]['logs_count']++;
            }

            // Fuel Type Breakdown
            $fuelType = $log->request->fuel_type;
            if (! isset($fuelTypeStats[$fuelType])) {
                $fuelTypeStats[$fuelType] = [
                    'fuel_type' => $fuelType,
                    'total_litres' => 0.0,
                    'total_cost' => 0.0,
                    'logs_count' => 0,
                ];
            }
            $fuelTypeStats[$fuelType]['total_litres'] += $qty;
            $fuelTypeStats[$fuelType]['total_cost'] += $cost;
            $fuelTypeStats[$fuelType]['logs_count']++;

            // Fuel Source Breakdown
            $sourceEnum = $log->request->fuel_source;
            $sourceKey = $sourceEnum !== null ? $sourceEnum->value : 'unclassified';
            if (! isset($sourceStats[$sourceKey])) {
                $sourceStats[$sourceKey] = [
                    'fuel_source' => $sourceKey,
                    'label' => $sourceEnum !== null ? $sourceEnum->label() : 'Unclassified (legacy)',
                    'short_label' => $sourceEnum !== null ? $sourceEnum->shortLabel() : 'Unclassified',
                    'total_litres' => 0.0,
                    'priced_litres' => 0.0,
                    'unpriced_litres' => 0.0,
                    'total_cost' => 0.0,
                    'logs_count' => 0,
                ];
            }
            $sourceStats[$sourceKey]['total_litres'] += $qty;
            $sourceStats[$sourceKey]['total_cost'] += $cost;
            $sourceStats[$sourceKey]['logs_count']++;
            if ($isPriced) {
                $sourceStats[$sourceKey]['priced_litres'] += $qty;
            } else {
                $sourceStats[$sourceKey]['unpriced_litres'] += $qty;
            }

            // Station Breakdown
            $rawStation = trim((string) ($log->fuel_station ?? $log->request->authorized_station_name ?? ''));
            $stationLabel = $rawStation !== '' ? $rawStation : 'Unspecified';
            $stationKey = mb_strtolower($stationLabel);
            if (! isset($stationStats[$stationKey])) {
                $stationStats[$stationKey] = [
                    'station' => $stationLabel,
                    'fuel_source' => $sourceEnum?->value,
                    'total_litres' => 0.0,
                    'priced_litres' => 0.0,
                    'unpriced_litres' => 0.0,
                    'total_cost' => 0.0,
                    'logs_count' => 0,
                ];
            }
            $stationStats[$stationKey]['total_litres'] += $qty;
            $stationStats[$stationKey]['total_cost'] += $cost;
            $stationStats[$stationKey]['logs_count']++;
            if ($isPriced) {
                $stationStats[$stationKey]['priced_litres'] += $qty;
            } else {
                $stationStats[$stationKey]['unpriced_litres'] += $qty;
            }
        }

        $formattedAssetBreakdown = array_values(array_map(static function (array $item): array {
            if ($item['burn_rate_unit'] === null || $item['burn_rate_unit'] === '') {
                if ($item['log_burn_rate_unit'] === FuelBurnRateUnit::LitresPerKm->value) {
                    $item['burn_rate_unit'] = FuelBurnRateUnit::KmPerLitre->value;
                } elseif ($item['log_burn_rate_unit'] !== null) {
                    $item['burn_rate_unit'] = $item['log_burn_rate_unit'];
                }
            }

            $rates = $item['burn_rates'];
            $avgBurnRate = count($rates) > 0 ? array_sum($rates) / count($rates) : null;
            if ($avgBurnRate !== null) {
                if (strcasecmp((string) $item['burn_rate_unit'], FuelBurnRateUnit::KmPerLitre->value) === 0
                    && $item['log_burn_rate_unit'] === FuelBurnRateUnit::LitresPerKm->value) {
                    $avgBurnRate = $avgBurnRate > 0.0 ? round(1.0 / $avgBurnRate, 2) : null;
                } else {
                    $avgBurnRate = round($avgBurnRate, 2);
                }
            }
            unset($item['burn_rates'], $item['log_burn_rate_unit']);
            $item['average_burn_rate'] = $avgBurnRate;
            $item['total_litres'] = round($item['total_litres'], 2);
            $item['total_cost'] = round($item['total_cost'], 2);

            return $item;
        }, $assetStats));

        $petronLitres = (float) ($sourceStats[FuelSource::PetronPartner->value]['total_litres'] ?? 0.0);
        $otherRetailLitres = (float) ($sourceStats[FuelSource::OtherRetail->value]['total_litres'] ?? 0.0);
        $retailTotalLitres = $petronLitres + $otherRetailLitres;
        $petronCompliancePercentage = $retailTotalLitres > 0.0
            ? round(($petronLitres / $retailTotalLitres) * 100.0, 2)
            : null;

        $formattedSourceBreakdown = array_values(array_map(static function (array $item) use ($totalLitresConsumed): array {
            $item['total_litres'] = round($item['total_litres'], 2);
            $item['priced_litres'] = round($item['priced_litres'], 2);
            $item['unpriced_litres'] = round($item['unpriced_litres'], 2);
            $item['total_cost'] = round($item['total_cost'], 2);
            $item['share_percentage'] = $totalLitresConsumed > 0.0
                ? round(($item['total_litres'] / $totalLitresConsumed) * 100.0, 2)
                : 0.0;

            return $item;
        }, $sourceStats));

        usort($stationStats, static fn (array $a, array $b): int => $b['total_litres'] <=> $a['total_litres']);
        $formattedStationBreakdown = array_map(static function (array $item): array {
            $item['total_litres'] = round($item['total_litres'], 2);
            $item['priced_litres'] = round($item['priced_litres'], 2);
            $item['unpriced_litres'] = round($item['unpriced_litres'], 2);
            $item['total_cost'] = round($item['total_cost'], 2);

            return $item;
        }, $stationStats);

        $poHygiene = $this->poHygieneCounts($user, $startOfWeek, $endOfWeek, $fuelSource);

        $netVarianceLitres = round($totalLitresConsumed - $totalLitresRequested, 2);
        $netVariancePercentage = $totalLitresRequested > 0
            ? round(($netVarianceLitres / $totalLitresRequested) * 100.0, 2)
            : 0.0;
        $pricedLitresRounded = round($pricedLitres, 2);
        $unpricedLitres = round(max(0.0, $totalLitresConsumed - $pricedLitres), 2);

        return [
            'week_starting' => $startOfWeek->toDateString(),
            'week_ending' => $endOfWeek->toDateString(),
            'summary' => [
                'total_litres_requested' => round($totalLitresRequested, 2),
                'total_litres_consumed' => round($totalLitresConsumed, 2),
                'priced_litres' => $pricedLitresRounded,
                'unpriced_litres' => $unpricedLitres,
                'net_variance_litres' => $netVarianceLitres,
                'net_variance_percentage' => $netVariancePercentage,
                'total_spend' => round($totalSpend, 2),
                'average_price_per_litre' => $pricedLitres > 0.0 ? round($totalSpend / $pricedLitres, 2) : null,
                'logs_count' => $logs->count(),
                'proxy_logged_count' => $proxyLoggedCount,
                'anomalies_count' => $anomaliesCount,
                'petron_compliance_percentage' => $petronCompliancePercentage,
                'active_po_count' => $poHygiene['active_po_count'],
                'expired_po_count' => $poHygiene['expired_po_count'],
                'superseded_po_count' => $poHygiene['superseded_po_count'],
                'cancelled_po_count' => $poHygiene['cancelled_po_count'],
            ],
            'po_hygiene' => $poHygiene,
            'anomalies' => $anomaliesList,
            'by_asset' => $formattedAssetBreakdown,
            'by_job' => array_values($jobStats),
            'by_fuel_type' => array_values($fuelTypeStats),
            'by_fuel_source' => $formattedSourceBreakdown,
            'by_station' => $formattedStationBreakdown,
        ];
    }

    /**
     * @return array{active_po_count: int, expired_po_count: int, superseded_po_count: int, cancelled_po_count: int}
     */
    private function poHygieneCounts(User $user, CarbonInterface $startOfWeek, CarbonInterface $endOfWeek, ?FuelSource $fuelSource = null): array
    {
        $asOf = $endOfWeek->lt(now()) ? $endOfWeek : now();
        $asOfSql = $asOf->toDateTimeString();
        $weekStartSql = $startOfWeek->toDateTimeString();
        $weekEndSql = $endOfWeek->toDateTimeString();

        $openPoPredicate = '
            fuel_requests.fuel_source = ?
            AND fuel_requests.po_number IS NOT NULL
            AND fuel_requests.status IN (?, ?, ?)
            AND COALESCE(fuel_requests.po_issued_at, fuel_requests.verified_at, fuel_requests.created_at) <= ?
            AND (
                fuel_requests.status != ?
                OR (fuel_requests.cancelled_at IS NOT NULL AND fuel_requests.cancelled_at > ?)
            )
            AND (
                fuel_requests.status != ?
                OR EXISTS (
                    SELECT 1 FROM fuel_logs
                    WHERE fuel_logs.fuel_request_id = fuel_requests.id
                      AND fuel_logs.recorded_at > ?
                )
            )
        ';

        $openPoBindings = [
            FuelSource::PetronPartner->value,
            FuelRequestStatus::Verified->value,
            FuelRequestStatus::Logged->value,
            FuelRequestStatus::Cancelled->value,
            $asOfSql,
            FuelRequestStatus::Cancelled->value,
            $asOfSql,
            FuelRequestStatus::Logged->value,
            $asOfSql,
        ];

        /** @var object{
         *     active_po_count?: int|string|null,
         *     expired_po_count?: int|string|null,
         *     superseded_po_count?: int|string|null,
         *     cancelled_po_count?: int|string|null
         * }|null $row
         */
        $row = FuelRequest::query()
            ->visibleTo($user)
            ->when($fuelSource !== null, static fn ($q) => $q->where('fuel_source', $fuelSource->value))
            ->toBase()
            ->selectRaw("
                COUNT(CASE WHEN {$openPoPredicate}
                    AND (fuel_requests.po_expires_at IS NULL OR fuel_requests.po_expires_at > ?)
                THEN 1 END) AS active_po_count,
                COUNT(CASE WHEN {$openPoPredicate}
                    AND fuel_requests.po_expires_at IS NOT NULL
                    AND fuel_requests.po_expires_at <= ?
                THEN 1 END) AS expired_po_count,
                COUNT(CASE WHEN fuel_requests.status = ?
                    AND fuel_requests.po_number IS NOT NULL
                    AND fuel_requests.cancelled_at BETWEEN ? AND ?
                    AND EXISTS (
                        SELECT 1 FROM fuel_requests AS replacement
                        WHERE replacement.superseded_from_request_id = fuel_requests.id
                    )
                THEN 1 END) AS superseded_po_count,
                COUNT(CASE WHEN fuel_requests.status = ?
                    AND fuel_requests.po_number IS NOT NULL
                    AND fuel_requests.cancelled_at BETWEEN ? AND ?
                    AND NOT EXISTS (
                        SELECT 1 FROM fuel_requests AS replacement
                        WHERE replacement.superseded_from_request_id = fuel_requests.id
                    )
                THEN 1 END) AS cancelled_po_count
            ", [
                ...$openPoBindings,
                $asOfSql,
                ...$openPoBindings,
                $asOfSql,
                FuelRequestStatus::Cancelled->value,
                $weekStartSql,
                $weekEndSql,
                FuelRequestStatus::Cancelled->value,
                $weekStartSql,
                $weekEndSql,
            ])
            ->first();

        return [
            'active_po_count' => (int) ($row->active_po_count ?? 0),
            'expired_po_count' => (int) ($row->expired_po_count ?? 0),
            'superseded_po_count' => (int) ($row->superseded_po_count ?? 0),
            'cancelled_po_count' => (int) ($row->cancelled_po_count ?? 0),
        ];
    }
}
