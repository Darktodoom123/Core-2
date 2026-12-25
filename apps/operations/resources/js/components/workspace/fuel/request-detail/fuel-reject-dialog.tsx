import { AlertTriangle } from 'lucide-react';
import { DestructiveDialog } from '@/components/ui';
import { cn } from '@/lib/utils';
import { formatLitres } from '../fuel-helpers';
import type { FuelRequestDetailState } from './use-fuel-request-detail';

export function FuelRejectDialog({ state }: { state: FuelRequestDetailState }) {
    const {
        request,
        rejectReason,
        setRejectReason,
        rejectInteracted,
        setRejectError,
        setDismissedRejectServer,
        reasonRef,
        rejectSummaryRef,
        activeDialog,
        rejectServerErrors,
        effectiveRejectReasonError,
        rejectUnmappedErrors,
        isPending,
        rejectFormId,
        reasonId,
        hintId,
        errorId,
        fuelTypeLabel,
        closeDialog,
        submitReject,
    } = state;

    return (
        <DestructiveDialog
            open={activeDialog === 'reject'}
            onClose={closeDialog}
            size="sm"
            title={`Reject ${formatLitres(request.quantity_litres)} ${fuelTypeLabel}?`}
            consequence={`${request.asset?.code ?? 'General request'} · ${request.requester.name}`}
            safeLabel="Cancel"
            confirmLabel={
                isPending('rejected') ? 'Rejecting…' : 'Reject request'
            }
            formId={rejectFormId}
            busy={isPending('rejected')}
        >
            <form
                id={rejectFormId}
                onSubmit={submitReject}
                className="space-y-4"
                noValidate
            >
                {rejectUnmappedErrors.length > 0 && (
                    <div
                        ref={rejectSummaryRef}
                        tabIndex={-1}
                        role="alert"
                        className="rounded-lg border border-danger/40 bg-danger-soft/30 px-3 py-2.5 text-xs text-danger-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    >
                        <div className="flex items-start gap-2">
                            <AlertTriangle
                                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                aria-hidden="true"
                            />
                            <ul className="space-y-0.5">
                                {rejectUnmappedErrors.map((message, index) => (
                                    <li key={`${index}:${message}`}>
                                        {message}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>
                )}

                <div className="space-y-1 rounded-lg border border-danger/30 bg-danger-soft/20 px-3 py-2.5 text-xs text-ink">
                    <p className="font-semibold text-danger-strong">
                        This will
                    </p>
                    <ul className="list-disc space-y-0.5 pl-4 text-ink">
                        <li>
                            Notify {request.requester.name} with this reason
                        </li>
                        <li>
                            Move {request.reference} to Rejected so it cannot be
                            logged
                        </li>
                    </ul>
                </div>

                <div className="space-y-1.5">
                    <label
                        htmlFor={reasonId}
                        className="block text-xs font-medium text-ink"
                    >
                        Reason{' '}
                        <span aria-hidden="true" className="text-danger">
                            *
                        </span>
                    </label>
                    <p id={hintId} className="text-xs text-ink-soft">
                        Explain why this fuel request is being declined.
                    </p>
                    <textarea
                        ref={reasonRef}
                        id={reasonId}
                        name="reason"
                        required
                        rows={3}
                        value={rejectReason}
                        onChange={(event) => {
                            const next = event.target.value;
                            setRejectReason(next);
                            setDismissedRejectServer({
                                source: rejectServerErrors,
                                reason: true,
                            });

                            if (next.trim() !== '') {
                                setRejectError(null);
                            }
                        }}
                        onBlur={() => {
                            if (
                                rejectInteracted &&
                                rejectReason.trim() === ''
                            ) {
                                setRejectError(
                                    'Add a reason so the requester knows why it was declined.',
                                );
                            }
                        }}
                        aria-invalid={
                            effectiveRejectReasonError !== null
                                ? 'true'
                                : 'false'
                        }
                        aria-describedby={
                            effectiveRejectReasonError
                                ? `${hintId} ${errorId}`
                                : hintId
                        }
                        className={cn(
                            'w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink focus-visible:ring-2 focus-visible:outline-hidden',
                            effectiveRejectReasonError
                                ? 'border-danger focus-visible:ring-danger/30'
                                : 'border-line-strong focus-visible:border-focus-ring focus-visible:ring-focus-ring/20',
                        )}
                    />
                    {effectiveRejectReasonError && (
                        <p
                            id={errorId}
                            role="alert"
                            className="flex items-center gap-1 text-xs font-medium text-danger"
                        >
                            <AlertTriangle
                                className="h-3 w-3 shrink-0"
                                aria-hidden="true"
                            />
                            {effectiveRejectReasonError}
                        </p>
                    )}
                </div>
            </form>
        </DestructiveDialog>
    );
}
