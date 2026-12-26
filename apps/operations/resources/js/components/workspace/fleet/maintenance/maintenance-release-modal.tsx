import { Button, Modal } from '@/components/ui';
import { FleetInput } from '@/components/workspace/fleet/fleet-input';
import { formatDateTime } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type { FleetMaintenanceState } from './use-fleet-maintenance';

export function MaintenanceReleaseModal({
    state,
}: {
    state: FleetMaintenanceState;
}) {
    // Split out of FleetMaintenanceSection, which React Compiler cannot compile (logical/ternary test blocks), so this code has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const {
        asset,
        canMaintain,
        releaseForm,
        submitRelease,
        hasOverduePmBlocker,
        releasingOrder,
        releasingOrderVerified,
        closeReleaseDialog,
    } = state;

    return (
        <>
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
                            passed post-repair inspection, use “Release without
                            post-repair inspection” in the unit’s More actions
                            menu, which records your reason.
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
                            error={releaseForm.errors.parts}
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
                            error={releaseForm.errors.remarks}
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
        </>
    );
}
