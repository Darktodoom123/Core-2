<?php

namespace App\Modules\Dispatch\Services;

use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dvir\Enums\DvirInspectionType;
use App\Modules\Dvir\Models\DvirInspection;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;

final class DispatchPreTripGate
{
    /** @return list<string> */
    public function missingAssetCodes(DispatchJob $job): array
    {
        $assignments = $job->assetAssignments()
            ->whereNull('active_until')
            ->orderBy('id')
            ->get();
        $assetCodes = OperationalAsset::query()
            ->withTrashed()
            ->whereIn('id', $assignments->pluck('operational_asset_id'))
            ->pluck('code', 'id');
        $missing = [];

        foreach ($assignments as $assignment) {
            $inspection = DvirInspection::query()
                ->where('dispatch_job_id', $job->id)
                ->where('operational_asset_id', $assignment->operational_asset_id)
                ->where('inspection_type', DvirInspectionType::PRE_TRIP->value)
                ->whereNotNull('completed_at')
                ->when($job->activated_at !== null, fn ($query) => $query
                    ->where('completed_at', '>=', $job->activated_at)
                    ->where('created_at', '>=', $job->activated_at))
                ->orderByDesc('completed_at')
                ->orderByDesc('id')
                ->first();

            if ($inspection === null || ! $inspection->signature_captured || $inspection->has_defects || $inspection->critical_defects_count > 0) {
                $missing[] = $assetCodes->get($assignment->operational_asset_id) ?? "Asset #{$assignment->operational_asset_id}";
            }
        }

        return $missing;
    }

    /** @return list<string> */
    public function lockedOutAssetCodes(DispatchJob $job): array
    {
        $assignments = $job->assetAssignments()
            ->whereNull('active_until')
            ->orderBy('id')
            ->get();
        if ($assignments->isEmpty()) {
            return [];
        }

        $assetIds = $assignments->pluck('operational_asset_id')
            ->map(static fn (mixed $id): int => (int) $id)
            ->unique()
            ->values()
            ->all();

        $assets = OperationalAsset::query()
            ->withTrashed()
            ->whereIn('id', $assetIds)
            ->with(['maintenanceWorkOrders' => static fn ($query) => $query
                ->where('dispatch_blocking', true)
                ->whereNull('released_at')])
            ->get()
            ->keyBy('id');

        $lockedOut = [];
        foreach ($assignments as $assignment) {
            $assetId = (int) $assignment->operational_asset_id;
            $asset = $assets->get($assetId);
            if (! $asset instanceof OperationalAsset) {
                $lockedOut[] = "Asset #{$assetId}";

                continue;
            }

            $isLockedStatus = in_array($asset->status, [
                AssetStatus::UnderMaintenance,
                AssetStatus::Unavailable,
                AssetStatus::AwaitingParts,
            ], true);
            if ($asset->trashed() || $isLockedStatus || $asset->maintenanceWorkOrders->isNotEmpty()) {
                $lockedOut[] = $asset->code;
            }
        }

        return array_values(array_unique($lockedOut));
    }

    /**
     * Returns true when a dispatch expects an asset (had an asset assignment,
     * requests asset counts, or has mandatory V2 asset slots) but has none open.
     * Synthetic personnel-only dispatches return false.
     */
    public function requiresActiveAsset(DispatchJob $job): bool
    {
        if ($job->assetAssignments()->whereNull('active_until')->exists()) {
            return false;
        }

        if ($job->assetAssignments()->exists()) {
            return true;
        }

        $assetRequirements = $job->resource_requirements['assets'] ?? null;
        if (is_array($assetRequirements) && array_sum($assetRequirements) > 0) {
            return true;
        }

        $attempt = $job->canonicalHandoff?->attempts()->latest('attempt_number')->first()
            ?? $job->currentAttempt
            ?? $job->attempts()->latest('attempt_number')->first();
        $plan = $attempt?->planVersions()->orderByDesc('version')->orderByDesc('id')->first();

        return $plan !== null
            && $plan->requirementSlots()->where('kind', 'asset')->where('is_mandatory', true)->exists();
    }
}
