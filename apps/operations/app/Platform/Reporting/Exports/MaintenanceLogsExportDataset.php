<?php

namespace App\Platform\Reporting\Exports;

use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Shared\Assets\Models\MaintenanceWorkOrder;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Support\FleetHistoryAssetFilter;
use Generator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

final class MaintenanceLogsExportDataset extends AbstractReportExportDataset
{
    public function type(): ReportExportType
    {
        return ReportExportType::MaintenanceLogs;
    }

    public function authorize(User $actor): bool
    {
        return $actor->can(PermissionName::FleetViewAll->value);
    }

    public function dateBasisLabel(): string
    {
        return 'Scheduled day, or the day the work order was opened when nothing is scheduled';
    }

    public function headers(): array
    {
        return ['Work Order ID', 'Asset Code', 'Asset Name', 'Defect', 'Status', 'Scheduled At', 'Created At'];
    }

    public function count(User $actor, array $filters): int
    {
        return $this->query($actor, $filters)->count();
    }

    public function rows(User $actor, array $filters): Generator
    {
        foreach ($this->query($actor, $filters)->with('asset:id,code,name')->orderBy('id')->lazyById(500) as $order) {
            yield [$order->id, $order->asset->code, $order->asset->name, $order->defect, $order->status, self::manila($order->scheduled_at), self::manila($order->created_at)];
        }
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return Builder<MaintenanceWorkOrder>
     */
    private function query(User $actor, array $filters): Builder
    {
        $query = MaintenanceWorkOrder::query()
            ->whereIn('operational_asset_id', OperationalAsset::visibleTo($actor)->select('id'));

        return $this->applyDateFilters($query, $filters, DB::raw(FleetHistoryAssetFilter::MAINTENANCE_DAY));
    }
}
