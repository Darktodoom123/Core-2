import type { AssetViewModel } from '@/types/workspace';

export type FleetDispatchabilityState =
    | 'ready'
    | 'blocking_work_orders'
    | 'preventive_maintenance_overdue'
    | 'permit_invalid'
    | 'inspection_required'
    | null;

/**
 * Mirrors the backend dispatchability calculation using fields already
 * present in the Fleet asset view model.
 */
export function getFleetDispatchabilityState(
    asset: AssetViewModel,
): FleetDispatchabilityState {
    const serverDispatchable =
        asset.dispatchability?.is_dispatchable !== undefined
            ? asset.dispatchability.is_dispatchable && asset.is_dispatchable
            : asset.is_dispatchable;

    if (serverDispatchable) {
        return 'ready';
    }

    const serverBlockers = asset.dispatchability?.blockers ?? [];

    if (serverBlockers.length > 0) {
        const codes = new Set(serverBlockers.map((blocker) => blocker.code));

        if (codes.has('maintenance')) {
            return 'blocking_work_orders';
        }

        if (codes.has('preventive_maintenance')) {
            return 'preventive_maintenance_overdue';
        }

        if (codes.has('permit')) {
            return 'permit_invalid';
        }

        if (codes.has('status')) {
            return null;
        }

        if (codes.has('inspection')) {
            return 'inspection_required';
        }
    }

    if (asset.blocking_work_orders_count > 0) {
        return 'blocking_work_orders';
    }

    if (asset.permit_compliance?.blocks_dispatch) {
        return 'permit_invalid';
    }

    const statusCanBeDispatched =
        asset.status.value === 'available' ||
        asset.status.value === 'ready_for_service';

    if (!statusCanBeDispatched) {
        return null;
    }

    // BR-AST-007: Activation requires a completed passing workshop inspection.
    // A clean DVIR never establishes or restores workshop clearance, and a later
    // failed/conditional inspection or defective DVIR invalidates clearance.
    const latestCompletedInspection = [...(asset.inspections ?? [])]
        .filter((inspection) => inspection.completed_at !== null)
        .sort(
            (a, b) =>
                Date.parse(b.completed_at ?? '') -
                    Date.parse(a.completed_at ?? '') || b.id - a.id,
        )[0];

    if (
        !latestCompletedInspection ||
        latestCompletedInspection.result !== 'passed' ||
        !latestCompletedInspection.completed_at
    ) {
        return 'inspection_required';
    }

    const latestInspectionTime = Date.parse(
        latestCompletedInspection.completed_at,
    );
    const latestDvir = asset.latest_dvir ?? null;
    const dvirInvalidatedClearance =
        latestDvir !== null &&
        (latestDvir.has_defects || latestDvir.critical_defects_count > 0) &&
        typeof latestDvir.completed_at === 'string' &&
        latestDvir.completed_at.length > 0 &&
        Date.parse(latestDvir.completed_at) > latestInspectionTime;

    return dvirInvalidatedClearance ? 'inspection_required' : null;
}
