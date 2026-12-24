<?php

namespace App\Modules\Fleet\Services;

use App\Shared\Assets\Contracts\AssetUsageConflictChecker;
use App\Shared\Assets\Data\AssetUsageConflict;
use App\Shared\Assets\Data\AssetUsageRequest;
use App\Shared\Assets\Enums\AssetUsageType;
use App\Shared\Assets\Models\OperationalAsset;

final class FleetAssetComplianceConflictChecker implements AssetUsageConflictChecker
{
    public function __construct(
        private readonly AssetPermitCompliance $permits,
        private readonly AssetPreventiveMaintenance $preventiveMaintenance,
    ) {}

    public function conflicts(AssetUsageRequest $request): iterable
    {
        if (! in_array($request->usageType, [
            AssetUsageType::DispatchAssign,
            AssetUsageType::DispatchReassign,
            AssetUsageType::DispatchActivate,
        ], true)) {
            return [];
        }

        $asset = OperationalAsset::query()->find($request->assetId);
        if (! $asset instanceof OperationalAsset || $asset->trashed()) {
            return [];
        }

        $conflicts = [];

        $permitIssues = $this->permits->blockingIssues($asset, $request->windowEnd);
        if ($permitIssues !== []) {
            $first = $permitIssues[0];
            $conflicts[] = new AssetUsageConflict(
                'asset.permit_invalid',
                match ($first['state']) {
                    'missing' => "{$first['label']} is missing.",
                    'revoked' => "{$first['label']} was revoked.",
                    default => "{$first['label']} expires {$first['expires_at']}, before this work ends.",
                }.(count($permitIssues) > 1 ? ' Other permits also need attention.' : ''),
                details: [
                    'category' => $first['category'],
                    'state' => $first['state'],
                    'expires_at' => $first['expires_at'],
                    'count' => count($permitIssues),
                ],
            );
        }

        // Planning only warns about due preventive maintenance; activation is the hard stop.
        $maintenanceDueAt = ($request->usageType === AssetUsageType::DispatchActivate || $request->requireActivationClearance)
            ? $this->preventiveMaintenance->dueBefore($asset, $request->windowEnd)
            : null;
        if ($maintenanceDueAt !== null) {
            $conflicts[] = new AssetUsageConflict(
                'asset.preventive_maintenance_due',
                'Preventive maintenance is due '.$this->preventiveMaintenance->describe($maintenanceDueAt).', before this work ends.',
                details: ['due_at' => $maintenanceDueAt->toIso8601String()],
            );
        }

        return $conflicts;
    }
}
