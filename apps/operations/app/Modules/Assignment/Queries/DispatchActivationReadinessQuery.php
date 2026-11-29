<?php

namespace App\Modules\Assignment\Queries;

use App\Modules\Assignment\Services\DispatchResourceEligibility;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Planning\Services\ProjectShiftReadiness;
use App\Modules\Dispatch\Services\DispatchResourceRequirements;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Models\OperationalAsset;

final class DispatchActivationReadinessQuery
{
    public function __construct(
        private readonly DispatchResourceEligibility $eligibility,
        private readonly AssetCandidateQuery $assets,
        private readonly DispatchResourceRequirements $resourceRequirements,
    ) {}

    /** @return array<string, mixed> */
    public function make(DispatchJob $job): array
    {
        $blockers = app(ProjectShiftReadiness::class)->blockers($job);
        $personnelAssignments = $job->personnelAssignments->whereNull('active_until');
        $assetAssignments = $job->assetAssignments->whereNull('active_until');
        $blockers = [...$blockers, ...$this->resourceRequirements->blockers($job, $personnelAssignments, $assetAssignments)];

        if (! in_array($job->status, [DispatchStatus::Draft, DispatchStatus::PendingApproval, DispatchStatus::Scheduled], true)) {
            $blockers[] = 'This dispatch is no longer in an activatable state.';
        }
        if ($personnelAssignments->isEmpty()) {
            $blockers[] = 'Assign at least one active field worker.';
        }

        foreach ($personnelAssignments as $assignment) {
            $personnel = $assignment->user;
            if (! $personnel instanceof User) {
                $blockers[] = 'One or more assigned field workers no longer exist.';

                continue;
            }

            $assessment = $this->eligibility->personnel($personnel, $assignment->assignment_type, $job, true);
            if (! $assessment['eligible']) {
                $blockers[] = "{$personnel->name} is no longer eligible: ".implode(' ', $assessment['reasons']);
            }
        }

        if ($assetAssignments->isEmpty()) {
            $blockers[] = 'Assign at least one active asset.';
        } else {
            $assetIds = array_values($assetAssignments->pluck('operational_asset_id')->map(static fn (mixed $id): int => (int) $id)->all());
            $facts = $this->assets->evidence($assetIds, $job, true);
            $assetModels = $assetAssignments->mapWithKeys(fn ($assignment): array => [(int) $assignment->operational_asset_id => $assignment->asset])->filter();
            foreach ($assetAssignments as $assignment) {
                $asset = $assetModels->get((int) $assignment->operational_asset_id);
                if (! $asset instanceof OperationalAsset || $asset->trashed()) {
                    $blockers[] = "Asset #{$assignment->operational_asset_id} is not safe for dispatch.";

                    continue;
                }

                $candidate = $this->assets->assess($asset, $job, $facts);
                if (! $candidate['eligible']) {
                    $blockers[] = "{$asset->code} is not currently safe for dispatch: ".implode(' ', $candidate['reasons']);
                }
            }
        }

        return [
            'ready' => $blockers === [],
            'blockers' => $blockers,
        ];
    }
}
