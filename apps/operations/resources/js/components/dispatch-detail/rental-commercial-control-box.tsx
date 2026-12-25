import { router, usePage } from '@inertiajs/react';
import { AlertTriangle } from 'lucide-react';
import React, { useId, useState } from 'react';
import { Button, Modal } from '@/components/ui';
import type { DispatchDetailPageProps } from '@/types/workspace';
import type { RentalConditionValue } from './field-execution-workspace.parts';

export function RentalCommercialControlBox({
    control,
    evidence,
}: {
    control: NonNullable<
        NonNullable<DispatchDetailPageProps['execution']>['rental_control']
    >;
    evidence: NonNullable<
        NonNullable<DispatchDetailPageProps['execution']>['handoff_evidence']
    > | null;
}) {
    const pageErrors = (usePage().props.errors ?? {}) as Record<
        string,
        string | undefined
    >;
    const [actionPending, setActionPending] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const [officeActionOpen, setOfficeActionOpen] = useState<
        'checkout' | 'return' | null
    >(null);
    const [condition, setCondition] = useState<RentalConditionValue>('good');
    const [damageNotes, setDamageNotes] = useState('');
    const [cancelOpen, setCancelOpen] = useState(false);
    const [cancelReason, setCancelReason] = useState('');
    const [cancelError, setCancelError] = useState<string | null>(null);
    const conditionId = useId();
    const conditionErrorId = useId();
    const notesId = useId();
    const cancelReasonId = useId();
    const cancelErrorId = useId();
    const cancelTextareaRef = React.useRef<HTMLTextAreaElement | null>(null);

    const statusError = pageErrors.status ?? null;
    const conditionError =
        pageErrors.condition ?? pageErrors['condition.0'] ?? null;
    const notesError = pageErrors.damage_notes ?? pageErrors.notes ?? null;
    const reasonError = cancelError ?? pageErrors.reason ?? null;
    const bannerError =
        statusError ?? conditionError ?? notesError ?? actionError;

    const submitAuthoritativeAction = (
        action: 'checkout' | 'return',
        payload: {
            condition: string[];
            notes?: string;
            damage_notes?: string;
        },
    ) => {
        setActionPending(true);
        setActionError(null);
        const url =
            action === 'checkout'
                ? `/operations/rental-reservations/${control.reservation_id}/checkout`
                : `/operations/rental-reservations/${control.reservation_id}/return`;

        router.post(url, payload, {
            preserveScroll: true,
            onSuccess: () => {
                setOfficeActionOpen(null);
                setDamageNotes('');
                setCondition('good');
            },
            onError: (errors) => {
                const first =
                    errors.status ??
                    errors.condition ??
                    errors['condition.0'] ??
                    Object.values(errors)[0];
                setActionError(
                    typeof first === 'string' && first.trim() !== ''
                        ? first
                        : `Could not process rental ${action}. Review the rental state and try again.`,
                );
            },
            onFinish: () => setActionPending(false),
        });
    };

    const handleAuthoritativeCheckout = () => {
        submitAuthoritativeAction('checkout', {
            condition: [evidence?.condition_assessment || 'good'],
            notes: evidence?.condition_notes || undefined,
            damage_notes: evidence?.damage_notes || undefined,
        });
    };

    const handleAuthoritativeReturnFromEvidence = () => {
        submitAuthoritativeAction('return', {
            condition: [
                evidence?.damage_noted
                    ? 'damaged'
                    : evidence?.condition_assessment || 'good',
            ],
            notes: evidence?.condition_notes || undefined,
            damage_notes: evidence?.damage_notes || undefined,
        });
    };

    const handleOfficeActionSubmit = (event: React.FormEvent) => {
        event.preventDefault();

        if (!officeActionOpen) {
            return;
        }

        submitAuthoritativeAction(officeActionOpen, {
            condition: [condition],
            damage_notes: damageNotes.trim() || undefined,
        });
    };

    const handleCancelSubmit = (event: React.FormEvent) => {
        event.preventDefault();

        if (actionPending) {
            return;
        }

        const trimmed = cancelReason.trim();

        if (trimmed === '') {
            setCancelError('Enter a reason before cancelling this rental.');
            cancelTextareaRef.current?.focus();

            return;
        }

        setActionPending(true);
        setCancelError(null);
        router.post(
            `/operations/rental-reservations/${control.reservation_id}/cancel`,
            { reason: trimmed },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setCancelOpen(false);
                    setCancelReason('');
                    setCancelError(null);
                },
                onError: (errors) => {
                    const first =
                        errors.reason ??
                        errors.status ??
                        Object.values(errors).find(Boolean);
                    setCancelError(
                        typeof first === 'string' && first.trim() !== ''
                            ? first
                            : 'Could not cancel this rental reservation.',
                    );
                    cancelTextareaRef.current?.focus();
                },
                onFinish: () => setActionPending(false),
            },
        );
    };

    return (
        <div className="space-y-3 rounded-lg border border-line bg-surface-subtle p-3 sm:p-4">
            {bannerError && (
                <div
                    role="alert"
                    aria-live="assertive"
                    className="flex items-start gap-2 rounded-md border border-danger/40 bg-danger-soft px-3 py-2 text-xs font-medium text-danger-strong"
                >
                    <AlertTriangle
                        className="mt-0.5 size-4 shrink-0"
                        aria-hidden="true"
                    />
                    <span>{bannerError}</span>
                </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="max-w-xl text-xs">
                    <p className="font-semibold text-ink">
                        Commercial Order State &amp; Managerial Control
                    </p>
                    <p className="mt-0.5 text-ink-soft">
                        Operator mobile submission marks the dispatch attempt
                        completed. Official commercial status remains{' '}
                        <span className="font-medium text-ink">
                            {control.status_label}
                        </span>{' '}
                        until processed by an authorized operations desk
                        manager.
                    </p>
                </div>

                <div className="flex flex-wrap gap-2">
                    {control.can_checkout && control.has_checkout_evidence && (
                        <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            disabled={actionPending}
                            onClick={handleAuthoritativeCheckout}
                        >
                            {actionPending
                                ? 'Processing…'
                                : 'Process authoritative checkout'}
                        </Button>
                    )}
                    {control.can_checkout && !control.has_checkout_evidence && (
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={actionPending}
                            aria-expanded={officeActionOpen === 'checkout'}
                            onClick={() => {
                                setActionError(null);
                                setCondition('good');
                                setDamageNotes('');
                                setOfficeActionOpen((current) =>
                                    current === 'checkout' ? null : 'checkout',
                                );
                            }}
                        >
                            {officeActionOpen === 'checkout'
                                ? 'Close office checkout'
                                : 'Record office checkout…'}
                        </Button>
                    )}
                    {control.can_return && control.has_return_evidence && (
                        <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            disabled={actionPending}
                            onClick={handleAuthoritativeReturnFromEvidence}
                        >
                            {actionPending
                                ? 'Processing…'
                                : 'Process authoritative return'}
                        </Button>
                    )}
                    {control.can_return && !control.has_return_evidence && (
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={actionPending}
                            aria-expanded={officeActionOpen === 'return'}
                            onClick={() => {
                                setActionError(null);
                                setCondition('good');
                                setDamageNotes('');
                                setOfficeActionOpen((current) =>
                                    current === 'return' ? null : 'return',
                                );
                            }}
                        >
                            {officeActionOpen === 'return'
                                ? 'Close office return'
                                : 'Record office return…'}
                        </Button>
                    )}
                    {control.can_cancel && (
                        <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            disabled={actionPending}
                            onClick={() => {
                                setCancelReason('');
                                setCancelError(null);
                                setCancelOpen(true);
                            }}
                        >
                            Cancel rental…
                        </Button>
                    )}
                </div>
            </div>

            {officeActionOpen && (
                <form
                    onSubmit={handleOfficeActionSubmit}
                    noValidate
                    aria-busy={actionPending}
                    className="space-y-3 border-t border-line pt-3"
                >
                    <p className="text-xs text-ink-soft">
                        {officeActionOpen === 'checkout'
                            ? 'No field checkout inspection has been submitted yet. Record the equipment condition for office checkout.'
                            : "No field return inspection has been submitted yet. Record the equipment's return condition separately from the earlier checkout evidence."}
                    </p>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                            <label
                                htmlFor={conditionId}
                                className="block text-xs font-semibold text-ink"
                            >
                                {officeActionOpen === 'checkout'
                                    ? 'Checkout condition'
                                    : 'Return condition'}
                            </label>
                            <select
                                id={conditionId}
                                value={condition}
                                onChange={(e) =>
                                    setCondition(
                                        e.target.value as RentalConditionValue,
                                    )
                                }
                                aria-invalid={
                                    conditionError ? 'true' : undefined
                                }
                                aria-describedby={
                                    conditionError
                                        ? conditionErrorId
                                        : undefined
                                }
                                className="mt-1 block h-9 w-full rounded-md border border-border-control bg-surface px-2.5 text-xs text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                            >
                                <option value="good">Good</option>
                                <option value="fair">Fair</option>
                                <option value="poor">Poor</option>
                                <option value="damaged">Damaged</option>
                            </select>
                            {conditionError && (
                                <p
                                    id={conditionErrorId}
                                    role="alert"
                                    className="mt-1 text-xs font-medium text-danger"
                                >
                                    {conditionError}
                                </p>
                            )}
                        </div>
                        <div>
                            <label
                                htmlFor={notesId}
                                className="block text-xs font-semibold text-ink"
                            >
                                {officeActionOpen === 'checkout'
                                    ? 'Checkout / damage notes (optional)'
                                    : 'Return / damage notes (optional)'}
                            </label>
                            <textarea
                                id={notesId}
                                rows={2}
                                value={damageNotes}
                                onChange={(e) => setDamageNotes(e.target.value)}
                                placeholder={
                                    officeActionOpen === 'checkout'
                                        ? 'Record checkout inspection findings or notes…'
                                        : 'Record return inspection findings or new damage…'
                                }
                                className="mt-1 block w-full rounded-md border border-border-control bg-surface px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                            />
                        </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <Button
                            type="submit"
                            variant="primary"
                            size="sm"
                            disabled={actionPending}
                        >
                            {actionPending
                                ? 'Processing…'
                                : officeActionOpen === 'checkout'
                                  ? 'Confirm office checkout'
                                  : 'Confirm office return'}
                        </Button>
                        <Button
                            type="button"
                            variant="quiet"
                            size="sm"
                            disabled={actionPending}
                            onClick={() => setOfficeActionOpen(null)}
                        >
                            Cancel
                        </Button>
                    </div>
                </form>
            )}

            <Modal
                open={cancelOpen}
                onClose={() => {
                    if (!actionPending) {
                        setCancelOpen(false);
                    }
                }}
                title={`Cancel rental ${control.reference}?`}
                description="Cancels this rental reservation and records your reason in the audit trail."
                size="sm"
                closeOnBackdrop={!actionPending}
                closeOnEscape={!actionPending}
                footer={
                    <div className="flex w-full justify-end gap-2">
                        <Button
                            type="button"
                            variant="secondary"
                            disabled={actionPending}
                            onClick={() => setCancelOpen(false)}
                        >
                            Keep rental
                        </Button>
                        <Button
                            type="submit"
                            form={`cancel-rental-form-${control.reservation_id}`}
                            variant="danger"
                            disabled={actionPending}
                        >
                            {actionPending ? 'Cancelling…' : 'Cancel rental'}
                        </Button>
                    </div>
                }
            >
                <form
                    id={`cancel-rental-form-${control.reservation_id}`}
                    onSubmit={handleCancelSubmit}
                    noValidate
                    className="space-y-2"
                >
                    <label
                        htmlFor={cancelReasonId}
                        className="block text-xs font-semibold text-ink"
                    >
                        Cancellation reason (required)
                    </label>
                    <textarea
                        ref={cancelTextareaRef}
                        id={cancelReasonId}
                        name="reason"
                        rows={3}
                        required
                        maxLength={2000}
                        value={cancelReason}
                        aria-invalid={reasonError ? 'true' : undefined}
                        aria-describedby={
                            reasonError ? cancelErrorId : undefined
                        }
                        onChange={(e) => {
                            setCancelReason(e.target.value);

                            if (cancelError) {
                                setCancelError(null);
                            }
                        }}
                        placeholder="State why this rental reservation is being cancelled…"
                        className="w-full rounded-lg border border-border-control bg-surface p-2.5 text-sm text-ink placeholder:text-ink-soft focus-visible:border-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    />
                    {reasonError && (
                        <p
                            id={cancelErrorId}
                            role="alert"
                            className="text-xs font-medium text-danger"
                        >
                            {reasonError}
                        </p>
                    )}
                </form>
            </Modal>
        </div>
    );
}
