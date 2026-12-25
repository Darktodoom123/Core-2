import { Button, Modal } from '@/components/ui';
import { FleetInput } from '@/components/workspace/fleet/fleet-input';
import type { FleetMaintenanceState } from './use-fleet-maintenance';

export function MaintenanceOpenOrderModal({
    state,
}: {
    state: FleetMaintenanceState;
}) {
    // Split out of FleetMaintenanceSection, which React Compiler cannot compile (logical/ternary test blocks), so this code has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const {
        asset,
        canMaintain,
        showOpenForm,
        openForm,
        submitOpen,
        closeWorkOrderDialog,
    } = state;

    return (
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
                        Capture the defect clearly so the repair, inspection,
                        and release trail can be verified later.
                    </p>
                </div>
                <div
                    role="note"
                    className="rounded-lg bg-warning-soft p-3.5 text-sm leading-5 text-warning-strong"
                >
                    A dispatch-blocking order prevents assignment or activation
                    until repair completion, a passing post-repair inspection,
                    and release are all recorded.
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
                            The asset cannot be assigned or activated until the
                            order is released.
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
    );
}
