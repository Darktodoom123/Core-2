<?php

namespace App\Platform\Reporting\Exports;

use App\Modules\Fuel\Enums\FuelSource;
use App\Modules\Fuel\Models\FuelLog;
use App\Modules\Fuel\Models\FuelRequest;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportType;
use Generator;
use Illuminate\Database\Eloquent\Builder;

final class FuelLogsExportDataset extends AbstractReportExportDataset
{
    public function type(): ReportExportType
    {
        return ReportExportType::FuelLogs;
    }

    public function authorize(User $actor): bool
    {
        return $actor->can(PermissionName::FuelViewAll->value);
    }

    public function dateBasisLabel(): string
    {
        return 'Time the fuel was logged (Manila)';
    }

    public function headers(): array
    {
        return [
            'Log ID',
            'Request Ref',
            'PO Number',
            'External PO',
            'Fuel Source',
            'Authorized Station',
            'Actual Station',
            'Asset Code',
            'Job Reference',
            'Recorded By',
            'Quantity (L)',
            'Odometer (KM)',
            'Hour Meter',
            'Total Cost',
            'Receipt No.',
            'Receipt State',
            'Is Anomaly',
            'Logged At',
            'Recorded via Proxy',
            'Proxy Note',
            'Pumped At',
        ];
    }

    public function count(User $actor, array $filters): int
    {
        return $this->query($actor, $filters)->count();
    }

    public function rows(User $actor, array $filters): Generator
    {
        /** @var FuelLog $log */
        foreach ($this->query($actor, $filters)->with(['request.asset', 'request.job', 'recorder'])->orderBy('id')->lazyById(500) as $log) {
            yield [
                $log->id,
                $log->request->reference,
                $log->request->po_number ?? '',
                $log->request->external_po_number ?? '',
                $log->request->fuel_source?->shortLabel() ?? 'Unclassified',
                $log->request->authorized_station_name ?? '',
                $log->fuel_station ?? '',
                $log->request->asset !== null ? $log->request->asset->code : 'N/A',
                $log->request->job !== null ? $log->request->job->reference : 'N/A',
                $log->recorder->name,
                $log->quantity_litres,
                $log->odometer_km,
                $log->hour_meter,
                $log->total_cost,
                $log->receipt_number ?? '',
                $log->receiptState()->label(),
                $log->is_anomaly ? 'YES' : 'NO',
                self::manila($log->recorded_at),
                $log->is_proxy_recorded ? 'Yes' : 'No',
                $log->proxy_reason ?? '',
                self::manila($log->pumpedAt()) ?? '',
            ];
        }
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return Builder<FuelLog>
     */
    private function query(User $actor, array $filters): Builder
    {
        $fuelSource = FuelSource::tryFrom(self::text($filters, 'fuel_source', ''));

        $query = FuelLog::query()->whereIn('fuel_request_id', FuelRequest::visibleTo($actor)
            ->when($fuelSource !== null, fn ($q) => $q->where('fuel_source', $fuelSource->value))
            ->select('id'));

        return $this->applyDateFilters($query, $filters, 'recorded_at');
    }
}
