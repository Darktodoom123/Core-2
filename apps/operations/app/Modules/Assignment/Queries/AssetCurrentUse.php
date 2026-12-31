<?php

declare(strict_types=1);

namespace App\Modules\Assignment\Queries;

use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Rental\Enums\RentalReservationStatus;
use App\Modules\Rental\Models\RentalReservationItem;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

/** Plain words for a unit whose recorded status keeps it off a dispatch (BR-ASG-003). */
final class AssetCurrentUse
{
    private const array IN_USE = [AssetStatus::Assigned, AssetStatus::Working];

    private const array LIVE_JOB = [
        DispatchStatus::Dispatched, DispatchStatus::Accepted, DispatchStatus::EnRoute, DispatchStatus::Arrived, DispatchStatus::Working,
    ];

    /**
     * @param  iterable<OperationalAsset>  $assets
     * @return array<int, string> by asset id; units that can be dispatched are left out
     */
    public function reasons(iterable $assets, DispatchJob $job): array
    {
        $held = collect($assets)->reject(static fn (OperationalAsset $asset): bool => $asset->status->dispatchable());
        $inUse = array_values($held->filter(static fn (OperationalAsset $asset): bool => in_array($asset->status, self::IN_USE, true))
            ->map(static fn (OperationalAsset $asset): int => (int) $asset->id)->all());
        $dispatches = $this->dispatches($inUse);
        $rentals = $this->rentals($inUse);

        return $held->mapWithKeys(static function (OperationalAsset $asset) use ($job, $dispatches, $rentals): array {
            $id = (int) $asset->id;
            $current = $dispatches->get($id)?->job;

            return [$id => match (true) {
                $asset->status === AssetStatus::UnderInspection => 'Out of service: being inspected.',
                $asset->status === AssetStatus::UnderMaintenance => 'Out of service: under maintenance.',
                $asset->status === AssetStatus::AwaitingParts => 'Out of service: waiting for parts.',
                ! in_array($asset->status, self::IN_USE, true) => 'Out of service.',
                $current instanceof DispatchJob && (int) $current->id === (int) $job->id => 'In use on this dispatch now.',
                $current instanceof DispatchJob => "{$asset->code} is still out on {$current->reference}; it can be assigned when that job is finished.",
                $rentals->has($id) => "Out on rental now: {$rentals->get($id)}.",
                default => 'In use now.',
            }];
        })->all();
    }

    /**
     * @param  list<int>  $assetIds
     * @return Collection<int, DispatchAssetAssignment>
     */
    private function dispatches(array $assetIds): Collection
    {
        if ($assetIds === []) {
            return collect();
        }

        return DispatchAssetAssignment::query()
            ->whereIn('operational_asset_id', $assetIds)
            ->whereNull('active_until')
            ->whereHas('job', static fn (Builder $job) => $job->whereIn('status', self::LIVE_JOB))
            ->with('job:id,reference')
            ->orderByDesc('id')
            ->get(['id', 'operational_asset_id', 'dispatch_job_id'])
            ->toBase()
            ->keyBy('operational_asset_id');
    }

    /**
     * @param  list<int>  $assetIds
     * @return Collection<int, string>
     */
    private function rentals(array $assetIds): Collection
    {
        if ($assetIds === []) {
            return collect();
        }

        return RentalReservationItem::query()
            ->join('rental_reservations', 'rental_reservations.id', '=', 'rental_reservation_items.rental_reservation_id')
            ->whereIn('rental_reservation_items.operational_asset_id', $assetIds)
            ->whereNull('rental_reservations.deleted_at')
            ->where('rental_reservations.status', RentalReservationStatus::CheckedOut->value)
            ->pluck('rental_reservations.reference', 'rental_reservation_items.operational_asset_id');
    }
}
