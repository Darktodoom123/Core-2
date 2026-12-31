import { shortPermitLabel } from '@/components/workspace/fleet/fleet-permit-status';
import type {
    AssetViewModel,
    LocationUpdateViewModel,
} from '@/types/workspace';

export type FleetReadinessState = 'ready' | 'blocked' | 'in_use';

export interface FleetReadiness {
    state: FleetReadinessState;
    label: string;
}

const OPEN_STATUSES = ['available', 'ready_for_service'];
const IN_USE_STATUSES = ['assigned', 'working'];

/** Out on a job and nothing else wrong: not a problem to fix. */
export function isOnlyInUse(asset: AssetViewModel): boolean {
    const blockers = asset.dispatchability?.blockers ?? [];

    return (
        IN_USE_STATUSES.includes(asset.status.value) &&
        blockers.every((blocker) => blocker.code === 'status') &&
        !(asset.blocking_work_orders_count > 0) &&
        asset.permit_compliance?.blocks_dispatch !== true
    );
}

/** Why the server says this asset cannot be dispatched; empty when it can. */
function blockedReasons(asset: AssetViewModel): string[] {
    const permitBlocks = asset.permit_compliance?.blocks_dispatch === true;
    const isBlocked =
        !asset.is_dispatchable ||
        asset.dispatchability?.is_dispatchable === false ||
        permitBlocks;

    if (!isBlocked) {
        return [];
    }

    const reasons = (asset.dispatchability?.blockers ?? []).map(
        (blocker) => blocker.reason ?? blocker.label,
    );

    if (reasons.length > 0) {
        return reasons;
    }

    const orders = asset.blocking_work_orders_count;

    if (orders > 0) {
        return [`${orders} blocking work order${orders > 1 ? 's' : ''}`];
    }

    if (permitBlocks) {
        const permits = (asset.permit_compliance?.items ?? [])
            .filter((item) => item.blocks_dispatch)
            .map(
                (item) =>
                    `${shortPermitLabel(item)} ${item.state === 'missing' ? 'not recorded' : item.state}`,
            );

        return permits.length > 0 ? permits : ['required permit is not valid'];
    }

    return OPEN_STATUSES.includes(asset.status.value)
        ? ['reason not recorded']
        : [asset.status.label];
}

/** The one readiness answer shown for an asset in the list and its detail. */
export function getFleetReadiness(asset: AssetViewModel): FleetReadiness {
    if (isOnlyInUse(asset)) {
        // The job's own status, so Fleet and Today use one word for it.
        const job = asset.dispatch_occupancy?.job;

        return {
            state: 'in_use',
            label: job
                ? `In use: ${job.status.label} · ${job.reference}`
                : `In use: ${asset.status.label}`,
        };
    }

    const [first, ...more] = blockedReasons(asset);

    if (first !== undefined) {
        const rest = more.length > 0 ? `, +${more.length} more` : '';

        return {
            state: 'blocked',
            label: `Can't be dispatched: ${first}${rest}`,
        };
    }

    const occupancy = asset.dispatch_occupancy;

    if (!occupancy) {
        return { state: 'ready', label: 'Can be dispatched' };
    }

    return occupancy.state === 'on_job' || occupancy.state === 'dispatched'
        ? {
              state: 'in_use',
              label: `In use: ${occupancy.job.status.label} · ${occupancy.job.reference}`,
          }
        : {
              state: 'ready',
              label: `Can be dispatched · ${occupancy.label} ${occupancy.job.reference}`,
          };
}

/**
 * After a status change to one that is open for work: why the unit still cannot
 * go out, or null when the new status holds.
 */
export function stillBlockedNotice(asset: AssetViewModel): string | null {
    if (!OPEN_STATUSES.includes(asset.status.value)) {
        return null;
    }

    const reasons = blockedReasons(asset);

    return reasons.length > 0
        ? `Status saved. ${asset.code} still can't be dispatched: ${reasons.join(', ')}.`
        : null;
}

/** What the map says of a unit, which carries the answer but not the reasons. */
export function mappedUnitStatus(
    unit: NonNullable<LocationUpdateViewModel['asset']>,
): string {
    const recorded =
        unit.status_label ?? unit.status ?? 'Operational status unavailable';

    if (!OPEN_STATUSES.includes(unit.status ?? '')) {
        return recorded;
    }

    return unit.cannot_be_dispatched
        ? "Can't be dispatched"
        : (unit.commitment_label ?? recorded);
}

/** A recorded status of "Available" or "Ready" must never sit beside a blocker. */
export function contradictsReadiness(
    readiness: FleetReadiness,
    statusValue: string,
): boolean {
    return readiness.state === 'blocked' && OPEN_STATUSES.includes(statusValue);
}
