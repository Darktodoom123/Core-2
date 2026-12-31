import { router } from '@inertiajs/react';
import { Check, LoaderCircle } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Button, DestructiveDialog, Modal } from '@/components/ui';
import { cn } from '@/lib/utils';
import type { SosIncidentViewModel } from '@/types/workspace';

const RESOLUTION_OPTIONS = [
    { value: 'worker_safe', label: 'Worker safe' },
    { value: 'medical_assistance', label: 'Medical assistance' },
    {
        value: 'emergency_services_contacted',
        label: 'Emergency services contacted',
    },
    { value: 'asset_secured', label: 'Asset secured' },
    { value: 'other', label: 'Other outcome' },
] as const;

/**
 * The number of repeated presses on the screen when the dialog was opened. The
 * server refuses to close an incident that was pressed again since (BR-SOS-009).
 */
function useRepeatsSeen(incident: SosIncidentViewModel, open: boolean): number {
    const current = incident.repeat_count ?? 0;
    const [wasOpen, setWasOpen] = useState(open);
    const [seen, setSeen] = useState(current);

    if (open !== wasOpen) {
        setWasOpen(open);
        setSeen(current);
    }

    return seen;
}

export interface SosFalseAlarmDialogProps {
    incident: SosIncidentViewModel;
    open: boolean;
    hasActiveSos?: boolean;
    onClose: () => void;
}

/** Class B destructive confirmation for recording an SOS incident as a false alarm. */
export function SosFalseAlarmDialog({
    incident,
    open,
    hasActiveSos = true,
    onClose,
}: SosFalseAlarmDialogProps) {
    const [cancellationReason, setCancellationReason] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const reasonRef = useRef<HTMLTextAreaElement>(null);
    const repeatsSeen = useRepeatsSeen(incident, open);
    const formId = useId();
    const reasonId = useId();
    const hintId = useId();
    const errorId = useId();

    const handleClose = () => {
        if (submitting) {
            return;
        }

        setCancellationReason('');
        setError(null);
        onClose();
    };

    const submitCancellation = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        if (cancellationReason.trim().length < 1) {
            setError('Enter a reason before recording a false alarm.');
            reasonRef.current?.focus();

            return;
        }

        setSubmitting(true);
        setError(null);
        router.post(
            `/operations/sos-incidents/${incident.id}/cancel`,
            {
                cancellation_reason: cancellationReason.trim(),
                repeat_count: repeatsSeen,
            },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setCancellationReason('');
                    setError(null);
                    onClose();
                },
                onError: (errors) =>
                    setError(
                        errors.repeat_count ??
                            'The server rejected this cancellation. The entered reason was preserved.',
                    ),
                onFinish: () => setSubmitting(false),
            },
        );
    };

    return (
        <DestructiveDialog
            open={open}
            onClose={handleClose}
            size="sm"
            hasActiveSos={hasActiveSos}
            title="Cancel as false alarm?"
            consequence="This preserves the incident and its audit record; it does not delete the alert."
            safeLabel="Keep incident active"
            confirmLabel={
                submitting ? 'Recording false alarm…' : 'Cancel as false alarm'
            }
            formId={formId}
            busy={submitting}
        >
            <form
                id={formId}
                onSubmit={submitCancellation}
                className="space-y-3"
                noValidate
            >
                <div className="space-y-1.5">
                    <label
                        htmlFor={reasonId}
                        className="block text-sm font-medium text-ink"
                    >
                        Reason{' '}
                        <span aria-hidden="true" className="text-danger">
                            *
                        </span>
                    </label>
                    <textarea
                        ref={reasonRef}
                        id={reasonId}
                        value={cancellationReason}
                        onChange={(event) => {
                            const next = event.target.value;
                            setCancellationReason(next);

                            if (next.trim().length > 0 && error) {
                                setError(null);
                            }
                        }}
                        className={cn(
                            'min-h-20 w-full resize-y rounded-lg border bg-surface px-3 py-2 text-sm text-ink focus-visible:ring-2 focus-visible:outline-hidden',
                            error
                                ? 'border-danger focus-visible:ring-danger/30'
                                : 'border-line-strong focus-visible:border-focus-ring focus-visible:ring-focus-ring/20',
                        )}
                        maxLength={1000}
                        required
                        aria-invalid={error !== null ? 'true' : undefined}
                        aria-describedby={
                            error ? `${hintId} ${errorId}` : hintId
                        }
                    />
                    <span id={hintId} className="block text-xs text-ink-soft">
                        Recorded in the audit log against {incident.worker.name}
                        .
                    </span>
                    {error && (
                        <p
                            id={errorId}
                            role="alert"
                            className="text-xs font-medium text-danger"
                        >
                            {error}
                        </p>
                    )}
                </div>
            </form>
        </DestructiveDialog>
    );
}

export interface SosResolveModalProps {
    incident: SosIncidentViewModel;
    open: boolean;
    hasActiveSos?: boolean;
    onClose: () => void;
}

