import { router, useForm } from '@inertiajs/react';
import { AlertTriangle, CheckCircle } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Button, DestructiveDialog, Modal } from '@/components/ui';
import { normalizeConflicts } from '@/lib/gpt-advice';
import type {
    DispatchJobViewModel,
    GptRecommendationViewModel,
} from '@/types/workspace';

export function AcceptGptModal({
    rec,
    job,
    onClose,
    returnFocusTo,
    focusCancel = false,
}: {
    rec: GptRecommendationViewModel;
    job?: DispatchJobViewModel;
    onClose: () => void;
    returnFocusTo?: HTMLElement | null;
    focusCancel?: boolean;
}) {
    const [processing, setProcessing] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const modalConflicts = normalizeConflicts(rec.conflicts);
    const expectedVersion =
        job?.version ??
        (typeof rec.recommendation?.job_version === 'number'
            ? rec.recommendation.job_version
            : undefined);

    function handleSubmit(e: FormEvent) {
        e.preventDefault();

        setError(null);
        setProcessing(true);

        router.post(
            `/operations/gpt-recommendations/${rec.id}/accept`,
            expectedVersion !== undefined
                ? { expected_version: expectedVersion }
                : {},
            {
                onSuccess: () => onClose(),
                onError: (errors) => setError(Object.values(errors).join(' ')),
                onFinish: () => {
                    setProcessing(false);
                },
            },
        );
    }

    return (
        <Modal
            open
            size="sm"
            onClose={() => {
                if (!processing) {
                    onClose();
                }
            }}
            closeOnEscape={!processing}
            closeOnBackdrop={!processing}
            returnFocusTo={returnFocusTo}
            title={
                <span className="flex items-center gap-3 text-success-strong">
                    <CheckCircle className="h-6 w-6" aria-hidden="true" />
                    Acknowledge advisory
                </span>
            }
            description={`No crew or equipment changes were proposed for Dispatch #${rec.subject_id}. Confirming records your acknowledgement without changing assignments.`}
        >
            <div className="space-y-4">
                {modalConflicts.length > 0 && (
                    <div className="border-warning-subtle flex items-start gap-2 rounded-lg border bg-warning-soft p-3 text-xs text-warning-strong">
                        <AlertTriangle
                            className="mt-0.5 h-4 w-4 shrink-0"
                            aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                            <p className="font-semibold">
                                Review these constraints before continuing
                            </p>
                            <ul className="mt-1 list-disc space-y-1 pl-4 break-words">
                                {modalConflicts.map((conflict, index) => (
                                    <li key={index}>
                                        {typeof conflict === 'string'
                                            ? conflict
                                            : String(
                                                  conflict.reason ??
                                                      conflict.message ??
                                                      'Review this constraint in the advisory.',
                                              )}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>
                )}

                <div className="rounded-lg border border-line bg-surface-subtle p-3 text-xs text-ink-soft">
                    <p>
                        No resource changes proposed. Confirming records your
                        acknowledgement of this advisory.
                    </p>
                </div>

                {error && (
                    <p role="alert" className="text-sm text-danger">
                        {error}
                    </p>
                )}
                <form
                    onSubmit={handleSubmit}
                    className="flex justify-end gap-3 pt-2"
                >
                    <Button
                        type="button"
                        variant="secondary"
                        onClick={onClose}
                        disabled={processing}
                        autoFocus={focusCancel || undefined}
                        data-autofocus={focusCancel ? '' : undefined}
                    >
                        Cancel
                    </Button>
                    <Button
                        type="submit"
                        variant="primary"
                        disabled={processing}
                    >
                        {processing
                            ? 'Saving acknowledgement…'
                            : 'Acknowledge advisory'}
                    </Button>
                </form>
            </div>
        </Modal>
    );
}

export function RejectGptModal({
    rec,
    onClose,
    returnFocusTo,
}: {
    rec: GptRecommendationViewModel;
    onClose: () => void;
    returnFocusTo?: HTMLElement | null;
}) {
    const form = useForm({
        reason: '',
    });

    function handleSubmit(e: FormEvent) {
        e.preventDefault();

        form.post(`/operations/gpt-recommendations/${rec.id}/reject`, {
            onSuccess: () => onClose(),
        });
    }

    return (
        <DestructiveDialog
            open
            size="md"
            onClose={() => {
                if (!form.processing) {
                    onClose();
                }
            }}
            returnFocusTo={returnFocusTo}
            title="Reject proposal"
            consequence={`Marks Recommendation #${rec.id} as rejected and records an audit event. No dispatch data changes.`}
            confirmLabel={form.processing ? 'Rejecting…' : 'Reject proposal'}
            safeLabel="Keep proposal"
            formId="reject-gpt-proposal-form"
            busy={form.processing}
        >
            <form
                id="reject-gpt-proposal-form"
                onSubmit={handleSubmit}
                className="space-y-4"
            >
                <div>
                    <label
                        htmlFor="reject-gpt-reason"
                        className="mb-1 block text-xs font-semibold text-ink"
                    >
                        Rejection reason (optional)
                    </label>
                    <input
                        id="reject-gpt-reason"
                        type="text"
                        className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                        placeholder="e.g. Driver requested off shift / Site requires 80T crane instead"
                        value={form.data.reason}
                        onChange={(e) => form.setData('reason', e.target.value)}
                    />
                    {form.errors.reason && (
                        <p className="mt-1 text-xs text-danger">
                            {form.errors.reason}
                        </p>
                    )}
                </div>
            </form>
        </DestructiveDialog>
    );
}
