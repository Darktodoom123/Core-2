import type { AssetAssignment, DispatchJob } from '../types/index';

export interface DutyTargetInput {
    /** The job and assignment of the unit the operator has linked. */
    linkedJob: DispatchJob | null;
    linkedAsset: AssetAssignment | null;
    liveJobs: DispatchJob[];
    selectedJobId: number | null;
    selectedAssetId: number | null;
}

export interface DutyTarget {
    dispatchJobId: number | null;
    operationalAssetId: number | null;
}

/**
 * The unit and job a duty change is recorded against. The linked unit comes
 * first: it is the machine the operator is on, even when they have other
 * live jobs. Without a link, uses the selected job, the only live job, or—when
 * multiple live jobs exist—a uniquely active in-progress job or uniquely
 * accepted assignment.
 */
export function dutyTarget({
    linkedJob,
    linkedAsset,
    liveJobs,
    selectedJobId,
    selectedAssetId,
}: DutyTargetInput): DutyTarget {
    if (linkedJob && linkedAsset) {
        return {
            dispatchJobId: linkedJob.id,
            operationalAssetId: linkedAsset.operational_asset_id,
        };
    }

    const selected = liveJobs.find(
        (candidate) => candidate.id === selectedJobId,
    );
    let job: DispatchJob | null =
        selected ?? (liveJobs.length === 1 ? liveJobs[0] : null);

    if (!job && liveJobs.length > 1) {
        const inProgress = liveJobs.filter((candidate) =>
            ['en_route', 'arrived', 'working'].includes(
                candidate.status?.value,
            ),
        );

        if (inProgress.length === 1) {
            job = inProgress[0];
        } else {
            const accepted = liveJobs.filter(
                (candidate) =>
                    candidate.my_assignment?.response_status === 'accepted',
            );

            if (accepted.length === 1) {
                job = accepted[0];
            }
        }
    }

    if (!job) {
        return { dispatchJobId: null, operationalAssetId: null };
    }

    const matchesSelectedAsset =
        selectedAssetId !== null &&
        job.asset_assignments?.some(
            (asset) => asset.operational_asset_id === selectedAssetId,
        );

    return {
        dispatchJobId: job.id,
        operationalAssetId: matchesSelectedAsset
            ? selectedAssetId
            : job.asset_assignments?.length === 1
              ? job.asset_assignments[0].operational_asset_id
              : null,
    };
}
