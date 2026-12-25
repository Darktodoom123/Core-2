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
import { MaintenanceReleaseModal } from './maintenance/maintenance-release-modal';
import { useFleetMaintenance } from './maintenance/use-fleet-maintenance';

export type { FleetMaintenanceSectionProps } from './maintenance/maintenance-order-action';

export function FleetMaintenanceSection(props: FleetMaintenanceSectionProps) {
    // Split out of FleetMaintenanceSection, which React Compiler cannot compile (logical/ternary test blocks), so this code has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const state = useFleetMaintenance(props);
    const {
        asset,
        canMaintain,
        successMessage,
        openCount,
        blockingOpenCount,
        openWorkOrderDialog,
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

            <MaintenanceReleaseModal state={state} />
        </div>
    );
}
