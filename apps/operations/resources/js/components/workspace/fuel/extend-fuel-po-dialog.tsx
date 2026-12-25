import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { StandardDialog } from '@/components/ui';
import { formatWhen } from '@/lib/formatters';
import type {
    FuelConfigViewModel,
    FuelRequestViewModel,
} from '@/types/workspace';
import {
    DialogReasonField,
    ExternalPoField,
    PoValidityChips,
    ServerErrorSummary,
    useDialogServerErrors,
} from './fuel-dialog-fields';
import { validateExternalPo } from './fuel-dialog-shared';
import type { FuelExtendPoPayload } from './fuel-dialog-shared';
import { DEFAULT_FUEL_CONFIG } from './fuel-helpers';

export interface ExtendFuelPoDialogProps {
    open: boolean;
    request: FuelRequestViewModel;
    fuelConfig?: FuelConfigViewModel;
    busy: boolean;
    serverErrors?: Record<string, string>;
    onClose: () => void;
    onSubmit: (payload: FuelExtendPoPayload) => void;
}

export function ExtendFuelPoDialog(props: ExtendFuelPoDialogProps) {
    const resetKey = `${props.open ? 'open' : 'closed'}:${props.request.id}:${props.request.po_expires_at ?? ''}`;

    return <ExtendFuelPoDialogInner key={resetKey} {...props} />;
}

function ExtendFuelPoDialogInner({
    open,
    request,
    fuelConfig = DEFAULT_FUEL_CONFIG,
    busy,
    serverErrors,
    onClose,
    onSubmit,
}: ExtendFuelPoDialogProps) {
    const initialExternalPo = (request.external_po_number ?? '').trim();
    const [validityHours, setValidityHours] = useState<number | null>(
        request.is_po_expired
            ? fuelConfig.po_validity.default_hours || 48
            : null,
    );
    const [externalPo, setExternalPo] = useState(
        request.external_po_number ?? '',
    );
    const [reason, setReason] = useState('');
    const [dirtyFields, setDirtyFields] = useState<Record<string, boolean>>({});
    const [submitted, setSubmitted] = useState(false);
    const [validityError, setValidityError] = useState<string | null>(null);
    const [externalPoError, setExternalPoError] = useState<string | null>(null);
    const [reasonError, setReasonError] = useState<string | null>(null);

    const validityFirstChipRef = useRef<HTMLButtonElement>(null);
    const externalPoRef = useRef<HTMLInputElement>(null);
    const reasonRef = useRef<HTMLTextAreaElement>(null);
    const serverSummaryRef = useRef<HTMLDivElement>(null);
    const baseId = useId();
    const formId = `${baseId}-extend-form`;
    const validityErrorId = `${baseId}-validity-error`;

    const { activeServerError, dismissServerError, unmappedServerErrors } =
        useDialogServerErrors(serverErrors);

    const mappedKeys = ['po_validity_hours', 'external_po_number', 'reason'];
    const unmappedErrors = unmappedServerErrors(mappedKeys);
    const effectiveValidityError =
        validityError ?? activeServerError('po_validity_hours');
    const effectiveExternalPoError =
        externalPoError ?? activeServerError('external_po_number');
    const effectiveReasonError = reasonError ?? activeServerError('reason');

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

        if (serverErrors.po_validity_hours && validityFirstChipRef.current) {
            validityFirstChipRef.current.focus();
        } else if (serverErrors.external_po_number && externalPoRef.current) {
            externalPoRef.current.focus();
        } else if (serverErrors.reason && reasonRef.current) {
            reasonRef.current.focus();
        }
    }, [open, serverErrors]);

    const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setSubmitted(true);

        const externalPoChanged = externalPo.trim() !== initialExternalPo;
        const nextValidityError =
            validityHours === null && !externalPoChanged
                ? 'Choose a new validity window or update the external PO number.'
                : null;
        const nextExternalPoError = validateExternalPo(externalPo);
        const nextReasonError =
            reason.trim() === ''
                ? 'Add a reason for extending or updating this PO.'
                : null;

        setValidityError(nextValidityError);
        setExternalPoError(nextExternalPoError);
        setReasonError(nextReasonError);

        if (nextValidityError) {
            validityFirstChipRef.current?.focus();

            return;
        }

        if (nextExternalPoError) {
            externalPoRef.current?.focus();

            return;
        }

        if (nextReasonError) {
            reasonRef.current?.focus();

            return;
        }

        const payload: FuelExtendPoPayload = {
            external_po_number:
                externalPo.trim() !== '' ? externalPo.trim() : null,
            reason: reason.trim(),
        };

        if (validityHours !== null) {
            payload.po_validity_hours = validityHours;
        }

        onSubmit(payload);
    };

    return (
        <StandardDialog
            open={open}
            onClose={onClose}
            size="sm"
            title={`Extend PO ${request.po_number ?? request.reference}`}
            consequence={
                request.po_expires_at
                    ? `${request.is_po_expired ? 'Expired' : 'Currently valid until'} ${formatWhen(request.po_expires_at)} · keeps the same PO number.`
                    : 'Extends validity while keeping the same PO number.'
            }
            confirmLabel={busy ? 'Updating PO…' : 'Update PO'}
            cancelLabel="Cancel"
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

                <PoValidityChips
                    value={validityHours}
                    fuelConfig={fuelConfig}
                    allowKeepCurrent
                    error={effectiveValidityError}
                    errorId={validityErrorId}
                    firstChipRef={validityFirstChipRef}
                    onChange={(nextHours) => {
                        setValidityHours(nextHours);
                        dismissServerError('po_validity_hours');

                        if (
                            nextHours !== null ||
                            externalPo.trim() !== initialExternalPo
                        ) {
                            setValidityError(null);
                        }
                    }}
                />

                <ExternalPoField
                    idPrefix={baseId}
                    hint="Update or add the accounting paper PO reference if issued."
                    value={externalPo}
                    error={effectiveExternalPoError}
                    inputRef={externalPoRef}
                    onChange={(next) => {
                        setExternalPo(next);
                        setDirtyFields((prev) => ({
                            ...prev,
                            externalPo: true,
                        }));
                        dismissServerError('external_po_number');

                        if (
                            validityHours !== null ||
                            next.trim() !== initialExternalPo
                        ) {
                            setValidityError(null);
                        }

                        if (validateExternalPo(next) === null) {
                            setExternalPoError(null);
                        }
                    }}
                    onBlur={() => {
                        if (dirtyFields.externalPo || submitted) {
                            setExternalPoError(validateExternalPo(externalPo));
                        }
                    }}
                />

                <DialogReasonField
                    idPrefix={baseId}
                    name="reason"
                    label="Reason"
                    hint="Recorded in the audit trail for this PO update."
                    value={reason}
                    error={effectiveReasonError}
                    textareaRef={reasonRef}
                    onChange={(next) => {
                        setReason(next);
                        setDirtyFields((prev) => ({ ...prev, reason: true }));
                        dismissServerError('reason');

                        if (next.trim() !== '') {
                            setReasonError(null);
                        }
                    }}
                    onBlur={() => {
                        if (
                            (dirtyFields.reason || submitted) &&
                            reason.trim() === ''
                        ) {
                            setReasonError(
                                'Add a reason for extending or updating this PO.',
                            );
                        }
                    }}
                />
            </form>
        </StandardDialog>
    );
}
