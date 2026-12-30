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
    private const TIMEZONE = 'Asia/Manila';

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
        $workEnds = CarbonImmutable::instance($workEnds ?? now());

        return array_filter(
            $this->latestDueForAssets($assetIds),
            static fn (CarbonImmutable $dueAt): bool => $dueAt->lt($workEnds),
        );
    }

    /**
     * @param  list<int>  $assetIds
     * @return array<int, CarbonImmutable> the due date of each asset's latest released order that set one (BR-AST-008)
     */
    public function latestDueForAssets(array $assetIds): array
    {
        if ($assetIds === []) {
            return [];
        }

        $orders = MaintenanceWorkOrder::query()
            ->whereIn('operational_asset_id', $assetIds)
            ->whereNotNull('released_at')
            ->whereNotNull('next_due_at')
            ->orderByDesc('released_at')
            ->orderByDesc('id')
            ->get(['id', 'operational_asset_id', 'released_at', 'next_due_at']);

        $due = [];
        foreach ($orders as $order) {
            $dueAt = $order->next_due_at?->toImmutable();
            if ($dueAt !== null) {
                $due[(int) $order->operational_asset_id] ??= $dueAt;
            }
        }

        return $due;
    }

    /** @return 'ok'|'due_soon'|'overdue'|'not_recorded' */
    public static function state(?CarbonInterface $dueAt, ?CarbonInterface $now = null): string
    {
        $now ??= CarbonImmutable::now();

        return match (true) {
            $dueAt === null => 'not_recorded',
            $dueAt->lt($now) => 'overdue',
            $dueAt->lt(self::dueSoonEnds($now)) => 'due_soon',
            default => 'ok',
        };
    }

    /** The first moment that is no longer "due soon": the end of the last Manila day in the warning window. */
    public static function dueSoonEnds(?CarbonInterface $now = null): CarbonImmutable
    {
        return CarbonImmutable::instance($now ?? now())
            ->setTimezone(self::TIMEZONE)
            ->startOfDay()
            ->addDays((int) config('fleet.pm_warning_days', 14) + 1)
            ->utc();
    }

    public function describe(CarbonInterface $dueAt): string
    {
        return CarbonImmutable::instance($dueAt)->timezone(self::TIMEZONE)->format('M j, Y g:i A');
    }
}
