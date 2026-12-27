import { ShieldAlert, Wrench } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui';
import { isWorkOrderPostRepairVerified } from '@/components/workspace/fleet/detail-pane/fleet-detail-pane-helpers';
import { ReleaseToServiceDialog } from '@/components/workspace/fleet/maintenance/release-to-service-dialog';
import { cn } from '@/lib/utils';
import type { AssetViewModel } from '@/types/workspace';

interface SafetyLockoutBannerProps {
    lockout: AssetViewModel['lockout'];
    assetId?: number;
    assetCode: string;
    /** Supplies the inspections that decide post-repair verification. */
    asset?: AssetViewModel;
    canMaintain?: boolean;
    maintenanceWorkOrders?: AssetViewModel['maintenance_work_orders'];
    onClearSuccess?: () => void;
    className?: string;
}

export function SafetyLockoutBanner({
    lockout,
    assetCode,
    asset,
    canMaintain = true,
    maintenanceWorkOrders = [],
    onClearSuccess,
    className,
}: SafetyLockoutBannerProps) {
    const [isReleasing, setIsReleasing] = useState(false);

    if (!lockout?.is_locked_out) {
        return null;
    }

    const loadedOrder =
        maintenanceWorkOrders.find(
            (o) => o.dispatch_blocking && !o.released_at,
        ) ??
        maintenanceWorkOrders.find(
            (o) => o.id === lockout.blocking_work_order_id && !o.released_at,
        );
    // The lockout names its work order even when the list did not load it.
    const order =
        loadedOrder ??
        (lockout.blocking_work_order_id
            ? {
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
              }
            : undefined);
    const canRelease = canMaintain && order !== undefined;

    return (
        <>
            <div
                className={cn(
                    'rounded-xl border border-danger/30 bg-danger-soft/60 p-4 text-ink',
                    className,
                )}
                role="alert"
                aria-live="assertive"
            >
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-danger text-surface">
                            <ShieldAlert
                                className="h-5 w-5"
                                aria-hidden="true"
                            />
                        </div>
                        <div>
                            <h4 className="text-xs font-semibold text-danger-strong">
                                Dispatch safety lockout active
                            </h4>
                            <p className="mt-1 text-xs font-medium text-ink">
                                {lockout.lockout_reason ||
                                    'Locked out by a critical DVIR safety defect or an open maintenance order.'}
                            </p>
                        </div>
                    </div>

                    {canRelease && (
                        <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            onClick={() => setIsReleasing(true)}
                            className="min-h-11 shrink-0"
                        >
                            <Wrench
                                className="mr-1.5 h-3.5 w-3.5"
                                aria-hidden="true"
                            />
                            Release to service…
                        </Button>
                    )}
                </div>
            </div>

            {isReleasing && canRelease && (
                <ReleaseToServiceDialog
                    assetCode={assetCode}
                    order={order}
                    verified={
                        asset
                            ? isWorkOrderPostRepairVerified(order, asset)
                            : false
                    }
                    canOverride={lockout.can_override !== false}
                    hasOverduePmBlocker={asset?.dispatchability?.blockers?.some(
                        (blocker) => blocker.code === 'preventive_maintenance',
                    )}
                    onClose={() => setIsReleasing(false)}
                    onReleased={() => onClearSuccess?.()}
                />
            )}
        </>
    );
}
