import { router } from '@inertiajs/react';
import { CalendarDays, CheckCircle2, X } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Button, DataPair, EmptyState, Modal, Panel } from '@/components/ui';
import { humanize } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    RentalDispatchHandoffViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

export function RentalIntakeSection({
    rentalHandoffs,
    capabilities,
    focusedHandoffId,
    onShowAll,
    onClose,
}: {
    rentalHandoffs: RentalDispatchHandoffViewModel[];
    capabilities: WorkspaceCapabilities;
    focusedHandoffId: number | null;
    onShowAll: () => void;
    onClose: () => void;
}) {
    const focusedHandoff = rentalHandoffs.find(
        (handoff) => handoff.id === focusedHandoffId,
    );
    const visibleHandoffs =
        focusedHandoffId === null
            ? rentalHandoffs
            : focusedHandoff
              ? [focusedHandoff]
              : [];
    const [pendingHandoffId, setPendingHandoffId] = useState<number | null>(
        null,
    );
    const [cancelTarget, setCancelTarget] =
        useState<RentalDispatchHandoffViewModel | null>(null);
    const [cancelReason, setCancelReason] = useState('');
    const [cancelError, setCancelError] = useState<string | null>(null);
    const [cancelling, setCancelling] = useState(false);
    const cancelReasonId = useId();
    const cancelErrorId = useId();
    const cancelTextareaRef = useRef<HTMLTextAreaElement | null>(null);

    const convertRental = (reservationId: number) => {
        setPendingHandoffId(reservationId);
        router.post(
            `/operations/rental-reservations/${reservationId}/dispatch`,
            {},
            {
                preserveScroll: true,
                onFinish: () => setPendingHandoffId(null),
            },
        );
    };

    const submitCancelRental = (event: FormEvent) => {
        event.preventDefault();

        if (!cancelTarget || cancelling) {
            return;
        }

        const trimmed = cancelReason.trim();

        if (trimmed === '') {
            setCancelError('Enter a reason before cancelling this rental.');
            cancelTextareaRef.current?.focus();

            return;
        }

        setCancelling(true);
        setCancelError(null);
        router.post(
            `/operations/rental-reservations/${cancelTarget.id}/cancel`,
            { reason: trimmed },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setCancelTarget(null);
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
                onFinish: () => setCancelling(false),
            },
        );
    };

    return (
        <Panel className="mt-4 p-4 md:p-6">
            <div className="flex flex-col gap-3 border-b border-line pb-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-semibold text-warning-strong">
                            Rental
                        </span>
                    </div>
                    <h3 className="mt-2 text-lg font-semibold text-ink">
                        Rentals waiting for delivery
                    </h3>
                    <p className="mt-1 max-w-3xl text-sm leading-6 text-ink-soft">
                        Reserved equipment that needs to be delivered. Creating
                        a dispatch copies the rental dates, equipment and
                        operator needs.
                    </p>
                </div>
                <Button
                    size="icon"
                    variant="quiet"
                    onClick={onClose}
                    aria-label="Close rental intake"
                >
                    <X className="h-4 w-4" aria-hidden="true" />
                </Button>
            </div>

            {focusedHandoffId !== null && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-info-strong/30 bg-info-soft p-3 text-sm text-ink">
                    <span>
                        {focusedHandoff
                            ? `Showing rental ${focusedHandoff.reference}`
                            : 'This rental is no longer in the list. Refresh the page first.'}
                    </span>
                    <Button size="sm" variant="secondary" onClick={onShowAll}>
                        Show all rentals
                    </Button>
                </div>
            )}

            {visibleHandoffs.length === 0 ? (
                <EmptyState
                    compact
                    icon={CalendarDays}
                    title={
                        focusedHandoffId === null
                            ? 'No rentals waiting for delivery'
                            : 'This rental is unavailable'
                    }
                    message={
                        focusedHandoffId === null
                            ? 'Every rental that needs delivery already has a dispatch.'
                            : 'Refresh the page or show all rentals.'
                    }
                />
            ) : (
                <div className="mt-4 grid gap-4 lg:grid-cols-2">
                    {visibleHandoffs.map((handoff) => {
                        const isPending = pendingHandoffId === handoff.id;

                        return (
                            <div
                                key={handoff.id}
                                className="rounded-lg border border-line bg-surface p-4 transition-all hover:border-warning-strong/50"
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <span className="text-sm font-bold text-ink">
                                                {handoff.reference}
                                            </span>
                                            <span className="rounded-full bg-warning-soft px-2 py-0.5 text-[10px] font-semibold text-warning-strong">
                                                Rental delivery
                                            </span>
                                        </div>
                                        <p className="mt-0.5 text-xs text-ink-soft">
                                            {handoff.client.company_name}
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        {handoff.has_evidence && (
                                            <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-subtle px-2 py-0.5 text-[10px] font-semibold text-success-strong">
                                                <CheckCircle2
                                                    className="size-3"
                                                    aria-hidden="true"
                                                />
                                                Evidence recorded
                                            </span>
                                        )}
                                        <span className="inline-flex items-center rounded-full bg-surface-subtle px-2 py-0.5 text-xs font-medium text-ink-soft">
                                            {handoff.status.label}
                                        </span>
                                    </div>
                                </div>

                                <dl className="mt-3 divide-y divide-line text-xs">
                                    <DataPair
                                        label="Rental period"
                                        value={`${handoff.start_date || 'TBD'} → ${handoff.end_date || 'TBD'}`}
                                    />
                                    <DataPair
                                        label="Delivery location"
                                        value={
                                            handoff.location ||
                                            'Site address pending'
                                        }
                                    />
                                    <DataPair
                                        label="Delivery type"
                                        value={humanize(
                                            handoff.fulfillment_mode,
                                        )}
                                    />
                                </dl>

                                <div className="mt-3 rounded-lg border border-line bg-surface-subtle p-2.5 text-xs">
                                    <p className="text-[10px] font-semibold text-ink-soft uppercase">
                                        Before release
                                    </p>
                                    <ul className="mt-1 list-disc space-y-1 pl-4 text-ink-soft">
                                        <li>Pre-operation inspection passed</li>
                                        <li>
                                            Needs a dedicated crane operator
                                        </li>
                                    </ul>
                                </div>

                                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                                    <span className="text-xs text-ink-soft">
                                        {handoff.ready
                                            ? 'Ready for dispatch'
                                            : 'Reservation confirmed'}
                                    </span>
                                    <div className="flex flex-wrap items-center gap-2">
                                        {handoff.can_cancel && (
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="danger"
                                                aria-label={`Cancel rental ${handoff.reference}`}
                                                disabled={
                                                    isPending || cancelling
                                                }
                                                onClick={() => {
                                                    setCancelReason('');
                                                    setCancelError(null);
                                                    setCancelTarget(handoff);
                                                }}
                                            >
                                                Cancel rental…
                                            </Button>
                                        )}
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="primary"
                                            onClick={() =>
                                                convertRental(handoff.id)
                                            }
                                            disabled={
                                                isPending ||
                                                !capabilities.create_rental_dispatch
                                            }
                                        >
                                            {isPending
                                                ? 'Converting…'
                                                : 'Create rental dispatch'}
                                        </Button>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {cancelTarget && (
                <Modal
                    open
                    onClose={() => {
                        if (!cancelling) {
                            setCancelTarget(null);
                        }
                    }}
                    title={`Cancel rental ${cancelTarget.reference}?`}
                    description="Cancels this rental reservation and records your reason in the audit trail."
                    size="sm"
                    closeOnBackdrop={!cancelling}
                    closeOnEscape={!cancelling}
                    footer={
                        <div className="flex w-full justify-end gap-2">
                            <Button
                                type="button"
                                variant="secondary"
                                disabled={cancelling}
                                onClick={() => setCancelTarget(null)}
                            >
                                Keep rental
                            </Button>
                            <Button
                                type="submit"
                                form={`intake-cancel-rental-${cancelTarget.id}`}
                                variant="danger"
                                disabled={cancelling}
                            >
                                {cancelling ? 'Cancelling…' : 'Cancel rental'}
                            </Button>
                        </div>
                    }
                >
                    <form
                        id={`intake-cancel-rental-${cancelTarget.id}`}
                        onSubmit={submitCancelRental}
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
                            aria-invalid={cancelError ? 'true' : undefined}
                            aria-describedby={
                                cancelError ? cancelErrorId : undefined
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
                        {cancelError && (
                            <p
                                id={cancelErrorId}
                                role="alert"
                                className="text-xs font-medium text-danger"
                            >
                                {cancelError}
                            </p>
                        )}
                    </form>
                </Modal>
            )}
        </Panel>
    );
}

export function SelectField({
    id,
    label,
    value,
    error,
    onChange,
    children,
    className,
    required,
}: {
    id: string;
    label: string;
    value: string;
    error?: string;
    onChange: (value: string) => void;
    children: ReactNode;
    className?: string;
    required?: boolean;
}) {
    const errorId = `${id}-error`;

    return (
        <label className={cn('text-sm font-medium text-ink', className)}>
            {label}
            {required && <span className="ml-1 text-danger">*</span>}
            <select
                id={id}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                aria-invalid={error ? 'true' : undefined}
                aria-describedby={error ? errorId : undefined}
                className={cn(
                    'mt-1 h-11 w-full rounded-lg border bg-surface px-3 text-sm transition-colors focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden',
                    error
                        ? 'border-danger'
                        : 'border-line-strong hover:border-ink-soft',
                )}
                required={required}
            >
                {children}
            </select>
            <FieldError id={errorId} error={error} />
        </label>
    );
}

function FieldError({ id, error }: { id: string; error?: string }) {
    if (!error) {
        return null;
    }

    return (
        <span
            id={id}
            role="alert"
            aria-live="assertive"
            aria-atomic="true"
            className="mt-1 block text-xs text-danger"
        >
            {error}
        </span>
    );
}
