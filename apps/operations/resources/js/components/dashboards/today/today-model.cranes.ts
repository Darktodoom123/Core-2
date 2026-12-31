import {
    formatClockTime,
    jobInterval,
} from '@/components/dashboards/manager/manager-dashboard-model';
import type { AssetViewModel, DispatchJobViewModel } from '@/types/workspace';

/**
 * v3 M01 hero line: "Next free crane: CRN-102 from 14:00 · DEF-CRN-8005 all day".
 * Dispatchable cranes with no booking today are free all day; booked ones are
 * free from the end of their last booking today. At most two are named.
 */
export const CRANE_KINDS = ['crane', 'mobile_crane', 'tower_crane'];

/**
 * The crane kinds the job's picker would offer: all of them when its plan names
 * no type at all. A crane covers mobile cranes (AssetCandidateQuery), not the
 * other way round.
 */
function craneKindsFor(job?: DispatchJobViewModel): string[] {
    const asked = Object.entries(job?.resource_requirements?.assets ?? {})
        .filter(([, count]) => (count ?? 0) > 0)
        .map(([type]) => type);

    if (asked.length === 0) {
        return CRANE_KINDS;
    }

    const offered = asked.flatMap((type) =>
        type === 'crane' ? ['crane', 'mobile_crane'] : [type],
    );

    return CRANE_KINDS.filter((kind) => offered.includes(kind));
}

export function nextFreeCranes(
    assets: AssetViewModel[],
    todayJobs: DispatchJobViewModel[],
    job?: DispatchJobViewModel,
): string | null {
    const kinds = craneKindsFor(job);
    const cranes = assets.filter(
        (asset) => kinds.includes(asset.kind) && asset.is_dispatchable,
    );

    if (cranes.length === 0) {
        return null;
    }

    const freeFrom = cranes.map((crane) => {
        const ends = todayJobs
            .filter((job) =>
                job.asset_assignments.some(
                    (assignment) =>
                        assignment.operational_asset_id === crane.id,
                ),
            )
            .map((job) => jobInterval(job)?.end.getTime() ?? null)
            .filter((end): end is number => end !== null);

        return {
            code: crane.code,
            from: ends.length > 0 ? Math.max(...ends) : null,
        };
    });

    const named = freeFrom
        .sort(
            (left, right) =>
                (left.from === null ? 1 : 0) - (right.from === null ? 1 : 0) ||
                (left.from ?? 0) - (right.from ?? 0),
        )
        .slice(0, 2)
        .map((crane) =>
            crane.from === null
                ? `${crane.code} all day`
                : `${crane.code} from ${formatClockTime(new Date(crane.from))}`,
        );

    return `Next free crane: ${named.join(' · ')}`;
}