/** Penpot F39 · Resolve SOS incident modal (520px, 5 radio outcomes, audited closure). */
export function SosResolveModal({
    incident,
    open,
    hasActiveSos = true,
    onClose,
}: SosResolveModalProps) {
    const [resolutionCode, setResolutionCode] = useState('');
    const [resolutionNotes, setResolutionNotes] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const repeatsSeen = useRepeatsSeen(incident, open);
    const formId = useId();
    const notesId = useId();
    const radioGroupName = useId();

    const handleClose = () => {
        if (submitting) {
            return;
        }

        setResolutionCode('');
        setResolutionNotes('');
        setError(null);
        onClose();
    };

    const submitResolution = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        if (!resolutionCode || resolutionNotes.trim().length < 1) {
            setError(
                'Choose an outcome and describe what happened before resolving.',
            );

            return;
        }

        setSubmitting(true);
        setError(null);
        router.post(
            `/operations/sos-incidents/${incident.id}/resolve`,
            {
                resolution_code: resolutionCode,
                resolution_notes: resolutionNotes.trim(),
                repeat_count: repeatsSeen,
            },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setResolutionCode('');
                    setResolutionNotes('');
                    setError(null);
                    onClose();
                },
                onError: (errors) =>
                    setError(
                        errors.repeat_count ??
                            'The server rejected this resolution. The entered outcome was preserved.',
                    ),
                onFinish: () => setSubmitting(false),
            },
        );
    };

    const subtitle = [
        incident.worker.name,
        incident.asset?.code ?? null,
        `Emergency ${incident.id.slice(0, 8)}`,
    ]
        .filter(Boolean)
        .join(' · ');

    return (
        <Modal
            open={open}
            onClose={handleClose}
            size="sm"
            hasActiveSos={hasActiveSos}
            title="Resolve SOS incident"
            description={subtitle}
            closeOnBackdrop={false}
            footer={
                <div className="flex w-full flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="max-w-xs text-xs leading-5 text-ink-soft">
                        Saved to the incident and the audit trail. Escalation
                        stops.
                    </p>
                    <div className="flex shrink-0 flex-col-reverse gap-2 sm:flex-row">
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={handleClose}
                            disabled={submitting}
                        >
                            Not yet
                        </Button>
                        <Button
                            type="submit"
                            form={formId}
                            variant="primary"
                            disabled={submitting}
                        >
                            {submitting ? (
                                <LoaderCircle
                                    className="h-4 w-4 animate-spin"
                                    aria-hidden="true"
                                />
                            ) : (
                                <Check className="h-4 w-4" aria-hidden="true" />
                            )}
                            {submitting ? 'Resolving…' : 'Resolve incident'}
                        </Button>
                    </div>
                </div>
            }
        >
            <form
                id={formId}
                onSubmit={submitResolution}
                className="space-y-4"
                noValidate
            >
                <fieldset className="space-y-2">
                    <legend className="text-xs font-semibold text-ink-soft">
                        Outcome{' '}
                        <span aria-hidden="true" className="text-danger">
                            *
                        </span>
                    </legend>
                    <div className="space-y-1.5">
                        {RESOLUTION_OPTIONS.map((option) => {
                            const checked = resolutionCode === option.value;

                            return (
                                <label
                                    key={option.value}
                                    className={cn(
                                        'flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm transition-colors',
                                        checked
                                            ? 'border-ink bg-surface-subtle font-semibold text-ink'
                                            : 'border-line bg-surface text-ink hover:bg-surface-subtle/60',
                                    )}
                                >
                                    <input
                                        type="radio"
                                        name={radioGroupName}
                                        value={option.value}
                                        checked={checked}
                                        onChange={() => {
                                            setResolutionCode(option.value);
                                            setError(null);
                                        }}
                                        className="h-4 w-4 accent-[var(--color-ink)]"
                                    />
                                    <span>{option.label}</span>
                                </label>
                            );
                        })}
                    </div>
                </fieldset>

                <div className="space-y-1.5">
                    <label
                        htmlFor={notesId}
                        className="block text-sm font-medium text-ink"
                    >
                        What happened{' '}
                        <span aria-hidden="true" className="text-danger">
                            *
                        </span>
                    </label>
                    <textarea
                        id={notesId}
                        value={resolutionNotes}
                        onChange={(event) => {
                            setResolutionNotes(event.target.value);

                            if (error && event.target.value.trim().length > 0) {
                                setError(null);
                            }
                        }}
                        rows={3}
                        maxLength={2000}
                        required
                        placeholder="Summarize the operational outcome concisely. Do not include private medical details."
                        className="w-full resize-y rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-soft focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring/20 focus-visible:outline-hidden"
                    />
                </div>

                {error && (
                    <p className="text-xs font-medium text-danger" role="alert">
                        {error}
                    </p>
                )}
            </form>
        </Modal>
    );
}
