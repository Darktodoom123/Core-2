import { isWorkOrderPostRepairVerified } from '@/components/workspace/fleet/detail-pane/fleet-detail-pane-helpers';
import type { DetailTab } from '@/components/workspace/fleet/detail-pane/fleet-detail-pane-helpers';
import { isOnlyInUse } from '@/components/workspace/fleet/fleet-readiness';
import {
    postRepairCheck,
    rejectedCheckReason,
    toReleasableOrder,
} from '@/components/workspace/fleet/maintenance/post-repair-check';
import type { ReleasableOrder } from '@/components/workspace/fleet/maintenance/post-repair-check';
import { formatWhen } from '@/lib/formatters';
import type {
    AssetViewModel,
    MaintenanceWorkOrderViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

export type FleetNextStep = { label: string } & (
    { kind: 'inspect' | 'release' | 'status' } | { kind: 'tab'; tab: DetailTab }
);

export interface ServiceStep {
    label: string;
    detail: string;
    state: 'done' | 'now' | 'later';
}

type NextStepCapabilities = Pick<
    WorkspaceCapabilities,
    'inspect_asset' | 'maintain_asset' | 'update_asset_status'
>;

function loadedBlockingOrder(
    asset: AssetViewModel,
): MaintenanceWorkOrderViewModel | null {
    const open = asset.maintenance_work_orders.filter(
        (order) => !order.released_at,
    );

    return (
        open.find((order) => order.dispatch_blocking) ??
        open.find(
            (order) => order.id === asset.lockout?.blocking_work_order_id,
        ) ??
        null
    );
}

/** The work order that holds the unit. A lockout names it even when the list did not load it. */
export function releasableOrder(asset: AssetViewModel): ReleasableOrder | null {
    const loaded = loadedBlockingOrder(asset);
    const lockout = asset.lockout;

    if (loaded) {
        return toReleasableOrder(loaded, asset);
    }

    if (!lockout?.is_locked_out || !lockout.blocking_work_order_id) {
        return null;
    }

    // No `completed_at`: whether it was repaired is not known here.
    return toReleasableOrder(
        {
            id: lockout.blocking_work_order_id,
            defect: lockout.lockout_reason ?? 'Defect not recorded',
            status: 'open',
            dispatch_blocking: true,
            scheduled_at: null,
            next_due_at: null,
            work_performed: [],
            parts: [],
            released_at: null,
            remarks: null,
        },
        asset,
    );
}

function withStates(
    steps: Array<Omit<ServiceStep, 'state'> & { isDone: boolean }>,
): ServiceStep[] {
    const current = steps.findIndex((step) => !step.isDone);

    return steps.map(({ label, detail }, index) => ({
        label,
        detail,
        state: index < current ? 'done' : index === current ? 'now' : 'later',
    }));
}

/**
 * What must happen, in order, before a held unit works again (BR-AST-005).
 * Empty when the unit is not held, or when its work order is not loaded and
 * its progress is therefore unknown.
 */
export function returnToServiceSteps(asset: AssetViewModel): ServiceStep[] {
    const order = loadedBlockingOrder(asset);

    if (order) {
        const check = postRepairCheck(order, asset);
        const isVerified = check.state === 'verified';

        return withStates([
            {
                label: 'Defect on record',
                detail: order.defect,
                isDone: true,
            },
            {
                label: 'Repair completed',
                detail: order.completed_at
                    ? formatWhen(order.completed_at)
                    : 'Recorded on the work order.',
                isDone: Boolean(order.completed_at),
            },
            {
                label: 'Post-repair inspection passed',
                detail: isVerified
                    ? 'Recorded after the repair.'
                    : (rejectedCheckReason(check) ??
                      'A workshop / post-repair inspection made after the repair. Field DVIRs do not count.'),
                isDone: isVerified,
            },
            {
                label: 'Released to service',
                detail: 'Closes the work order.',
                isDone: false,
            },
        ]);
    }

    return asset.status.value === 'under_inspection'
        ? withStates([
              {
                  label: 'Workshop inspection passed',
                  detail: 'Record a passing workshop inspection.',
                  isDone: false,
              },
              {
                  label: 'Back in service',
                  detail: 'Follows by itself when the inspection passes.',
                  isDone: false,
              },
          ])
        : [];
}

/** The repair is done and only a post-repair inspection made after it is missing. */
export function awaitsPostRepairCheck(asset: AssetViewModel): boolean {
    const order = loadedBlockingOrder(asset);

    return Boolean(
        order?.completed_at && !isWorkOrderPostRepairVerified(order, asset),
    );
}

function maintenanceStep(
    asset: AssetViewModel,
    capabilities: NextStepCapabilities,
): FleetNextStep | null {
    const order = loadedBlockingOrder(asset);

    if (awaitsPostRepairCheck(asset)) {
        return capabilities.inspect_asset
            ? { kind: 'inspect', label: 'Record post-repair inspection' }
            : null;
    }

    if (!capabilities.maintain_asset) {
        return null;
    }

    if (order?.completed_at) {
        return { kind: 'release', label: 'Release to service' };
    }

    return {
        kind: 'tab',
        tab: 'maintenance',
        label: order ? 'Go to work order' : 'Open work order',
    };
}

function hasOpenOrder(asset: AssetViewModel): boolean {
    return asset.maintenance_work_orders.some((order) => !order.released_at);
}

/** The code of the first reason the unit is held, as the server orders them. */
function firstBlockerCode(asset: AssetViewModel): string | null {
    const [first] = asset.dispatchability?.blockers ?? [];

    if (first) {
        return first.code;
    }

    if (asset.blocking_work_orders_count > 0 || asset.lockout?.is_locked_out) {
        return 'maintenance';
    }

    return asset.permit_compliance?.blocks_dispatch ? 'permit' : null;
}

/** The one action that moves a held unit forward, or null when it is not this user's to take. */
export function resolveNextStep(
    asset: AssetViewModel,
    capabilities: NextStepCapabilities,
): FleetNextStep | null {
    if (asset.is_dispatchable || isOnlyInUse(asset)) {
        return null;
    }

    switch (firstBlockerCode(asset)) {
        case null:
            return null;
        case 'inspection':
            return capabilities.inspect_asset
                ? { kind: 'inspect', label: 'Record inspection' }
                : null;
        case 'maintenance':
            return maintenanceStep(asset, capabilities);
        case 'preventive_maintenance':
            return {
                kind: 'tab',
                tab: 'maintenance',
                label:
                    capabilities.maintain_asset && !hasOpenOrder(asset)
                        ? 'Open work order'
                        : 'View work orders',
            };
        case 'permit':
            return capabilities.update_asset_status
                ? { kind: 'tab', tab: 'documents', label: 'Update permit' }
                : null;
        default:
            return capabilities.update_asset_status
                ? { kind: 'status', label: 'Change status' }
                : null;
    }
}
