import {
    CalendarClock,
    CheckCircle2,
    ClipboardCheck,
    ShieldAlert,
    Wrench,
} from 'lucide-react';
import { Button } from '@/components/ui';
import {
    FleetEmptyState,
    FleetPill,
} from '@/components/workspace/fleet/fleet-detail-primitives';
import { formatDate, formatDateTime } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type { FleetMaintenanceState } from './use-fleet-maintenance';

export function MaintenanceOrderList({
    state,
}: {
    state: FleetMaintenanceState;
}) {
    // Split out of FleetMaintenanceSection, which React Compiler cannot compile (logical/ternary test blocks), so this code has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const {
        asset,
        canMaintain,
        dispatchOrderAction,
        completingOrderId,
        releasingOrderId,
        nowMs,
        completeForm,
        releaseForm,
        resetCompleteForm,
        resetReleaseForm,
        sortedMaintenanceOrders,
    } = state;

    return (
        <>
            {asset.maintenance_work_orders.length === 0 ? (
                <FleetEmptyState
                    icon={Wrench}
                    title="No maintenance work orders recorded for this asset."
                    description="Open a work order when this asset needs repair or inspection follow-up."
                />
            ) : (
                <ul className="space-y-3" aria-label="Maintenance work orders">
                    {sortedMaintenanceOrders.map((order) => {
                        const isUnreleased = !order.released_at;
                        const isCompletingThis = completingOrderId === order.id;
                        const isReleasingThis = releasingOrderId === order.id;
                        const qualifyingInspection = order.completed_at
                            ? [...(asset.inspections ?? [])]
                                  .sort(
                                      (a, b) =>
                                          new Date(
                                              b.completed_at ?? 0,
                                          ).getTime() -
                                              new Date(
                                                  a.completed_at ?? 0,
                                              ).getTime() || b.id - a.id,
                                  )
                                  .find(
                                      (i) =>
                                          i.result === 'passed' &&
                                          i.type === 'post_repair' &&
                                          i.completed_at &&
                                          new Date(i.completed_at).getTime() >=
                                              new Date(
                                                  order.completed_at!,
                                              ).getTime(),
                                  )
                            : null;
                        const verifiedAt = qualifyingInspection?.completed_at
                            ? new Date(
                                  qualifyingInspection.completed_at,
                              ).getTime()
                            : null;
                        const hasSubsequentDefect =
                            verifiedAt !== null &&
                            (asset.inspections.some(
                                (inspection) =>
                                    inspection.result !== 'passed' &&
                                    inspection.completed_at &&
                                    (new Date(
                                        inspection.completed_at,
                                    ).getTime() > verifiedAt ||
                                        (new Date(
                                            inspection.completed_at,
                                        ).getTime() === verifiedAt &&
                                            inspection.id >
                                                qualifyingInspection!.id)),
                            ) ||
                                [
                                    ...(asset.dvir_inspections ?? []),
                                    ...(asset.latest_dvir
                                        ? [asset.latest_dvir]
                                        : []),
                                ].some(
                                    (dvir) =>
                                        (dvir.has_defects ||
                                            dvir.critical_defects_count > 0) &&
                                        dvir.completed_at &&
                                        new Date(dvir.completed_at).getTime() >
                                            verifiedAt,
                                ));

                        const isVerified = Boolean(
                            qualifyingInspection && !hasSubsequentDefect,
                        );
                        const steps: Array<[string, boolean]> = [
                            ['Opened', true],
                            ['Repaired', Boolean(order.completed_at)],
                            [
                                'Verified',
                                Boolean(order.released_at) || isVerified,
                            ],
                            ['Released', Boolean(order.released_at)],
                        ];

                        return (
                            <li
                                key={order.id}
                                className={cn(
                                    'overflow-hidden rounded-xl border bg-surface',
                                    isUnreleased && order.dispatch_blocking
                                        ? 'border-danger/40'
                                        : 'border-line',
                                )}
                            >
                                <div className="space-y-3 p-4">
                                    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                                        <div className="min-w-0 flex-1">
                                            <p className="font-semibold text-ink">
                                                {order.defect}
                                            </p>
                                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                                {order.dispatch_blocking && (
                                                    <FleetPill
                                                        tone={
                                                            isUnreleased
                                                                ? 'danger'
                                                                : 'neutral'
                                                        }
                                                        icon={ShieldAlert}
                                                    >
                                                        Blocking
                                                    </FleetPill>
                                                )}
                                                {order.completed_at ? (
                                                    <>
                                                        <FleetPill
                                                            tone="success"
                                                            icon={CheckCircle2}
                                                        >
                                                            Repair Completed:{' '}
                                                            {formatDateTime(
                                                                order.completed_at,
                                                            )}
                                                        </FleetPill>
                                                        {isVerified ? (
                                                            <FleetPill tone="success">
                                                                Post-Repair:
                                                                Verified
                                                            </FleetPill>
                                                        ) : (
                                                            <FleetPill tone="warning">
                                                                Post-Repair:
                                                                Awaiting
                                                                Verification
                                                            </FleetPill>
                                                        )}
                                                    </>
                                                ) : (
                                                    <FleetPill tone="warning">
                                                        Pending Repair
                                                        Completion
                                                    </FleetPill>
                                                )}
                                                {order.next_due_at && (
                                                    <FleetPill
                                                        tone={
                                                            Date.parse(
                                                                order.next_due_at,
                                                            ) < nowMs
                                                                ? 'warning'
                                                                : 'neutral'
                                                        }
                                                        icon={CalendarClock}
                                                    >
                                                        Next PM due:{' '}
                                                        {formatDate(
                                                            order.next_due_at,
                                                        )}
                                                    </FleetPill>
                                                )}
                                            </div>
                                        </div>
                                        <span className="text-xs text-ink-soft tabular-nums">
                                            {order.released_at
                                                ? `Released: ${formatDateTime(order.released_at, 'Not recorded')}`
                                                : 'Open / In progress'}
                                        </span>
                                    </div>

                                    {(order.technician_name ||
                                        order.release_verified_by_name) && (
                                        <p className="text-xs text-ink-soft">
                                            {[
                                                order.technician_name &&
                                                    `Opened by ${order.technician_name}`,
                                                order.release_verified_by_name &&
                                                    `Released by ${order.release_verified_by_name}`,
                                            ]
                                                .filter(Boolean)
                                                .join(' · ')}
                                        </p>
                                    )}

                                    {order.release_override_reason && (
                                        <p className="rounded-md border border-warning/40 bg-warning-soft px-3 py-2 text-xs text-ink">
                                            <span className="font-semibold text-warning-strong">
                                                Released by managerial override
                                            </span>
                                            {' — '}
                                            {order.release_override_reason}
                                        </p>
                                    )}

                                    <ol
                                        className="flex items-center gap-1.5"
                                        aria-label="Work order progress"
                                    >
                                        {steps.map(([label, done], index) => (
                                            <li
                                                key={label}
                                                className="flex min-w-0 flex-1 flex-col gap-1"
                                            >
                                                <span
                                                    className={cn(
                                                        'h-1 rounded-full',
                                                        done
                                                            ? 'bg-success-strong'
                                                            : index > 0 &&
                                                                steps[
                                                                    index - 1
                                                                ][1]
                                                              ? 'bg-warning'
                                                              : 'bg-line',
                                                    )}
                                                    aria-hidden="true"
                                                />
                                                <span
                                                    className={cn(
                                                        'truncate text-[11px] font-medium',
                                                        done
                                                            ? 'text-ink'
                                                            : 'text-ink-soft',
                                                    )}
                                                >
                                                    {label}
                                                    <span className="sr-only">
                                                        {done
                                                            ? ' (done)'
                                                            : ' (pending)'}
                                                    </span>
                                                </span>
                                            </li>
                                        ))}
                                    </ol>

                                    {isUnreleased &&
                                        order.completed_at &&
                                        !isVerified && (
                                            <p className="flex items-start gap-2 rounded-lg bg-warning-soft/60 px-3 py-2 text-xs leading-5 text-warning-strong">
                                                <ClipboardCheck
                                                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                                    aria-hidden="true"
                                                />
                                                In Inspections, record a passing
                                                Post-repair verification before
                                                releasing this work order.
                                                Routine DVIRs do not verify
                                                repairs.
                                            </p>
                                        )}

                                    {(order.work_performed.length > 0 ||
                                        order.parts.length > 0) && (
                                        <dl className="grid gap-2 text-xs sm:grid-cols-2">
                                            {order.work_performed.length >
                                                0 && (
                                                <div>
                                                    <dt className="font-medium text-ink-soft">
                                                        Work performed
                                                    </dt>
                                                    <dd className="mt-0.5 text-ink">
                                                        {order.work_performed.join(
                                                            '; ',
                                                        )}
                                                    </dd>
                                                </div>
                                            )}
                                            {order.parts.length > 0 && (
                                                <div>
                                                    <dt className="font-medium text-ink-soft">
                                                        Parts used
                                                    </dt>
                                                    <dd className="mt-0.5 text-ink">
                                                        {order.parts.join(', ')}
                                                    </dd>
                                                </div>
                                            )}
                                        </dl>
                                    )}
                                </div>

                                {isUnreleased && canMaintain && (
                                    <div className="border-t border-line bg-surface-subtle/50 px-4 py-3">
                                        {!isCompletingThis &&
                                            !isReleasingThis && (
                                                <div className="flex flex-wrap gap-2">
                                                    {!order.completed_at && (
                                                        <Button
                                                            type="button"
                                                            variant="secondary"
                                                            size="sm"
                                                            onClick={() => {
                                                                resetCompleteForm();
                                                                resetReleaseForm();
                                                                completeForm.setData(
                                                                    {
                                                                        work_performed:
                                                                            order.work_performed.join(
                                                                                '\n',
                                                                            ),
                                                                        parts: order.parts.join(
                                                                            ', ',
                                                                        ),
                                                                        remarks:
                                                                            order.remarks ??
                                                                            '',
                                                                        completed_at:
                                                                            '',
                                                                        next_due_at:
                                                                            order.next_due_at
                                                                                ? order.next_due_at.slice(
                                                                                      0,
                                                                                      10,
                                                                                  )
                                                                                : '',
                                                                    },
                                                                );
                                                                dispatchOrderAction(
                                                                    {
                                                                        type: 'OPEN_COMPLETE',
                                                                        orderId:
                                                                            order.id,
                                                                    },
                                                                );
                                                            }}
                                                        >
                                                            Record repair
                                                            completion
                                                        </Button>
                                                    )}
                                                    {order.completed_at && (
                                                        <Button
                                                            type="button"
                                                            variant="secondary"
                                                            size="sm"
                                                            onClick={() => {
                                                                resetCompleteForm();
                                                                resetReleaseForm();
                                                                releaseForm.setData(
                                                                    {
                                                                        work_performed:
                                                                            order.work_performed.join(
                                                                                '\n',
                                                                            ),
                                                                        parts: order.parts.join(
                                                                            ', ',
                                                                        ),
                                                                        remarks:
                                                                            order.remarks ??
                                                                            '',
                                                                        next_due_at:
                                                                            order.next_due_at
                                                                                ? order.next_due_at.slice(
                                                                                      0,
                                                                                      10,
                                                                                  )
                                                                                : '',
                                                                    },
                                                                );
                                                                dispatchOrderAction(
                                                                    {
                                                                        type: 'OPEN_RELEASE',
                                                                        orderId:
                                                                            order.id,
                                                                    },
                                                                );
                                                            }}
                                                        >
                                                            Release work order
                                                        </Button>
                                                    )}
                                                </div>
                                            )}
                                    </div>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
        </>
    );
}
