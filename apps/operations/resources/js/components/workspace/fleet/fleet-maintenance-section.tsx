import { useForm } from '@inertiajs/react';
import {
    CalendarClock,
    CheckCircle2,
    ClipboardCheck,
    Plus,
    ShieldAlert,
    Wrench,
} from 'lucide-react';
import type { FormEvent } from 'react';
import React, { useEffect, useReducer, useState } from 'react';
import { Button, InlineNotice, Modal } from '@/components/ui';
import {
    FleetEmptyState,
    FleetPill,
    FleetSectionHeader,
} from '@/components/workspace/fleet/fleet-detail-primitives';
import { FleetInput } from '@/components/workspace/fleet/fleet-input';
import { formatDate, formatDateTime } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type { AssetViewModel } from '@/types/workspace';

export interface FleetMaintenanceSectionProps {
    asset: AssetViewModel;
    canMaintain: boolean;
}

type OrderActionState =
    | { mode: 'complete'; orderId: number }
    | { mode: 'release'; orderId: number }
    | null;

type OrderActionEvent =
    | { type: 'OPEN_COMPLETE'; orderId: number }
    | { type: 'OPEN_RELEASE'; orderId: number }
    | { type: 'CLOSE' };

function orderActionReducer(
    _state: OrderActionState,
    action: OrderActionEvent,
): OrderActionState {
    switch (action.type) {
        case 'OPEN_COMPLETE':
            return { mode: 'complete', orderId: action.orderId };
        case 'OPEN_RELEASE':
            return { mode: 'release', orderId: action.orderId };
        case 'CLOSE':
            return null;
    }
}

