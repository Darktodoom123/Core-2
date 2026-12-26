import { useForm } from '@inertiajs/react';
import { ShieldAlert, Wrench, X } from 'lucide-react';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { Button, Modal } from '@/components/ui';
import { cn } from '@/lib/utils';
import type { AssetViewModel } from '@/types/workspace';

interface SafetyLockoutBannerProps {
    lockout: AssetViewModel['lockout'];
    assetId?: number;
    assetCode: string;
    canMaintain?: boolean;
    maintenanceWorkOrders?: AssetViewModel['maintenance_work_orders'];
    onClearSuccess?: () => void;
    className?: string;
}

const DEFAULT_WORK_PERFORMED = 'Defect inspected and safety clearance verified';

export function SafetyLockoutBanner({
    lockout,
    assetCode,
    canMaintain = true,
    maintenanceWorkOrders = [],
    onClearSuccess,
    className,
}: SafetyLockoutBannerProps) {
    const [showClearModal, setShowClearModal] = useState(false);
    const [workPerformedText, setWorkPerformedText] = useState(
        DEFAULT_WORK_PERFORMED,
    );

    // Find the active blocking work order if present, or fallback to lockout payload
    const activeBlockingOrder = maintenanceWorkOrders.find(
        (o) => o.dispatch_blocking && !o.released_at,
    );
    const workOrderId =
        activeBlockingOrder?.id ?? lockout?.blocking_work_order_id ?? null;

    const form = useForm({
        work_performed: [DEFAULT_WORK_PERFORMED],
        parts: [] as string[],
        remarks: '',
        managerial_override: true,
        override_reason: '',
    });

    if (!lockout?.is_locked_out) {
        return null;
    }

    const canOverrideLockout = Boolean(
        canMaintain && lockout.can_override && workOrderId,
    );

    const formErrors = form.errors as Record<string, string | undefined>;
    const bannerErrors = [
        formErrors.inspection,
        formErrors.completed_at,
        formErrors.status,
        formErrors.error,
    ].filter((message): message is string => Boolean(message));

    const handleSubmitRelease = (e: FormEvent) => {
        e.preventDefault();

        if (!workOrderId || !canOverrideLockout) {
            setShowClearModal(false);

            return;
        }

        const workPerformedLines = workPerformedText
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean);

        if (
            form.data.managerial_override &&
            !form.data.override_reason.trim()
        ) {
            form.setError(
                'override_reason',
                'Managerial justification is required when overriding safety clearance.',
            );

            return;
        }

        if (workPerformedLines.length === 0) {
            form.setError(
                'work_performed',
                'At least one remediation action or inspection detail is required.',
            );

            return;
        }

        form.setData('work_performed', workPerformedLines);
        form.transform((data) => ({
            ...data,
            work_performed: workPerformedLines,
        }));

        form.post(`/operations/maintenance/${workOrderId}/release`, {
            preserveScroll: true,
            preserveState: true,
            onSuccess: () => {
                setShowClearModal(false);
                setWorkPerformedText(DEFAULT_WORK_PERFORMED);
                form.reset();
                onClearSuccess?.();
            },
        });
    };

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
                            <ShieldAlert className="h-5 w-5" />
                        </div>
                        <div>
                            <div className="flex items-center gap-2">
                                <h4 className="text-xs font-semibold text-danger-strong">
                                    Dispatch safety lockout active
                                </h4>
                                <span className="rounded bg-danger-strong px-1.5 py-0.5 text-[10px] font-semibold text-surface">
                                    Unavailable
                                </span>
                            </div>
                            <p className="mt-1 text-xs font-medium text-ink">
                                {lockout.lockout_reason ||
                                    'Equipment is locked out following critical DVIR safety defects or an active maintenance order.'}
                            </p>
                            <p className="mt-0.5 text-[11px] text-ink-soft">
                                This asset is restricted from dispatch
                                assignments until safety clearance and
                                verification sign-off is completed.
                            </p>
                        </div>
                    </div>

                    {canOverrideLockout && (
                        <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            onClick={() => setShowClearModal(true)}
                            className="shrink-0"
                        >
                            <Wrench className="mr-1.5 h-3.5 w-3.5" />
                            Resolve &amp; Clear Lockout
                        </Button>
                    )}
                </div>
            </div>

            {/* Resolve Lockout Modal */}
            <Modal
                open={Boolean(showClearModal && canOverrideLockout)}
                onClose={() => setShowClearModal(false)}
                showCloseButton={false}
                size="md"
                closeOnBackdrop={!form.processing}
                closeOnEscape={!form.processing}
                contentClassName="p-6"
            >
                <div className="flex items-center justify-between border-b border-line pb-4">
                    <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-warning-soft text-warning-strong">
                            <Wrench className="h-6 w-6" />
                        </div>
                        <div>
                            <h3
                                id="clear-lockout-title"
                                className="text-base font-bold text-ink"
                            >
                                Safety Lockout Resolution
                            </h3>
                            <p className="text-xs text-ink-soft tabular-nums">
                                Asset:{' '}
                                <strong className="text-ink">
                                    {assetCode}
                                </strong>{' '}
                                · Work Order #{workOrderId}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        aria-label="Close safety lockout dialog"
                        onClick={() => setShowClearModal(false)}
                        className="rounded-lg p-1.5 text-ink-soft hover:bg-surface-subtle hover:text-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                    >
                        <X className="h-5 w-5" />
                    </button>
                </div>

                <form
                    onSubmit={handleSubmitRelease}
                    className="mt-4 space-y-4"
                    noValidate
                >
                    {bannerErrors.length > 0 && (
                        <div
                            className="space-y-1 rounded-lg border border-danger/30 bg-danger-soft p-2.5 text-xs font-semibold text-danger-strong"
                            role="alert"
                        >
                            {bannerErrors.map((message, index) => (
                                <p key={`${index}-${message}`}>{message}</p>
                            ))}
                        </div>
                    )}

                    <div>
                        <label className="block text-xs font-semibold text-ink">
                            Defect Description
                        </label>
                        <div className="mt-1 max-h-24 overflow-y-auto rounded-lg border border-line bg-surface-subtle p-2.5 font-mono text-[11px] whitespace-pre-wrap text-ink-soft">
                            {activeBlockingOrder?.defect ||
                                lockout.lockout_reason ||
                                'Safety defect clearance required'}
                        </div>
                    </div>

                    <div>
                        <label
                            htmlFor="work-performed-input"
                            className="block text-xs font-semibold text-ink"
                        >
                            Work Performed / Remediation Taken *
                        </label>
                        <textarea
                            id="work-performed-input"
                            required
                            rows={3}
                            value={workPerformedText}
                            aria-invalid={
                                form.errors.work_performed ? true : undefined
                            }
                            aria-describedby={
                                form.errors.work_performed
                                    ? 'work-performed-error'
                                    : undefined
                            }
                            onChange={(e) => {
                                const nextText = e.target.value;
                                setWorkPerformedText(nextText);
                                form.setData(
                                    'work_performed',
                                    nextText
                                        .split('\n')
                                        .map((line) => line.trim())
                                        .filter(Boolean),
                                );
                            }}
                            placeholder="List mechanical repairs, component replacements, hydraulic adjustments, or safety tests conducted…"
                            className="mt-1 w-full rounded-lg border border-line bg-surface p-2.5 text-xs text-ink placeholder:text-ink-soft focus:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                        />
                        {form.errors.work_performed && (
                            <p
                                id="work-performed-error"
                                role="alert"
                                className="mt-1 text-xs text-danger"
                            >
                                {form.errors.work_performed}
                            </p>
                        )}
                    </div>

                    <div className="rounded-lg border border-line bg-surface-subtle p-3">
                        <label className="flex cursor-pointer items-start gap-2.5">
                            <input
                                type="checkbox"
                                checked={form.data.managerial_override}
                                onChange={(e) =>
                                    form.setData(
                                        'managerial_override',
                                        e.target.checked,
                                    )
                                }
                                className="mt-0.5 rounded border-line text-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <div>
                                <span className="text-xs font-semibold text-ink">
                                    Managerial Safety Clearance Override
                                </span>
                                <p className="text-[11px] leading-relaxed text-ink-soft">
                                    Authorize return to service without awaiting
                                    a passing post-repair workshop inspection.
                                    Audit trail will log your user ID as
                                    certifying verifier.
                                </p>
                            </div>
                        </label>

                        {form.data.managerial_override && (
                            <div className="mt-3">
                                <label
                                    htmlFor="override-reason-input"
                                    className="block text-xs font-semibold text-ink"
                                >
                                    Managerial Justification / Sign-off Remarks
                                    *
                                </label>
                                <input
                                    id="override-reason-input"
                                    type="text"
                                    required
                                    value={form.data.override_reason}
                                    aria-invalid={
                                        form.errors.override_reason
                                            ? true
                                            : undefined
                                    }
                                    aria-describedby={
                                        form.errors.override_reason
                                            ? 'override-reason-error'
                                            : undefined
                                    }
                                    onChange={(e) =>
                                        form.setData(
                                            'override_reason',
                                            e.target.value,
                                        )
                                    }
                                    placeholder="e.g. Visual re-inspection verified; hydraulics holding pressure at 250 bar"
                                    className="mt-1 w-full rounded-lg border border-line bg-surface p-2 text-xs text-ink focus:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                />
                                {form.errors.override_reason && (
                                    <p
                                        id="override-reason-error"
                                        role="alert"
                                        className="mt-1 text-xs text-danger"
                                    >
                                        {form.errors.override_reason}
                                    </p>
                                )}
                            </div>
                        )}
                    </div>

                    <div className="flex justify-end gap-2 border-t border-line pt-4">
                        <Button
                            variant="secondary"
                            type="button"
                            autoFocus
                            onClick={() => setShowClearModal(false)}
                            disabled={form.processing}
                        >
                            Cancel
                        </Button>
                        <Button
                            variant="primary"
                            type="submit"
                            disabled={form.processing}
                        >
                            {form.processing
                                ? 'Clearing Lockout…'
                                : 'Sign Off & Return to Service'}
                        </Button>
                    </div>
                </form>
            </Modal>
        </>
    );
}
