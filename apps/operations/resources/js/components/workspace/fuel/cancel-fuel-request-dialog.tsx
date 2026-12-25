import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { DestructiveDialog } from '@/components/ui';
import { humanize } from '@/lib/formatters';
import type { FuelRequestViewModel } from '@/types/workspace';
import {
    DialogReasonField,
    ServerErrorSummary,
    useDialogServerErrors,
} from './fuel-dialog-fields';
import { formatLitres } from './fuel-helpers';

export interface CancelFuelRequestDialogProps {
    open: boolean;
    request: FuelRequestViewModel;
    busy: boolean;
    serverErrors?: Record<string, string>;
    onClose: () => void;
    onSubmit: (reason: string) => void;
}

export function CancelFuelRequestDialog(props: CancelFuelRequestDialogProps) {
    const resetKey = `${props.open ? 'open' : 'closed'}:${props.request.id}`;

    return <CancelFuelRequestDialogInner key={resetKey} {...props} />;
}

function CancelFuelRequestDialogInner({
    open,
    request,
    busy,
    serverErrors,
    onClose,
    onSubmit,
}: CancelFuelRequestDialogProps) {
    const [reason, setReason] = useState('');
    const [dirty, setDirty] = useState(false);
    const [submitted, setSubmitted] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const reasonRef = useRef<HTMLTextAreaElement>(null);
    const serverSummaryRef = useRef<HTMLDivElement>(null);
    const baseId = useId();
    const formId = `${baseId}-cancel-form`;
    const fuelTypeLabel = humanize(request.fuel_type || 'fuel').toLowerCase();

    const { activeServerError, dismissServerError, unmappedServerErrors } =
        useDialogServerErrors(serverErrors);
    const unmappedErrors = unmappedServerErrors(['reason']);
    const effectiveError = error ?? activeServerError('reason');

    useEffect(() => {
        if (!open || !serverErrors) {
            return;
        }

        const hasAny = Object.values(serverErrors).some((msg) => Boolean(msg));

        if (!hasAny) {
            return;
        }

        if (serverSummaryRef.current) {
            serverSummaryRef.current.focus();

            return;
        }

        if (serverErrors.reason && reasonRef.current) {
            reasonRef.current.focus();
        }
    }, [open, serverErrors]);

    const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setSubmitted(true);
        const trimmed = reason.trim();

        if (trimmed === '') {
            setError('Add a reason for cancelling this fuel authorization.');
            reasonRef.current?.focus();

            return;
        }

        setError(null);
        onSubmit(trimmed);
    };

    return (
        <DestructiveDialog
            open={open}
            onClose={onClose}
            size="sm"
            title={
                request.po_number
                    ? `Cancel PO ${request.po_number}?`
                    : `Cancel ${request.reference}?`
            }
            consequence={`${request.asset?.code ?? 'General request'} · ${formatLitres(request.quantity_litres)} ${fuelTypeLabel} · ${request.requester.name}`}
            safeLabel="Keep active"
            confirmLabel={busy ? 'Cancelling…' : 'Cancel authorization'}
            formId={formId}
            busy={busy}
        >
            <form
                id={formId}
                onSubmit={handleSubmit}
                className="space-y-4"
                noValidate
            >
                <ServerErrorSummary
                    errors={unmappedErrors}
                    summaryRef={serverSummaryRef}
                />

                <div className="space-y-1 rounded-lg border border-danger/30 bg-danger-soft/20 px-3 py-2.5 text-xs text-ink">
                    <p className="font-semibold text-danger-strong">
                        This will
                    </p>
                    <ul className="list-disc space-y-0.5 pl-4 text-ink">
                        {request.po_number && (
                            <li>
                                Void PO{' '}
                                <span className="font-mono font-semibold">
                                    {request.po_number}
                                </span>{' '}
                                (retained for audit and reconciliation)
                            </li>
                        )}
                        <li>
                            Notify {request.requester.name} with this reason
                        </li>
                        <li>
                            Move {request.reference} to Cancelled so it cannot
                            be logged
                        </li>
                    </ul>
                </div>

                <DialogReasonField
                    idPrefix={baseId}
                    name="reason"
                    label="Reason"
                    hint="Explain why this fuel authorization is being cancelled."
                    value={reason}
                    error={effectiveError}
                    textareaRef={reasonRef}
                    borderTone="strong"
                    onChange={(next) => {
                        setReason(next);
                        setDirty(true);
                        dismissServerError('reason');

                        if (next.trim() !== '') {
                            setError(null);
                        }
                    }}
                    onBlur={() => {
                        if ((dirty || submitted) && reason.trim() === '') {
                            setError(
                                'Add a reason for cancelling this fuel authorization.',
                            );
                        }
                    }}
                />
            </form>
        </DestructiveDialog>
    );
}
