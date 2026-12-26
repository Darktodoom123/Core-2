<?php

namespace App\Modules\Dispatch\Services;

use App\Modules\Assignment\Models\EquipmentHandover;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Shared\Assets\Enums\UnitLinkReleaseReason;
use App\Shared\Assets\Services\UnitLinkReleaser;

/**
 * Ends the legacy job's open personnel and asset assignments, releases its unit links
 * and cancels pending handovers, for DispatchV2CommandService. Call it inside the
 * command's transaction, because it takes row locks.
 */
final class DispatchV2LegacyResourceRelease
{
    public function __construct(
        private readonly ?UnitLinkReleaser $unitLinks = null,
    ) {}

    public function releaseLegacyResources(DispatchExecutionAttempt $attempt, UnitLinkReleaseReason $reason, \DateTimeInterface $now): void
    {
        if ($attempt->legacy_dispatch_job_id === null) {
            return;
        }

        $legacyJob = DispatchJob::query()->withTrashed()->whereKey($attempt->legacy_dispatch_job_id)->lockForUpdate()->first();
        if (! $legacyJob instanceof DispatchJob) {
            return;
        }

        $openPersonnel = $legacyJob->personnelAssignments()
            ->whereNull('active_until')
            ->orderBy('id')
            ->lockForUpdate()
            ->get();
        $openAssets = $legacyJob->assetAssignments()
            ->whereNull('active_until')
            ->orderBy('id')
            ->lockForUpdate()
            ->get();

        $userIds = $openPersonnel->pluck('user_id')->map(static fn (mixed $id): int => (int) $id)->all();
        $assetIds = $openAssets->pluck('operational_asset_id')->map(static fn (mixed $id): int => (int) $id)->all();

        if ($openPersonnel->isNotEmpty()) {
            $legacyJob->personnelAssignments()
                ->whereIn('id', $openPersonnel->modelKeys())
                ->update(['active_until' => $now]);
        }

        if ($openAssets->isNotEmpty()) {
            $legacyJob->assetAssignments()
                ->whereIn('id', $openAssets->modelKeys())
                ->update(['active_until' => $now]);
        }

        ($this->unitLinks ?? app(UnitLinkReleaser::class))->forDispatchJob($legacyJob->id, $reason, $userIds, $assetIds);
        EquipmentHandover::cancelPendingForJob($legacyJob->id);
    }
}
