import { Button, Modal } from '@/components/ui';
import { FleetInput } from '@/components/workspace/fleet/fleet-input';
import type { FleetMaintenanceState } from './use-fleet-maintenance';

export function MaintenanceCompleteModal({
    state,
}: {
    state: FleetMaintenanceState;
}) {
    // Split out of FleetMaintenanceSection, which React Compiler cannot compile (logical/ternary test blocks), so this code has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const {
        asset,
        canMaintain,
        completeForm,
        submitComplete,
        hasOverduePmBlocker,
        completingOrder,
        closeCompleteDialog,
    } = state;

    return (
        <>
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
        </>
    );
}
