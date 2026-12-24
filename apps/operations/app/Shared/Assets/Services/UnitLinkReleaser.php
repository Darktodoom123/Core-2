<?php

namespace App\Shared\Assets\Services;

use App\Shared\Assets\Enums\UnitLinkReleaseReason;
use App\Shared\Assets\Models\UnitLink;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Support\Collection;

/**
 * Closes open unit links. Call inside the caller's transaction so the
 * release commits with the event that caused it (shift end, lockout, handover).
 */
final class UnitLinkReleaser
{
    /** @return Collection<int, UnitLink> */
    public function forUser(int $userId, UnitLinkReleaseReason $reason): Collection
    {
        return $this->release(UnitLink::query()->where('user_id', $userId), $reason);
    }

    /** @return Collection<int, UnitLink> */
    public function forAsset(int $assetId, UnitLinkReleaseReason $reason): Collection
    {
        return $this->release(UnitLink::query()->where('operational_asset_id', $assetId), $reason);
    }

    /**
     * Releases any open links held by either the asset or the operator in a
     * single ascending-ID row-lock query to avoid AB-BA deadlocks on handover.
     *
     * @return Collection<int, UnitLink>
     */
    public function forAssetOrUser(int $assetId, int $userId, UnitLinkReleaseReason $reason): Collection
    {
        return $this->release(
            UnitLink::query()->where(static function (Builder $query) use ($assetId, $userId): void {
                $query->where('operational_asset_id', $assetId)
                    ->orWhere('user_id', $userId);
            }),
            $reason,
        );
    }

    /**
     * Releases open links attached to a dispatch job, plus null-job links held
     * by fallback users or assets, in a single ascending-ID row-lock query.
     *
     * @param  array<int, int|string>  $fallbackUserIds
     * @param  array<int, int|string>  $fallbackAssetIds
     * @return Collection<int, UnitLink>
     */
    public function forDispatchJob(
        int $dispatchJobId,
        UnitLinkReleaseReason $reason,
        array $fallbackUserIds = [],
        array $fallbackAssetIds = [],
    ): Collection {
        $userIds = array_values(array_unique(array_map(static fn (int|string $id): int => (int) $id, $fallbackUserIds)));
        $assetIds = array_values(array_unique(array_map(static fn (int|string $id): int => (int) $id, $fallbackAssetIds)));

        return $this->release(
            UnitLink::query()->where(static function (Builder $query) use ($dispatchJobId, $userIds, $assetIds): void {
                $query->where('dispatch_job_id', $dispatchJobId);

                if ($userIds !== [] || $assetIds !== []) {
                    $query->orWhere(static function (Builder $fallback) use ($userIds, $assetIds): void {
                        $fallback->whereNull('dispatch_job_id')
                            ->where(static function (Builder $holder) use ($userIds, $assetIds): void {
                                if ($userIds !== []) {
                                    $holder->whereIn('user_id', $userIds);
                                }
                                if ($assetIds !== []) {
                                    $userIds !== []
                                        ? $holder->orWhereIn('operational_asset_id', $assetIds)
                                        : $holder->whereIn('operational_asset_id', $assetIds);
                                }
                            });
                    });
                }
            }),
            $reason,
        );
    }

    /**
     * Releases open links for specific users or assets bound to the given
     * dispatch job (or unbound to any job) in a single ascending-ID row-lock query.
     *
     * @param  array<int, int|string>  $userIds
     * @param  array<int, int|string>  $assetIds
     * @return Collection<int, UnitLink>
     */
    public function forDispatchResources(
        int $dispatchJobId,
        array $userIds,
        array $assetIds,
        UnitLinkReleaseReason $reason,
    ): Collection {
        $userIds = array_values(array_unique(array_map(static fn (int|string $id): int => (int) $id, $userIds)));
        $assetIds = array_values(array_unique(array_map(static fn (int|string $id): int => (int) $id, $assetIds)));

        if ($userIds === [] && $assetIds === []) {
            /** @var EloquentCollection<int, UnitLink> $empty */
            $empty = new EloquentCollection;

            return $empty;
        }

        return $this->release(
            UnitLink::query()
                ->where(static function (Builder $query) use ($dispatchJobId): void {
                    $query->where('dispatch_job_id', $dispatchJobId)
                        ->orWhereNull('dispatch_job_id');
                })
                ->where(static function (Builder $holder) use ($userIds, $assetIds): void {
                    if ($userIds !== []) {
                        $holder->whereIn('user_id', $userIds);
                    }
                    if ($assetIds !== []) {
                        $userIds !== []
                            ? $holder->orWhereIn('operational_asset_id', $assetIds)
                            : $holder->whereIn('operational_asset_id', $assetIds);
                    }
                }),
            $reason,
        );
    }

    /**
     * @param  Builder<UnitLink>  $query
     * @return Collection<int, UnitLink>
     */
    private function release(Builder $query, UnitLinkReleaseReason $reason): Collection
    {
        /** @var Collection<int, UnitLink> $links */
        $links = $query->open()->orderBy('id')->lockForUpdate()->get();

        foreach ($links as $link) {
            $link->update(['released_at' => now(), 'release_reason' => $reason]);
        }

        return $links;
    }
}
