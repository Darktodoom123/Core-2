import { CheckCircle2, Plus, ShieldAlert } from 'lucide-react';
import { Button, InlineNotice } from '@/components/ui';
import {
    FleetPill,
    FleetSectionHeader,
} from '@/components/workspace/fleet/fleet-detail-primitives';
import { MaintenanceCompleteModal } from './maintenance/maintenance-complete-modal';
import { MaintenanceOpenOrderModal } from './maintenance/maintenance-open-order-modal';
import type { FleetMaintenanceSectionProps } from './maintenance/maintenance-order-action';
import { MaintenanceOrderList } from './maintenance/maintenance-order-list';
import { ReleaseToServiceDialog } from './maintenance/release-to-service-dialog';
import { useFleetMaintenance } from './maintenance/use-fleet-maintenance';

export type { FleetMaintenanceSectionProps } from './maintenance/maintenance-order-action';

export function FleetMaintenanceSection(props: FleetMaintenanceSectionProps) {
    // Before the split, React Compiler could not compile this component (logical/ternary test blocks), so it has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const state = useFleetMaintenance(props);
    const {
        asset,
        canMaintain,
        successMessage,
        openCount,
        blockingOpenCount,
        openWorkOrderDialog,
        setSuccessMessage,
        releasingOrder,
        releasingOrderVerified,
        hasOverduePmBlocker,
        closeReleaseDialog,
    } = state;

    return (
        <div className="space-y-5">
            <FleetSectionHeader
                title="Maintenance work orders"
                description="Track repair progress and release dispatch blocks only after post-repair verification."
                action={
                    canMaintain && (
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={openWorkOrderDialog}
                        >
                            <Plus className="h-3.5 w-3.5" />
                            Open maintenance work order
                        </Button>
                    )
                }
            />

            {asset.maintenance_work_orders.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-soft">
                    <span className="mr-1 font-medium tabular-nums">
                        {asset.maintenance_work_orders.length}{' '}
                        {asset.maintenance_work_orders.length === 1
                            ? 'work order'
                            : 'work orders'}
                    </span>
                    {blockingOpenCount > 0 && (
                        <FleetPill tone="danger" icon={ShieldAlert}>
                            {blockingOpenCount} blocking dispatch
                        </FleetPill>
                    )}
                    {openCount > 0 && (
                        <FleetPill tone="warning" dot>
                            {openCount} open
                        </FleetPill>
                    )}
                    {openCount === 0 && (
                        <FleetPill tone="success" icon={CheckCircle2}>
                            All released
                        </FleetPill>
                    )}
                </div>
            )}

            {successMessage && (
                <InlineNotice tone="success" title={successMessage} />
            )}

            <MaintenanceOpenOrderModal state={state} />

            <MaintenanceOrderList state={state} />

            <MaintenanceCompleteModal state={state} />

            {releasingOrder && canMaintain && (
                <ReleaseToServiceDialog
                    key={releasingOrder.id}
                    assetCode={asset.code}
                    order={releasingOrder}
                    verified={releasingOrderVerified}
                    canOverride={asset.lockout?.can_override !== false}
                    hasOverduePmBlocker={hasOverduePmBlocker}
                    onClose={closeReleaseDialog}
                    onReleased={(path) => {
                        setSuccessMessage(
                            path === 'override'
                                ? 'Work order released by managerial override.'
                                : 'Work order released after verification.',
                        );
                        props.onStepSaved?.();
                    }}
                />
            )}
        </div>
    );
}