export function FleetMaintenanceSection({
    asset,
    canMaintain,
}: FleetMaintenanceSectionProps) {
    const [showOpenForm, setShowOpenForm] = useState(false);
    const [activeOrderAction, dispatchOrderAction] = useReducer(
        orderActionReducer,
        null,
    );
    const completingOrderId =
        activeOrderAction?.mode === 'complete'
            ? activeOrderAction.orderId
            : null;
    const releasingOrderId =
        activeOrderAction?.mode === 'release'
            ? activeOrderAction.orderId
            : null;
    const [successMessage, setSuccessMessage] = useState<string | null>(null);

    const openForm = useForm({
        defect: '',
        dispatch_blocking: true,
        next_due_at: '',
        remarks: '',
    });

    const [nowMs] = useState(() => Date.now());
    const completeForm = useForm({
        work_performed: '',
        parts: '',
        remarks: '',
        completed_at: '',
        next_due_at: '',
    });

    const releaseForm = useForm({
        work_performed: '',
        parts: '',
        remarks: '',
        next_due_at: '',
    });

    const resetCompleteForm = () => {
        completeForm.reset();
        completeForm.clearErrors();
    };

    const resetReleaseForm = () => {
        releaseForm.reset();
        releaseForm.clearErrors();
    };

    useEffect(() => {
        dispatchOrderAction({ type: 'CLOSE' });
        completeForm.reset();
        completeForm.clearErrors();
        releaseForm.reset();
        releaseForm.clearErrors();
    }, [asset.id]); // eslint-disable-line react-hooks/exhaustive-deps

    const submitOpen = (e: FormEvent) => {
        e.preventDefault();
        openForm.transform((data) => ({
            ...data,
            next_due_at: data.next_due_at ? data.next_due_at : null,
        }));
        openForm.post(`/operations/assets/${asset.id}/maintenance`, {
            preserveScroll: true,
            preserveState: true,
            onSuccess: () => {
                setShowOpenForm(false);
                openForm.reset();
                setSuccessMessage('Maintenance work order opened.');
            },
        });
    };

    const submitComplete = (e: FormEvent, orderId: number) => {
        e.preventDefault();
        completeForm.transform((data) => ({
            work_performed: data.work_performed
                .split('\n')
                .map((line) => line.trim())
                .filter((line) => line !== ''),
            parts: data.parts
                .split(',')
                .map((p) => p.trim())
                .filter((p) => p !== ''),
            remarks: data.remarks,
            completed_at: data.completed_at ? data.completed_at : null,
            next_due_at: data.next_due_at ? data.next_due_at : null,
        }));
        completeForm.post(`/operations/maintenance/${orderId}/complete`, {
            preserveScroll: true,
            preserveState: true,
            onSuccess: () => {
                dispatchOrderAction({ type: 'CLOSE' });
                resetCompleteForm();
                setSuccessMessage('Repair completion recorded.');
            },
        });
    };

    const submitRelease = (e: FormEvent, orderId: number) => {
        e.preventDefault();
        releaseForm.transform((data) => ({
            work_performed: data.work_performed
                .split('\n')
                .map((line) => line.trim())
                .filter((line) => line !== ''),
            parts: data.parts
                .split(',')
                .map((p) => p.trim())
                .filter((p) => p !== ''),
            remarks: data.remarks,
            next_due_at: data.next_due_at ? data.next_due_at : null,
        }));
        releaseForm.post(`/operations/maintenance/${orderId}/release`, {
            preserveScroll: true,
            preserveState: true,
            onSuccess: () => {
                dispatchOrderAction({ type: 'CLOSE' });
                resetReleaseForm();
                setSuccessMessage('Work order released after verification.');
            },
        });
    };

    const sortedMaintenanceOrders = [...asset.maintenance_work_orders].sort(
        (a, b) => {
            const priority = (
                order: (typeof asset.maintenance_work_orders)[number],
            ) => (order.released_at ? 2 : order.dispatch_blocking ? 0 : 1);
            const priorityDifference = priority(a) - priority(b);

            if (priorityDifference !== 0) {
                return priorityDifference;
            }

            const aDate = new Date(
                a.created_at ?? a.completed_at ?? a.released_at ?? 0,
            ).getTime();
            const bDate = new Date(
                b.created_at ?? b.completed_at ?? b.released_at ?? 0,
            ).getTime();

            return bDate - aDate || b.id - a.id;
        },
    );

    const openCount = asset.maintenance_work_orders.filter(
        (order) => !order.released_at,
    ).length;
    const hasOverduePmBlocker = Boolean(
        asset.dispatchability?.blockers?.some(
            (blocker) => blocker.code === 'preventive_maintenance',
        ),
    );
    const blockingOpenCount = asset.maintenance_work_orders.filter(
        (order) => !order.released_at && order.dispatch_blocking,
    ).length;

    const completingOrder =
        completingOrderId !== null
            ? (asset.maintenance_work_orders.find(
                  (order) => order.id === completingOrderId,
              ) ?? null)
            : null;
    const releasingOrder =
        releasingOrderId !== null
            ? (asset.maintenance_work_orders.find(
                  (order) => order.id === releasingOrderId,
              ) ?? null)
            : null;

    const isOrderPostRepairVerified = (
        order: (typeof asset.maintenance_work_orders)[number],
    ): boolean => {
        const qualifyingInspection = order.completed_at
            ? [...(asset.inspections ?? [])]
                  .sort(
                      (a, b) =>
                          new Date(b.completed_at ?? 0).getTime() -
                              new Date(a.completed_at ?? 0).getTime() ||
                          b.id - a.id,
                  )
                  .find(
                      (i) =>
                          i.result === 'passed' &&
                          i.type === 'post_repair' &&
                          i.completed_at &&
                          new Date(i.completed_at).getTime() >=
                              new Date(order.completed_at!).getTime(),
                  )
            : null;
        const verifiedAt = qualifyingInspection?.completed_at
            ? new Date(qualifyingInspection.completed_at).getTime()
            : null;
        const hasSubsequentDefect =
            verifiedAt !== null &&
            (asset.inspections.some(
                (inspection) =>
                    inspection.result !== 'passed' &&
                    inspection.completed_at &&
                    (new Date(inspection.completed_at).getTime() > verifiedAt ||
                        (new Date(inspection.completed_at).getTime() ===
                            verifiedAt &&
                            inspection.id > qualifyingInspection!.id)),
            ) ||
                [
                    ...(asset.dvir_inspections ?? []),
                    ...(asset.latest_dvir ? [asset.latest_dvir] : []),
                ].some(
                    (dvir) =>
                        (dvir.has_defects || dvir.critical_defects_count > 0) &&
                        dvir.completed_at &&
                        new Date(dvir.completed_at).getTime() > verifiedAt,
                ));

        return Boolean(qualifyingInspection && !hasSubsequentDefect);
    };

    const releasingOrderVerified = releasingOrder
        ? isOrderPostRepairVerified(releasingOrder)
        : false;

    const openWorkOrderDialog = () => {
        setSuccessMessage(null);
        openForm.clearErrors();
        setShowOpenForm(true);
    };

    const closeWorkOrderDialog = () => {
        setShowOpenForm(false);
    };

    const closeCompleteDialog = () => {
        dispatchOrderAction({ type: 'CLOSE' });
        resetCompleteForm();
    };

    const closeReleaseDialog = () => {
        dispatchOrderAction({ type: 'CLOSE' });
        resetReleaseForm();
    };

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

            <Modal
                open={showOpenForm && canMaintain}
                onClose={closeWorkOrderDialog}
                title="Open maintenance work order"
                description={`${asset.code} · ${asset.name}`}
                size="sm"
                closeOnBackdrop={false}
                contentClassName="p-5 sm:p-6"
                footer={
                    <div className="flex w-full flex-col gap-3">
                        <p className="text-xs leading-5 text-ink-soft">
                            This creates a maintenance record for the selected
                            asset. You can close this dialog without losing
                            unfinished entries.
                        </p>
                        <div className="flex flex-col-reverse justify-end gap-2 sm:flex-row">
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={closeWorkOrderDialog}
                                aria-label="Close work order dialog"
                                className="whitespace-nowrap"
                            >
                                Close
                            </Button>
                            <Button
                                type="submit"
                                form={`maintenance-open-form-${asset.id}`}
                                variant="primary"
                                disabled={
                                    openForm.processing ||
                                    !openForm.data.defect.trim()
                                }
                                className="whitespace-nowrap"
                            >
                                {openForm.processing
                                    ? 'Opening…'
                                    : 'Create work order'}
                            </Button>
                        </div>
                    </div>
                }
            >
                <form
                    id={`maintenance-open-form-${asset.id}`}
                    onSubmit={submitOpen}
                    className="space-y-5"
                    noValidate
                >
                    <div>
                        <h4 className="text-base font-semibold text-ink">
                            Describe the maintenance issue
                        </h4>
                        <p className="mt-1 text-sm leading-5 text-ink-soft">
                            Capture the defect clearly so the repair,
                            inspection, and release trail can be verified later.
                        </p>
                    </div>
                    <div
                        role="note"
                        className="rounded-lg bg-warning-soft p-3.5 text-sm leading-5 text-warning-strong"
                    >
                        A dispatch-blocking order prevents assignment or
                        activation until repair completion, a passing
                        post-repair inspection, and release are all recorded.
                    </div>
                    <FleetInput
                        label="Defect description"
                        value={openForm.data.defect}
                        error={openForm.errors.defect}
                        onChange={(v) => openForm.setData('defect', v)}
                        required
                    />
                    <label className="flex min-h-11 items-center gap-3 text-sm font-medium text-ink">
                        <input
                            type="checkbox"
                            checked={openForm.data.dispatch_blocking}
                            onChange={(e) =>
                                openForm.setData(
                                    'dispatch_blocking',
                                    e.target.checked,
                                )
                            }
                            className="h-5 w-5 shrink-0 rounded border-line-strong text-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                        />
                        <span>
                            Dispatch blocking
                            <span className="mt-0.5 block text-xs leading-5 font-normal text-ink-soft">
                                The asset cannot be assigned or activated until
                                the order is released.
                            </span>
                        </span>
                    </label>
                    <div>
                        <label
                            htmlFor={`maintenance-open-next-due-${asset.id}`}
                            className="block text-sm font-medium text-ink"
                        >
                            Next preventive maintenance due (Optional)
                        </label>
                        <input
                            id={`maintenance-open-next-due-${asset.id}`}
                            type="date"
                            value={openForm.data.next_due_at}
                            aria-invalid={
                                openForm.errors.next_due_at ? true : undefined
                            }
                            aria-describedby={
                                openForm.errors.next_due_at
                                    ? `maintenance-open-next-due-error-${asset.id}`
                                    : undefined
                            }
                            onChange={(e) =>
                                openForm.setData('next_due_at', e.target.value)
                            }
                            className="mt-1 h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                        />
                        {openForm.errors.next_due_at && (
                            <p
                                id={`maintenance-open-next-due-error-${asset.id}`}
                                role="alert"
                                className="mt-1 text-xs font-semibold text-danger"
                            >
                                {openForm.errors.next_due_at}
                            </p>
                        )}
                    </div>
                    <FleetInput
                        label="Remarks / parts needed"
                        value={openForm.data.remarks}
                        error={openForm.errors.remarks}
                        onChange={(v) => openForm.setData('remarks', v)}
                    />
                </form>
            </Modal>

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

            {/* F37 · Complete repair modal (520px) */}
            <Modal
                open={Boolean(completingOrder) && canMaintain}
                onClose={closeCompleteDialog}
                title={
                    completingOrder
                        ? `Complete repair · #WO-${completingOrder.id}`
                        : 'Complete repair'
                }
                description={
                    completingOrder
                        ? `${asset.code} · ${completingOrder.defect}`
                        : undefined
                }
                size="sm"
                closeOnBackdrop={false}
                contentClassName="p-5 sm:p-6"
                footer={
                    <div className="flex w-full flex-col gap-3">
                        <p className="text-xs leading-5 text-ink-soft">
                            The order is marked complete. The unit stays in
                            maintenance until you release it.
                        </p>
                        <div className="flex flex-col-reverse justify-end gap-2 sm:flex-row">
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={closeCompleteDialog}
                                className="whitespace-nowrap"
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                form={`maintenance-complete-form-${asset.id}`}
                                variant="primary"
                                className="whitespace-nowrap"
                                disabled={
                                    completeForm.processing ||
                                    !completeForm.data.work_performed.trim()
                                }
                            >
                                {completeForm.processing
                                    ? 'Recording…'
                                    : 'Record repair completion'}
                            </Button>
                        </div>
                    </div>
                }
            >
                {completingOrder && (
                    <form
                        id={`maintenance-complete-form-${asset.id}`}
                        onSubmit={(e) => submitComplete(e, completingOrder.id)}
                        className="space-y-4"
                        noValidate
                    >
                        <p className="rounded-lg bg-info-soft/60 px-3 py-2 text-xs leading-5 text-info-strong">
                            Record the physical repair first. Post-repair
                            verification happens next, in the Inspections tab.
                        </p>
                        <label className="block text-sm font-medium text-ink">
                            Work performed * (One task per line)
                            <textarea
                                rows={3}
                                data-autofocus
                                value={completeForm.data.work_performed}
                                onChange={(e) =>
                                    completeForm.setData(
                                        'work_performed',
                                        e.target.value,
                                    )
                                }
                                className="mt-1 w-full rounded-lg border border-line-strong bg-surface p-2.5 text-sm text-ink transition-colors focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                        </label>
                        <FleetInput
                            label="Parts used (comma separated)"
                            value={completeForm.data.parts}
                            onChange={(v) => completeForm.setData('parts', v)}
                        />
                        <FleetInput
                            label="Remarks"
                            value={completeForm.data.remarks}
                            onChange={(v) => completeForm.setData('remarks', v)}
                        />
                        <FleetInput
                            label="Completion timestamp (Optional, defaults to now)"
                            value={completeForm.data.completed_at}
                            onChange={(v) =>
                                completeForm.setData('completed_at', v)
                            }
                            placeholder="YYYY-MM-DD HH:MM:SS"
                        />
                        <div>
                            <label
                                htmlFor={`maintenance-complete-next-due-${asset.id}`}
                                className="block text-sm font-medium text-ink"
                            >
                                Next preventive maintenance due (Optional)
                            </label>
                            <input
                                id={`maintenance-complete-next-due-${asset.id}`}
                                type="date"
                                value={completeForm.data.next_due_at}
                                aria-invalid={
                                    completeForm.errors.next_due_at
                                        ? true
                                        : undefined
                                }
                                aria-describedby={
                                    [
                                        hasOverduePmBlocker
                                            ? `maintenance-complete-next-due-hint-${asset.id}`
                                            : null,
                                        completeForm.errors.next_due_at
                                            ? `maintenance-complete-next-due-error-${asset.id}`
                                            : null,
                                    ]
                                        .filter(Boolean)
                                        .join(' ') || undefined
                                }
                                onChange={(e) =>
                                    completeForm.setData(
                                        'next_due_at',
                                        e.target.value,
                                    )
                                }
                                className="mt-1 h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            {hasOverduePmBlocker && (
                                <p
                                    id={`maintenance-complete-next-due-hint-${asset.id}`}
                                    className="mt-1 text-xs text-warning-strong"
                                >
                                    Enter a future preventive maintenance due
                                    date to clear the overdue PM block upon
                                    release.
                                </p>
                            )}
                            {completeForm.errors.next_due_at && (
                                <p
                                    id={`maintenance-complete-next-due-error-${asset.id}`}
                                    role="alert"
                                    className="mt-1 text-xs font-semibold text-danger"
                                >
                                    {completeForm.errors.next_due_at}
                                </p>
                            )}
                        </div>
                        {(completeForm.errors as Record<string, string>)
                            .status && (
                            <p
                                role="alert"
                                className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs font-semibold text-danger-strong"
                            >
                                {
                                    (
                                        completeForm.errors as Record<
                                            string,
                                            string
                                        >
                                    ).status
                                }
                            </p>
                        )}
                        {(completeForm.errors as Record<string, string>)
                            .completed_at && (
                            <p
                                role="alert"
                                className="text-xs font-semibold text-danger"
                            >
                                {
                                    (
                                        completeForm.errors as Record<
                                            string,
                                            string
                                        >
                                    ).completed_at
                                }
                            </p>
                        )}
                        {(completeForm.errors as Record<string, string>)
                            .work_performed && (
                            <p
                                role="alert"
                                className="text-xs font-semibold text-danger"
                            >
                                {
                                    (
                                        completeForm.errors as Record<
                                            string,
                                            string
                                        >
                                    ).work_performed
                                }
                            </p>
                        )}
                    </form>
                )}
            </Modal>

            {/* F38 · Release to service modal (520px) */}
            <Modal
                open={Boolean(releasingOrder) && canMaintain}
                onClose={closeReleaseDialog}
                title={`Release ${asset.code} to service`}
                description={
                    releasingOrder
                        ? `#WO-${releasingOrder.id} · ${releasingOrder.defect} · completed`
                        : undefined
                }
                size="sm"
                closeOnBackdrop={false}
                contentClassName="p-5 sm:p-6"
                footer={
                    <div className="flex w-full flex-col gap-3">
                        <p className="text-xs leading-5 text-ink-soft">
                            The unit becomes Available for dispatch. Without a
                            passed post-repair inspection, only a manager
                            override with a reason can release it.
                        </p>
                        <div className="flex flex-col-reverse justify-end gap-2 sm:flex-row">
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={closeReleaseDialog}
                                className="whitespace-nowrap"
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                form={`maintenance-release-form-${asset.id}`}
                                variant="primary"
                                className="whitespace-nowrap"
                                disabled={releaseForm.processing}
                            >
                                {releaseForm.processing
                                    ? 'Releasing…'
                                    : 'Confirm release'}
                            </Button>
                        </div>
                    </div>
                }
            >
                {releasingOrder && (
                    <form
                        id={`maintenance-release-form-${asset.id}`}
                        onSubmit={(e) => submitRelease(e, releasingOrder.id)}
                        className="space-y-4"
                        noValidate
                    >
                        <div
                            className={cn(
                                'rounded-lg border px-3.5 py-2.5 text-xs leading-5',
                                releasingOrderVerified
                                    ? 'border-line bg-surface-subtle text-ink'
                                    : 'border-warning/30 bg-warning-soft/60 text-warning-strong',
                            )}
                        >
                            <p className="text-[11px] font-bold tracking-[0.06em] uppercase">
                                Before release
                            </p>
                            <p className="mt-1">
                                {releasingOrderVerified
                                    ? 'Passing post-repair verification inspection recorded after repair completion.'
                                    : `Releasing requires a passing safety inspection completed after repair was completed${
                                          releasingOrder.completed_at
                                              ? ` on ${formatDateTime(releasingOrder.completed_at)}`
                                              : ''
                                      }.`}
                            </p>
                        </div>
                        <label className="block text-sm font-medium text-ink">
                            Work performed * (One task per line)
                            <textarea
                                id={`maintenance-release-work-${asset.id}`}
                                rows={3}
                                data-autofocus
                                required
                                value={releaseForm.data.work_performed}
                                aria-invalid={
                                    releaseForm.errors.work_performed
                                        ? true
                                        : undefined
                                }
                                aria-describedby={
                                    releaseForm.errors.work_performed
                                        ? `maintenance-release-work-error-${asset.id}`
                                        : undefined
                                }
                                onChange={(e) =>
                                    releaseForm.setData(
                                        'work_performed',
                                        e.target.value,
                                    )
                                }
                                className="mt-1 w-full rounded-lg border border-line-strong bg-surface p-2.5 text-sm text-ink transition-colors focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                        </label>
                        {releaseForm.errors.work_performed && (
                            <p
                                id={`maintenance-release-work-error-${asset.id}`}
                                role="alert"
                                className="text-xs font-semibold text-danger"
                            >
                                {releaseForm.errors.work_performed}
                            </p>
                        )}
                        <FleetInput
                            label="Parts used (comma separated)"
                            value={releaseForm.data.parts}
                            onChange={(v) => releaseForm.setData('parts', v)}
                        />
                        <div>
                            <label
                                htmlFor={`maintenance-release-next-due-${asset.id}`}
                                className="block text-sm font-medium text-ink"
                            >
                                Next preventive maintenance due (Optional)
                            </label>
                            <input
                                id={`maintenance-release-next-due-${asset.id}`}
                                type="date"
                                value={releaseForm.data.next_due_at}
                                aria-invalid={
                                    releaseForm.errors.next_due_at
                                        ? true
                                        : undefined
                                }
                                aria-describedby={
                                    [
                                        hasOverduePmBlocker
                                            ? `maintenance-release-next-due-hint-${asset.id}`
                                            : null,
                                        releaseForm.errors.next_due_at
                                            ? `maintenance-release-next-due-error-${asset.id}`
                                            : null,
                                    ]
                                        .filter(Boolean)
                                        .join(' ') || undefined
                                }
                                onChange={(e) =>
                                    releaseForm.setData(
                                        'next_due_at',
                                        e.target.value,
                                    )
                                }
                                className="mt-1 h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            {hasOverduePmBlocker && (
                                <p
                                    id={`maintenance-release-next-due-hint-${asset.id}`}
                                    className="mt-1 text-xs text-warning-strong"
                                >
                                    Enter a future preventive maintenance due
                                    date on release to clear the overdue PM
                                    block.
                                </p>
                            )}
                            {releaseForm.errors.next_due_at && (
                                <p
                                    id={`maintenance-release-next-due-error-${asset.id}`}
                                    role="alert"
                                    className="mt-1 text-xs font-semibold text-danger"
                                >
                                    {releaseForm.errors.next_due_at}
                                </p>
                            )}
                        </div>
                        <FleetInput
                            label="Remarks"
                            value={releaseForm.data.remarks}
                            onChange={(v) => releaseForm.setData('remarks', v)}
                        />
                        {((releaseForm.errors as Record<string, string>)
                            .status ||
                            (releaseForm.errors as Record<string, string>)
                                .completed_at ||
                            (releaseForm.errors as Record<string, string>)
                                .inspection) && (
                            <div
                                role="alert"
                                className="space-y-1 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs font-semibold text-danger-strong"
                            >
                                {(releaseForm.errors as Record<string, string>)
                                    .status && (
                                    <p>
                                        {
                                            (
                                                releaseForm.errors as Record<
                                                    string,
                                                    string
                                                >
                                            ).status
                                        }
                                    </p>
                                )}
                                {(releaseForm.errors as Record<string, string>)
                                    .completed_at && (
                                    <p>
                                        {
                                            (
                                                releaseForm.errors as Record<
                                                    string,
                                                    string
                                                >
                                            ).completed_at
                                        }
                                    </p>
                                )}
                                {(releaseForm.errors as Record<string, string>)
                                    .inspection && (
                                    <p>
                                        {
                                            (
                                                releaseForm.errors as Record<
                                                    string,
                                                    string
                                                >
                                            ).inspection
                                        }
                                    </p>
                                )}
                            </div>
                        )}
                    </form>
                )}
            </Modal>
        </div>
    );
}
