<?php

namespace App\Platform\Reporting\Exports;

use App\Modules\Fuel\Enums\FuelBurnRateUnit;
use App\Modules\Fuel\Enums\FuelSource;
use App\Modules\Fuel\Models\FuelLog;
use App\Modules\Fuel\Models\FuelRequest;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Shared\Assets\Models\OperationalAsset;
use Generator;

final class WeeklyFuelConsumptionExportDataset extends AbstractReportExportDataset
{
    public function type(): ReportExportType
    {
        return ReportExportType::WeeklyFuelConsumption;
    }

    public function authorize(User $actor): bool
    {
        return $actor->can(PermissionName::FuelReport->value) || $actor->can(PermissionName::FuelViewAll->value);
    }

    public function headers(): array
    {
        return [
            'Log ID',
            'Week Range',
            'Asset Code',
            'Asset Name',
            'Job Reference',
            'Fuel Type',
            'Quantity Requested (L)',
            'Quantity Actual (L)',
            'Variance (L)',
            'Variance (%)',
            'Total Cost (PHP)',
            'Effective Burn Rate',
            'Burn Rate Unit',
            'Baseline Burn Rate',
            'Is Anomaly',
            'Anomaly Diagnostic',
            'Actual Station',
            'Recorded By',
            'Recorded At',
            'Request Ref',
            'PO Number',
            'External PO',
            'Fuel Source',
            'Authorized Station',
            'Receipt No.',
            'Receipt State',
        ];
    }

    public function rows(User $actor, array $filters): Generator
    {
        $fuelSource = is_string($filters['fuel_source'] ?? null)
            ? FuelSource::tryFrom($filters['fuel_source'])
            : null;

        $visibleRequests = FuelRequest::visibleTo($actor)
            ->when($fuelSource !== null, fn ($q) => $q->where('fuel_source', $fuelSource->value))
            ->select('id');

        $query = FuelLog::query()
            ->with(['request.asset', 'request.job', 'recorder'])
            ->whereIn('fuel_request_id', $visibleRequests);

        $query = $this->applyDateFilters($query, $filters, 'recorded_at');

        /** @var FuelLog $log */
        foreach ($query->orderBy('id')->lazyById(500) as $log) {
            $recordedAt = $log->recorded_at;
            $weekRange = $recordedAt
                ? $recordedAt->copy()->startOfWeek()->format('Y-m-d').' to '.$recordedAt->copy()->endOfWeek()->format('Y-m-d')
                : 'N/A';

            $asset = $log->request->asset;
            $job = $log->request->job;
            $fallbackAssetDisplayUnit = $this->displayAssetBurnRateUnit($asset?->burn_rate_unit);

            yield [
                $log->id,
                $weekRange,
                $asset !== null ? $asset->code : 'N/A',
                $asset !== null ? $asset->name : 'N/A',
                $job !== null ? $job->reference : 'N/A',
                $log->request->fuel_type,
                $log->request->quantity_litres,
                $log->quantity_litres,
                $log->variance_litres ?? '0.00',
                $log->variance_percentage !== null ? $log->variance_percentage.'%' : '0.00%',
                $log->total_cost,
                $log->displayBurnRate() ?? 'N/A',
                $log->displayBurnRateUnit() ?? $fallbackAssetDisplayUnit ?? 'N/A',
                $this->displayBaselineBurnRate($asset),
                $log->is_anomaly ? 'YES' : 'NO',
                $log->anomaly_reason ?? 'None',
                $log->fuel_station ?? 'N/A',
                $log->recorder->name,
                $recordedAt?->toIso8601String(),
                $log->request->reference,
                $log->request->po_number ?? '',
                $log->request->external_po_number ?? '',
                $log->request->fuel_source?->shortLabel() ?? 'Unclassified',
                $log->request->authorized_station_name ?? '',
                $log->receipt_number ?? '',
                $log->receiptState()->label(),
            ];
        }
    }

    private function displayAssetBurnRateUnit(?string $unit): ?string
    {
        if ($unit === null || trim($unit) === '') {
            return null;
        }

        if (strcasecmp($unit, FuelBurnRateUnit::LitresPerKm->value) === 0) {
            return FuelBurnRateUnit::KmPerLitre->value;
        }

        if (strcasecmp($unit, FuelBurnRateUnit::KmPerLitre->value) === 0) {
            return FuelBurnRateUnit::KmPerLitre->value;
        }

        if (strcasecmp($unit, FuelBurnRateUnit::LitresPerHour->value) === 0) {
            return FuelBurnRateUnit::LitresPerHour->value;
        }

        return $unit;
    }

    private function displayBaselineBurnRate(?OperationalAsset $asset): string
    {
        if ($asset === null || $asset->baseline_burn_rate === null) {
            return 'N/A';
        }

        $baseline = (float) $asset->baseline_burn_rate;
        if (strcasecmp((string) $asset->burn_rate_unit, FuelBurnRateUnit::LitresPerKm->value) === 0) {
            return $baseline > 0.0 ? number_format(1.0 / $baseline, 2, '.', '') : 'N/A';
        }

        return number_format($baseline, 2, '.', '');
    }
}
