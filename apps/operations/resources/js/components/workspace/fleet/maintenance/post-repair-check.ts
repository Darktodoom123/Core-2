import {
    notOkItems,
    workOrderKey,
} from '@/components/workspace/fleet/fleet-checklist';
import { formatDateTime } from '@/lib/formatters';
import type {
    AssetViewModel,
    InspectionViewModel,
    MaintenanceWorkOrderViewModel,
} from '@/types/workspace';

export type PostRepairCheck =
    | {
          state:
              | 'repair_unknown'
              | 'no_repair'
              | 'not_inspected'
              | 'defect_since'
              | 'recorded_later'
              | 'verified';
      }
    | { state: 'items_not_ticked'; items: string[] };

/** A work order with what the release form must say about it (BR-AST-005). */
export interface ReleasableOrder extends MaintenanceWorkOrderViewModel {
    post_repair_check: PostRepairCheck;
    /** Another inspection still keeps the unit from dispatch after this release. */
    needs_workshop_inspection: boolean;
}

const timeOf = (value: string | null | undefined): number =>
    new Date(value ?? 0).getTime();

function hasDefectSince(
    asset: AssetViewModel,
    verification: InspectionViewModel,
): boolean {
    const verifiedAt = timeOf(verification.completed_at);
    const failedInspection = (asset.inspections ?? []).some(
        (inspection) =>
            inspection.result !== 'passed' &&
            Boolean(inspection.completed_at) &&
            (timeOf(inspection.completed_at) > verifiedAt ||
                (timeOf(inspection.completed_at) === verifiedAt &&
                    inspection.id > verification.id)),
    );
    const loadedDvirs = [
        ...(asset.dvir_inspections ?? []),
        ...(asset.latest_dvir ? [asset.latest_dvir] : []),
    ].some(
        (dvir) =>
            (dvir.has_defects || dvir.critical_defects_count > 0) &&
            timeOf(dvir.completed_at) > verifiedAt,
    );

    // The panel loads only the newest DVIRs; the server names the last defective one.
    return (
        failedInspection ||
        loadedDvirs ||
        timeOf(asset.latest_defective_dvir_at) > verifiedAt
    );
}

/**
 * The finish time of a repair comes from the client, so an inspection covers it
 * only when it confirms this order's defect or was made after the server
 * recorded the repair. Only a blocking order needs that
 * (`MaintenanceWorkOrderController::coversRepair`).
 */
function coversRepair(
    verification: InspectionViewModel,
    order: MaintenanceWorkOrderViewModel,
): boolean {
    const confirmed = Object.entries(verification.checklist ?? {}).some(
        ([key, value]) => key === workOrderKey(order.id) && value === true,
    );

    return (
        !order.dispatch_blocking ||
        confirmed ||
        !order.repair_recorded_at ||
        timeOf(verification.completed_at) >= timeOf(order.repair_recorded_at)
    );
}

/** Where the order stands between its repair and a release, as the server judges it. */
export function postRepairCheck(
    order: MaintenanceWorkOrderViewModel,
    asset: AssetViewModel,
): PostRepairCheck {
    if (!order.completed_at) {
        return {
            state:
                order.completed_at === undefined
                    ? 'repair_unknown'
                    : 'no_repair',
        };
    }

    const repairedAt = timeOf(order.completed_at);
    const verification = [...(asset.inspections ?? [])]
        .sort(
            (a, b) =>
                timeOf(b.completed_at) - timeOf(a.completed_at) || b.id - a.id,
        )
        .find(
            (inspection) =>
                inspection.result === 'passed' &&
                inspection.type === 'post_repair' &&
                Boolean(inspection.completed_at) &&
                timeOf(inspection.completed_at) >= repairedAt,
        );

    if (!verification) {
        return { state: 'not_inspected' };
    }

    if (hasDefectSince(asset, verification)) {
        return { state: 'defect_since' };
    }

    const items = notOkItems(verification.checklist);

    if (items.length > 0) {
        return { state: 'items_not_ticked', items };
    }

    return {
        state: coversRepair(verification, order)
            ? 'verified'
            : 'recorded_later',
    };
}

export function toReleasableOrder(
    order: MaintenanceWorkOrderViewModel,
    asset: AssetViewModel,
): ReleasableOrder {
    return {
        ...order,
        post_repair_check: postRepairCheck(order, asset),
        needs_workshop_inspection: Boolean(
            asset.dispatchability?.blockers?.some(
                (blocker) => blocker.code === 'inspection',
            ),
        ),
    };
}

/** Why an inspection that was made does not count, or null. */
export function rejectedCheckReason(check: PostRepairCheck): string | null {
    switch (check.state) {
        case 'items_not_ticked':
            return `The post-repair verification was saved as Passed with items not ticked: ${check.items.join(', ')}. Record a new one before release.`;
        case 'defect_since':
            return 'A defect was reported after the post-repair verification. Record a new one before release.';
        case 'recorded_later':
            return 'The repair was recorded in the system after the last post-repair inspection, so that inspection may not cover it. Record a new one before release.';
        default:
            return null;
    }
}

/** The repair, in one line, for someone about to release without a verification. */
export function repairLine(order: ReleasableOrder): string {
    const check = order.post_repair_check;

    if (check.state === 'repair_unknown') {
        return 'Repair status not loaded. Check the Work orders tab.';
    }

    if (check.state === 'no_repair' || !order.completed_at) {
        return 'No repair is recorded for this defect.';
    }

    const recorded = `Repair recorded ${formatDateTime(order.completed_at)}`;

    switch (check.state) {
        case 'items_not_ticked':
            return `${recorded}, but the inspection after it was saved as Passed with items not ticked: ${check.items.join(', ')}.`;
        case 'defect_since':
            return `${recorded}, but a defect was reported after the inspection.`;
        case 'recorded_later':
            return `${recorded}, but the system heard of it after the last post-repair inspection.`;
        case 'verified':
            return `${recorded}, with a passing inspection after it.`;
        default:
            return `${recorded}, but no passing inspection after it.`;
    }
}
