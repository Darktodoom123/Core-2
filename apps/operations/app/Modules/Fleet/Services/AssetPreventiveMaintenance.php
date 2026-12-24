<?php

namespace App\Modules\Fleet\Services;

use App\Shared\Assets\Models\MaintenanceWorkOrder;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;

/**
 * Reads an asset's next preventive maintenance date from its most recent
 * work order that set one, and checks it against the end of planned work.
 */
final class AssetPreventiveMaintenance
{
    /**
     * Attach the latest released work order's `next_due_at` as a scalar subquery
     * so workspace view models can check overdue PM with zero extra queries.
     *
     * @param  Builder<OperationalAsset>  $query
     * @return Builder<OperationalAsset>
     */
    public static function addLatestDueAtSelect(Builder $query): Builder
    {
        if ($query->getQuery()->columns === null) {
            $query->select($query->qualifyColumn('*'));
        }

        return $query->addSelect([
            'latest_pm_due_at' => MaintenanceWorkOrder::query()
                ->select('next_due_at')
                ->whereColumn('operational_asset_id', 'operational_assets.id')
                ->whereNotNull('released_at')
                ->whereNotNull('next_due_at')
                ->orderByDesc('released_at')
                ->orderByDesc('id')
                ->limit(1),
        ]);
    }

    /** The due date when preventive maintenance falls before the work ends. */
    public function dueBefore(OperationalAsset $asset, ?CarbonInterface $workEnds = null): ?CarbonImmutable
    {
        return $this->dueBeforeForAssets([(int) $asset->id], $workEnds)[(int) $asset->id] ?? null;
    }

    /**
     * @param  list<int>  $assetIds
     * @return array<int, CarbonImmutable> due dates keyed by asset ID, only for assets due before the work ends
     */
    public function dueBeforeForAssets(array $assetIds, ?CarbonInterface $workEnds = null): array
    {
        if ($assetIds === []) {
            return [];
        }

        $workEnds = CarbonImmutable::instance($workEnds ?? now());
        $orders = MaintenanceWorkOrder::query()
            ->whereIn('operational_asset_id', $assetIds)
            ->whereNotNull('released_at')
            ->whereNotNull('next_due_at')
            ->orderByDesc('released_at')
            ->orderByDesc('id')
            ->get(['id', 'operational_asset_id', 'released_at', 'next_due_at']);

        $seen = [];
        $due = [];
        foreach ($orders as $order) {
            $assetId = (int) $order->operational_asset_id;
            if (isset($seen[$assetId])) {
                continue;
            }
            $seen[$assetId] = true;

            $dueAt = $order->next_due_at?->toImmutable();
            if ($dueAt !== null && $dueAt->lt($workEnds)) {
                $due[$assetId] = $dueAt;
            }
        }

        return $due;
    }

    public function describe(CarbonInterface $dueAt): string
    {
        return CarbonImmutable::instance($dueAt)->timezone('Asia/Manila')->format('M j, Y g:i A');
    }
}
