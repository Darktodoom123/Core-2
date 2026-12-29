<?php

declare(strict_types=1);

namespace App\Platform\Workspace\Queries;

use App\Modules\Dvir\Models\DvirInspection;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\MaintenanceWorkOrder;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;

/**
 * The single SQL form of "this asset cannot be dispatched". It mirrors
 * WorkspaceAssetsViewModel's blockers (BR-AST-005/007/008/021/022) so badges,
 * counts and list filters agree with each asset's readiness answer.
 */
final class NonDispatchableAssetFilter
{
    /**
     * @param  Builder<OperationalAsset>  $query
     * @return Builder<OperationalAsset>
     */
    public static function apply(Builder $query): Builder
    {
        return $query->where(static fn (Builder $blocked) => self::blockers($blocked));
    }

    /**
     * @param  Builder<OperationalAsset>  $query
     * @return Builder<OperationalAsset>
     */
    public static function exclude(Builder $query): Builder
    {
        return $query->whereNot(static fn (Builder $blocked) => self::blockers($blocked));
    }

    /**
     * Blocked for a reason someone must act on. A unit that is only out on a
     * job (assigned, working) cannot be dispatched either, but needs nothing.
     *
     * @param  Builder<OperationalAsset>  $query
     * @return Builder<OperationalAsset>
     */
    public static function needsAttention(Builder $query): Builder
    {
        return $query->where(static fn (Builder $blocked) => self::blockers($blocked, [
            AssetStatus::Assigned->value,
            AssetStatus::Working->value,
        ]));
    }

    /**
     * When each asset's newest defective DVIR was completed, so the view model
     * answers clearance without a query of its own.
     *
     * @param  Builder<OperationalAsset>  $query
     * @return Builder<OperationalAsset>
     */
    public static function addLatestDefectiveDvirSelect(Builder $query): Builder
    {
        if ($query->getQuery()->columns === null) {
            $query->select($query->qualifyColumn('*'));
        }

        return $query->addSelect([
            'latest_defective_dvir_at' => DvirInspection::query()
                ->selectRaw('MAX(completed_at)')
                ->whereColumn('operational_asset_id', 'operational_assets.id')
                ->where(static fn (Builder $defect) => $defect->where('has_defects', true)->orWhere('critical_defects_count', '>', 0)),
        ]);
    }

    /**
     * @param  Builder<OperationalAsset>  $blocked
     * @param  list<string>  $toleratedStatuses
     */
    private static function blockers(Builder $blocked, array $toleratedStatuses = []): void
    {
        $blocked->whereNotIn('operational_assets.status', [
            AssetStatus::Available->value,
            AssetStatus::ReadyForService->value,
            ...$toleratedStatuses,
        ]);

        $blocked->orWhereHas('maintenanceWorkOrders', static function (Builder $orders): void {
            $orders->where('dispatch_blocking', true)->whereNull('released_at');
        });

        $blocked->orWhereNotExists(static fn (QueryBuilder $passing) => self::passingClearance($passing));

        $blocked->orWhere(static fn (Builder $overdue) => self::whereMaintenanceDue($overdue, null, now()));

        $blocked->orWhere(static fn (Builder $permit) => AssetPermitStateFilter::whereAnyExpired($permit));

        if ((bool) config('fleet.block_missing_permits', false)) {
            $blocked->orWhere(static fn (Builder $permit) => AssetPermitStateFilter::whereAnyMissing($permit));
        }
    }

    /**
     * The latest preventive maintenance date (BR-AST-008) falls in [$from, $before).
     *
     * @param  Builder<OperationalAsset>  $query
     */
    public static function whereMaintenanceDue(Builder $query, ?CarbonInterface $from, CarbonInterface $before): void
    {
        $query->whereExists(MaintenanceWorkOrder::query()
            ->selectRaw('1')
            ->from('maintenance_work_orders as pm')
            ->whereColumn('pm.operational_asset_id', 'operational_assets.id')
            ->whereNotNull('pm.released_at')
            ->whereNotNull('pm.next_due_at')
            ->when($from !== null, static fn (Builder $due) => $due->where('pm.next_due_at', '>=', $from))
            ->where('pm.next_due_at', '<', $before)
            ->whereNotExists(static function (QueryBuilder $newer): void {
                $newer->selectRaw('1')
                    ->from('maintenance_work_orders as later_pm')
                    ->whereColumn('later_pm.operational_asset_id', 'pm.operational_asset_id')
                    ->whereNotNull('later_pm.released_at')
                    ->whereNotNull('later_pm.next_due_at')
                    ->where(static function (QueryBuilder $after): void {
                        $after->whereColumn('later_pm.released_at', '>', 'pm.released_at')
                            ->orWhere(static function (QueryBuilder $tie): void {
                                $tie->whereColumn('later_pm.released_at', 'pm.released_at')
                                    ->whereColumn('later_pm.id', '>', 'pm.id');
                            });
                    });
            })
            ->toBase());
    }

    /**
     * The latest completed workshop inspection passed and no defective DVIR
     * came after it (BR-AST-007).
     */
    public static function passingClearance(QueryBuilder $passing): void
    {
        $passing->selectRaw('1')
            ->from('inspections as p')
            ->whereColumn('p.operational_asset_id', 'operational_assets.id')
            ->where('p.result', 'passed')
            ->whereNotNull('p.completed_at')
            ->whereNotExists(static function (QueryBuilder $newer): void {
                $newer->selectRaw('1')
                    ->from('inspections as later_i')
                    ->whereColumn('later_i.operational_asset_id', 'p.operational_asset_id')
                    ->whereNotNull('later_i.completed_at')
                    ->where(static function (QueryBuilder $after): void {
                        $after->whereColumn('later_i.completed_at', '>', 'p.completed_at')
                            ->orWhere(static function (QueryBuilder $tie): void {
                                $tie->whereColumn('later_i.completed_at', 'p.completed_at')
                                    ->whereColumn('later_i.id', '>', 'p.id');
                            });
                    });
            })
            ->whereNotExists(static function (QueryBuilder $defective): void {
                $defective->selectRaw('1')
                    ->from('dvir_inspections as d')
                    ->whereColumn('d.operational_asset_id', 'p.operational_asset_id')
                    ->whereColumn('d.completed_at', '>', 'p.completed_at')
                    ->where(static function (QueryBuilder $defect): void {
                        $defect->where('d.has_defects', true)->orWhere('d.critical_defects_count', '>', 0);
                    });
            });
    }
}
