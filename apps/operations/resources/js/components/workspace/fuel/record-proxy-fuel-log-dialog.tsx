import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { StandardDialog } from '@/components/ui';
import { humanize } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    FuelNoReceiptReasonValue,
    FuelRequestViewModel,
} from '@/types/workspace';
import {
    FieldErrorAlert,
    ServerErrorSummary,
    useDialogServerErrors,
} from './fuel-dialog-fields';
import { NO_RECEIPT_REASON_OPTIONS } from './fuel-dialog-shared';
import type { FuelProxyLogPayload } from './fuel-dialog-shared';
import { assetTitle, formatLitres } from './fuel-helpers';

function validatePositiveQuantity(value: string): string | null {
    const trimmed = value.trim();

    if (trimmed === '') {
        return 'Enter the actual fuel quantity dispensed in litres.';
    }

    const numeric = Number(trimmed);

    if (!Number.isFinite(numeric) || numeric <= 0) {
        return 'Fuel quantity must be greater than zero.';
    }

    if (numeric > 100000) {
        return 'Fuel quantity must not exceed 100,000 L.';
    }

    return null;
}

function validateOptionalMeter(
    value: string,
    isHourMeter: boolean,
): string | null {
    const trimmed = value.trim();

    if (trimmed === '') {
        return null;
    }

    const numeric = Number(trimmed);

    if (!Number.isFinite(numeric) || numeric < 0) {
        return isHourMeter
            ? 'Engine hours must be zero or higher.'
            : 'Odometer reading must be zero or higher.';
    }

    if (!isHourMeter && !Number.isInteger(numeric)) {
        return 'Enter whole kilometres for the odometer reading.';
    }

    return null;
}

function validateOptionalCost(value: string): string | null {
    const trimmed = value.trim();

    if (trimmed === '') {
        return null;
    }

    const numeric = Number(trimmed);

    if (!Number.isFinite(numeric) || numeric < 0) {
        return 'Total cost must be zero or higher.';
    }

    return null;
}

function validateOptionalDispensedAt(value: string): string | null {
    const trimmed = value.trim();

    if (trimmed === '') {
        return null;
    }

    const parsed = new Date(trimmed);

    if (Number.isNaN(parsed.getTime())) {
        return 'Enter a valid date and time.';
    }

    return null;
}

export interface RecordProxyFuelLogDialogProps {
    open: boolean;
    request: FuelRequestViewModel;
    busy: boolean;
    serverErrors?: Record<string, string>;
    onClose: () => void;
    onSubmit: (payload: FuelProxyLogPayload) => void;
}

export function RecordProxyFuelLogDialog(props: RecordProxyFuelLogDialogProps) {
    const resetKey = `${props.open ? 'open' : 'closed'}:${props.request.id}`;

    return <RecordProxyFuelLogDialogInner key={resetKey} {...props} />;
}

function RecordProxyFuelLogDialogInner({
    open,
    request,
    busy,
    serverErrors,
    onClose,
    onSubmit,
}: RecordProxyFuelLogDialogProps) {
    const isAuthorizedBowser = request.fuel_source?.value === 'on_site_bowser';
    const isPetronPartner = request.fuel_source?.value === 'petron_partner';
    const meterType = request.asset?.meter_type ?? null;
    const isHourMeter =
        meterType === 'hour_meter' || meterType === 'engine_hours';

    const [proxyReason, setProxyReason] = useState('');
    const [quantityLitres, setQuantityLitres] = useState('');
    const [meterValue, setMeterValue] = useState('');
    const [totalCost, setTotalCost] = useState('');
    const [fuelStation, setFuelStation] = useState(
        request.authorized_station_name ?? '',
    );
    const [dispensedAt, setDispensedAt] = useState('');
    const [receiptNumber, setReceiptNumber] = useState('');
    const [receiptFile, setReceiptFile] = useState<File | null>(null);
    const [noReceiptReason, setNoReceiptReason] = useState<
        FuelNoReceiptReasonValue | ''
    >(isAuthorizedBowser ? 'on_site_bowser' : '');
    const [noReceiptNote, setNoReceiptNote] = useState('');
    const [remarks, setRemarks] = useState('');

    const [dirtyFields, setDirtyFields] = useState<Record<string, boolean>>({});
    const [submitted, setSubmitted] = useState(false);

    const [proxyReasonError, setProxyReasonError] = useState<string | null>(
        null,
    );
    const [quantityError, setQuantityError] = useState<string | null>(null);
    const [meterError, setMeterError] = useState<string | null>(null);
    const [totalCostError, setTotalCostError] = useState<string | null>(null);
    const [dispensedAtError, setDispensedAtError] = useState<string | null>(
        null,
    );
    const [evidenceError, setEvidenceError] = useState<string | null>(null);
    const [noReceiptNoteError, setNoReceiptNoteError] = useState<string | null>(
        null,
    );

    const proxyReasonRef = useRef<HTMLTextAreaElement>(null);
    const quantityRef = useRef<HTMLInputElement>(null);
    const meterRef = useRef<HTMLInputElement>(null);
    const totalCostRef = useRef<HTMLInputElement>(null);
    const fuelStationRef = useRef<HTMLInputElement>(null);
    const dispensedAtRef = useRef<HTMLInputElement>(null);
    const receiptNumberRef = useRef<HTMLInputElement>(null);
    const receiptInputRef = useRef<HTMLInputElement>(null);
    const noReceiptReasonRef = useRef<HTMLSelectElement>(null);
    const noReceiptNoteRef = useRef<HTMLTextAreaElement>(null);
    const remarksRef = useRef<HTMLTextAreaElement>(null);
    const serverSummaryRef = useRef<HTMLDivElement>(null);

    const baseId = useId();
    const formId = `${baseId}-proxy-log-form`;
    const proxyReasonId = `${baseId}-proxy-reason`;
    const proxyReasonHintId = `${baseId}-proxy-reason-hint`;
    const proxyReasonErrorId = `${baseId}-proxy-reason-error`;
    const quantityId = `${baseId}-quantity`;
    const quantityHintId = `${baseId}-quantity-hint`;
    const quantityErrorId = `${baseId}-quantity-error`;
    const meterId = `${baseId}-meter`;
    const meterHintId = `${baseId}-meter-hint`;
    const meterErrorId = `${baseId}-meter-error`;
    const totalCostId = `${baseId}-total-cost`;
    const totalCostHintId = `${baseId}-total-cost-hint`;
    const totalCostErrorId = `${baseId}-total-cost-error`;
    const stationId = `${baseId}-fuel-station`;
    const stationHintId = `${baseId}-fuel-station-hint`;
    const stationErrorId = `${baseId}-fuel-station-error`;
    const dispensedAtId = `${baseId}-dispensed-at`;
    const dispensedAtHintId = `${baseId}-dispensed-at-hint`;
    const dispensedAtErrorId = `${baseId}-dispensed-at-error`;
    const receiptNumberId = `${baseId}-receipt-number`;
    const receiptNumberHintId = `${baseId}-receipt-number-hint`;
    const receiptNumberErrorId = `${baseId}-receipt-number-error`;
    const receiptFileId = `${baseId}-receipt-file`;
    const receiptFileHintId = `${baseId}-receipt-file-hint`;
    const receiptFileErrorId = `${baseId}-receipt-file-error`;
    const noReceiptReasonId = `${baseId}-no-receipt-reason`;
    const noReceiptReasonHintId = `${baseId}-no-receipt-reason-hint`;
    const noReceiptReasonErrorId = `${baseId}-no-receipt-reason-error`;
    const noReceiptNoteId = `${baseId}-no-receipt-note`;
    const noReceiptNoteHintId = `${baseId}-no-receipt-note-hint`;
    const noReceiptNoteErrorId = `${baseId}-no-receipt-note-error`;
    const remarksId = `${baseId}-remarks`;
    const remarksHintId = `${baseId}-remarks-hint`;
    const remarksErrorId = `${baseId}-remarks-error`;

    const { activeServerError, dismissServerError, unmappedServerErrors } =
        useDialogServerErrors(serverErrors);

    const meterKey = isHourMeter ? 'hour_meter' : 'odometer_km';
    const mappedKeys = [
        'proxy_reason',
        'quantity_litres',
        ...(meterType ? [meterKey] : []),
        'total_cost',
        'fuel_station',
        'dispensed_at',
        'receipt_number',
        'receipt',
        ...(!receiptFile ? ['no_receipt_reason'] : []),
        ...(!receiptFile && noReceiptReason === 'other'
            ? ['no_receipt_note']
            : []),
        'remarks',
    ];
    const unmappedErrors = unmappedServerErrors(mappedKeys);

    const effectiveProxyReasonError =
        proxyReasonError ?? activeServerError('proxy_reason');
    const effectiveQuantityError =
        quantityError ?? activeServerError('quantity_litres');
    const effectiveMeterError = meterError ?? activeServerError(meterKey);
    const effectiveTotalCostError =
        totalCostError ?? activeServerError('total_cost');
    const effectiveFuelStationError = activeServerError('fuel_station');
    const effectiveDispensedAtError =
        dispensedAtError ?? activeServerError('dispensed_at');
    const effectiveReceiptNumberError = activeServerError('receipt_number');
    const effectiveReceiptError = activeServerError('receipt');
    const effectiveEvidenceError =
        evidenceError ?? activeServerError('no_receipt_reason');
    const effectiveNoReceiptNoteError =
        noReceiptNoteError ?? activeServerError('no_receipt_note');
    const effectiveRemarksError = activeServerError('remarks');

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

        if (serverErrors.proxy_reason && proxyReasonRef.current) {
            proxyReasonRef.current.focus();
        } else if (serverErrors.quantity_litres && quantityRef.current) {
            quantityRef.current.focus();
        } else if (
            (serverErrors.hour_meter || serverErrors.odometer_km) &&
            meterRef.current
        ) {
            meterRef.current.focus();
        } else if (serverErrors.total_cost && totalCostRef.current) {
            totalCostRef.current.focus();
        } else if (serverErrors.fuel_station && fuelStationRef.current) {
            fuelStationRef.current.focus();
        } else if (serverErrors.dispensed_at && dispensedAtRef.current) {
            dispensedAtRef.current.focus();
        } else if (serverErrors.receipt_number && receiptNumberRef.current) {
            receiptNumberRef.current.focus();
        } else if (serverErrors.receipt && receiptInputRef.current) {
            receiptInputRef.current.focus();
        } else if (
            serverErrors.no_receipt_reason &&
            noReceiptReasonRef.current
        ) {
            noReceiptReasonRef.current.focus();
        } else if (serverErrors.no_receipt_note && noReceiptNoteRef.current) {
            noReceiptNoteRef.current.focus();
        } else if (serverErrors.remarks && remarksRef.current) {
            remarksRef.current.focus();
        }
    }, [open, serverErrors]);

    const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setSubmitted(true);

        let firstInvalid: HTMLElement | null = null;

        const nextProxyReasonError =
            proxyReason.trim() === ''
                ? 'Add a reason for recording this refuel by office proxy.'
                : null;

        if (nextProxyReasonError) {
            firstInvalid ??= proxyReasonRef.current;
        }

        setProxyReasonError(nextProxyReasonError);

        const nextQuantityError = validatePositiveQuantity(quantityLitres);

        if (nextQuantityError) {
            firstInvalid ??= quantityRef.current;
        }

        setQuantityError(nextQuantityError);

        const nextMeterError = meterType
            ? validateOptionalMeter(meterValue, isHourMeter)
            : null;

        if (nextMeterError) {
            firstInvalid ??= meterRef.current;
        }

        setMeterError(nextMeterError);

        const nextTotalCostError = validateOptionalCost(totalCost);

        if (nextTotalCostError) {
            firstInvalid ??= totalCostRef.current;
        }

        setTotalCostError(nextTotalCostError);

        const nextDispensedAtError = validateOptionalDispensedAt(dispensedAt);

        if (nextDispensedAtError) {
            firstInvalid ??= dispensedAtRef.current;
        }

        setDispensedAtError(nextDispensedAtError);

        const nextEvidenceError =
            !receiptFile && noReceiptReason === ''
                ? 'Attach a receipt file, or choose why there is no receipt.'
                : null;

        if (nextEvidenceError) {
            firstInvalid ??= noReceiptReasonRef.current;
        }

        setEvidenceError(nextEvidenceError);

        const nextNoReceiptNoteError =
            !receiptFile &&
            noReceiptReason === 'other' &&
            noReceiptNote.trim() === ''
                ? 'Explain why there is no receipt.'
                : null;

        if (nextNoReceiptNoteError) {
            firstInvalid ??= noReceiptNoteRef.current;
        }

        setNoReceiptNoteError(nextNoReceiptNoteError);

        if (
            nextProxyReasonError ||
            nextQuantityError ||
            nextMeterError ||
            nextTotalCostError ||
            nextDispensedAtError ||
            nextEvidenceError ||
            nextNoReceiptNoteError
        ) {
            firstInvalid?.focus();

            return;
        }

        const payload: FuelProxyLogPayload = {
            proxy_reason: proxyReason.trim(),
            quantity_litres: quantityLitres.trim(),
        };

        if (meterType && meterValue.trim() !== '') {
            if (isHourMeter) {
                payload.hour_meter = meterValue.trim();
            } else {
                payload.odometer_km = meterValue.trim();
            }
        }

        if (totalCost.trim() !== '') {
            payload.total_cost = totalCost.trim();
        }

        if (fuelStation.trim() !== '') {
            payload.fuel_station = fuelStation.trim();
        }

        if (dispensedAt.trim() !== '') {
            const parsedDispensedAt = new Date(dispensedAt.trim());

            if (!Number.isNaN(parsedDispensedAt.getTime())) {
                payload.dispensed_at = parsedDispensedAt.toISOString();
            }
        }

        if (receiptNumber.trim() !== '') {
            payload.receipt_number = receiptNumber.trim();
        }

        if (receiptFile) {
            payload.receipt = receiptFile;
        } else if (noReceiptReason !== '') {
            payload.no_receipt_reason = noReceiptReason;

            if (noReceiptNote.trim() !== '') {
                payload.no_receipt_note = noReceiptNote.trim();
            }
        }

        if (remarks.trim() !== '') {
            payload.remarks = remarks.trim();
        }

        onSubmit(payload);
    };

    const fuelTypeLabel = humanize(request.fuel_type || 'fuel').toLowerCase();

    return (
        <StandardDialog
            open={open}
            onClose={onClose}
            size="sm"
            title="Record refuel (office proxy)"
            confirmLabel={busy ? 'Recording…' : 'Record fuel log'}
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

                <div className="rounded-lg border border-line bg-surface-subtle/60 px-3 py-2.5 text-xs">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                        <span className="font-semibold text-ink">
                            {assetTitle(request)}
                        </span>
                        <span className="font-mono text-ink-soft">
                            {request.po_number
                                ? `${request.reference} · ${request.po_number}`
                                : request.reference}
                        </span>
                    </div>
                    <p className="mt-1 text-ink tabular-nums">
                        {formatLitres(request.quantity_litres)} {fuelTypeLabel}{' '}
                        requested · {request.requester.name}
                    </p>
                </div>

                <div className="space-y-1.5">
                    <label
                        htmlFor={proxyReasonId}
                        className="block text-xs font-medium text-ink"
                    >
                        Proxy reason{' '}
                        <span aria-hidden="true" className="text-danger">
                            *
                        </span>
                    </label>
                    <p id={proxyReasonHintId} className="text-xs text-ink-soft">
                        Explain why the office is recording this refuel on
                        behalf of {request.requester.name}. Recorded in the
                        audit trail.
                    </p>
                    <textarea
                        ref={proxyReasonRef}
                        id={proxyReasonId}
                        name="proxy_reason"
                        required
                        rows={2}
                        maxLength={2000}
                        placeholder="e.g. Operator phone battery died at Petron C-5; OR received via dispatch"
                        value={proxyReason}
                        onChange={(event) => {
                            const next = event.target.value;
                            setProxyReason(next);
                            setDirtyFields((prev) => ({
                                ...prev,
                                proxyReason: true,
                            }));
                            dismissServerError('proxy_reason');

                            if (next.trim() !== '') {
                                setProxyReasonError(null);
                            }
                        }}
                        onBlur={() => {
                            if (
                                (dirtyFields.proxyReason || submitted) &&
                                proxyReason.trim() === ''
                            ) {
                                setProxyReasonError(
                                    'Add a reason for recording this refuel by office proxy.',
                                );
                            }
                        }}
                        aria-invalid={
                            effectiveProxyReasonError ? 'true' : 'false'
                        }
                        aria-describedby={
                            effectiveProxyReasonError
                                ? `${proxyReasonHintId} ${proxyReasonErrorId}`
                                : proxyReasonHintId
                        }
                        className={cn(
                            'w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink focus-visible:ring-2 focus-visible:outline-hidden',
                            effectiveProxyReasonError
                                ? 'border-danger focus-visible:ring-danger/30'
                                : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                        )}
                    />
                    {effectiveProxyReasonError && (
                        <FieldErrorAlert
                            id={proxyReasonErrorId}
                            message={effectiveProxyReasonError}
                        />
                    )}
                </div>

                <div className="space-y-1.5">
                    <label
                        htmlFor={quantityId}
                        className="block text-xs font-medium text-ink"
                    >
                        Actual quantity (L){' '}
                        <span aria-hidden="true" className="text-danger">
                            *
                        </span>
                    </label>
                    <p id={quantityHintId} className="text-xs text-ink-soft">
                        Requested: {formatLitres(request.quantity_litres)}.
                        Enter actual litres dispensed.
                    </p>
                    <input
                        ref={quantityRef}
                        id={quantityId}
                        name="quantity_litres"
                        type="text"
                        inputMode="decimal"
                        required
                        value={quantityLitres}
                        onChange={(event) => {
                            const next = event.target.value;
                            setQuantityLitres(next);
                            setDirtyFields((prev) => ({
                                ...prev,
                                quantity: true,
                            }));
                            dismissServerError('quantity_litres');

                            if (validatePositiveQuantity(next) === null) {
                                setQuantityError(null);
                            }
                        }}
                        onBlur={() => {
                            if (dirtyFields.quantity || submitted) {
                                setQuantityError(
                                    validatePositiveQuantity(quantityLitres),
                                );
                            }
                        }}
                        aria-invalid={effectiveQuantityError ? 'true' : 'false'}
                        aria-describedby={
                            effectiveQuantityError
                                ? `${quantityHintId} ${quantityErrorId}`
                                : quantityHintId
                        }
                        className={cn(
                            'min-h-11 w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink tabular-nums focus-visible:ring-2 focus-visible:outline-hidden lg:min-h-9',
                            effectiveQuantityError
                                ? 'border-danger focus-visible:ring-danger/30'
                                : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                        )}
                    />
                    {effectiveQuantityError && (
                        <FieldErrorAlert
                            id={quantityErrorId}
                            message={effectiveQuantityError}
                        />
                    )}
                </div>

                {meterType && (
                    <div className="space-y-1.5">
                        <label
                            htmlFor={meterId}
                            className="block text-xs font-medium text-ink"
                        >
                            {isHourMeter ? 'Engine hours' : 'Odometer (km)'}
                        </label>
                        <p id={meterHintId} className="text-xs text-ink-soft">
                            {request.asset?.meter_value
                                ? `Last recorded: ${Number(request.asset.meter_value).toLocaleString()} ${isHourMeter ? 'hrs' : 'km'}.`
                                : isHourMeter
                                  ? 'Optional engine hour reading at refuel.'
                                  : 'Optional odometer reading at refuel.'}
                        </p>
                        <input
                            ref={meterRef}
                            id={meterId}
                            name={isHourMeter ? 'hour_meter' : 'odometer_km'}
                            type="text"
                            inputMode={isHourMeter ? 'decimal' : 'numeric'}
                            value={meterValue}
                            onChange={(event) => {
                                const next = event.target.value;
                                setMeterValue(next);
                                setDirtyFields((prev) => ({
                                    ...prev,
                                    meter: true,
                                }));
                                dismissServerError('hour_meter', 'odometer_km');

                                if (
                                    validateOptionalMeter(next, isHourMeter) ===
                                    null
                                ) {
                                    setMeterError(null);
                                }
                            }}
                            onBlur={() => {
                                if (dirtyFields.meter || submitted) {
                                    setMeterError(
                                        validateOptionalMeter(
                                            meterValue,
                                            isHourMeter,
                                        ),
                                    );
                                }
                            }}
                            aria-invalid={
                                effectiveMeterError ? 'true' : 'false'
                            }
                            aria-describedby={
                                effectiveMeterError
                                    ? `${meterHintId} ${meterErrorId}`
                                    : meterHintId
                            }
                            className={cn(
                                'min-h-11 w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink tabular-nums focus-visible:ring-2 focus-visible:outline-hidden lg:min-h-9',
                                effectiveMeterError
                                    ? 'border-danger focus-visible:ring-danger/30'
                                    : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                            )}
                        />
                        {effectiveMeterError && (
                            <FieldErrorAlert
                                id={meterErrorId}
                                message={effectiveMeterError}
                            />
                        )}
                    </div>
                )}

                <div className="space-y-1.5">
                    <label
                        htmlFor={totalCostId}
                        className="block text-xs font-medium text-ink"
                    >
                        Total cost (PHP)
                    </label>
                    <p id={totalCostHintId} className="text-xs text-ink-soft">
                        {isPetronPartner
                            ? 'Optional — leave blank if the Petron charge slip shows litres only.'
                            : 'Optional total amount from the official receipt or invoice.'}
                    </p>
                    <input
                        ref={totalCostRef}
                        id={totalCostId}
                        name="total_cost"
                        type="text"
                        inputMode="decimal"
                        value={totalCost}
                        onChange={(event) => {
                            const next = event.target.value;
                            setTotalCost(next);
                            setDirtyFields((prev) => ({
                                ...prev,
                                totalCost: true,
                            }));
                            dismissServerError('total_cost');

                            if (validateOptionalCost(next) === null) {
                                setTotalCostError(null);
                            }
                        }}
                        onBlur={() => {
                            if (dirtyFields.totalCost || submitted) {
                                setTotalCostError(
                                    validateOptionalCost(totalCost),
                                );
                            }
                        }}
                        aria-invalid={
                            effectiveTotalCostError ? 'true' : 'false'
                        }
                        aria-describedby={
                            effectiveTotalCostError
                                ? `${totalCostHintId} ${totalCostErrorId}`
                                : totalCostHintId
                        }
                        className={cn(
                            'min-h-11 w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink tabular-nums focus-visible:ring-2 focus-visible:outline-hidden lg:min-h-9',
                            effectiveTotalCostError
                                ? 'border-danger focus-visible:ring-danger/30'
                                : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                        )}
                    />
                    {effectiveTotalCostError && (
                        <FieldErrorAlert
                            id={totalCostErrorId}
                            message={effectiveTotalCostError}
                        />
                    )}
                </div>

                <div className="space-y-1.5">
                    <label
                        htmlFor={stationId}
                        className="block text-xs font-medium text-ink"
                    >
                        Fuel station
                    </label>
                    <p id={stationHintId} className="text-xs text-ink-soft">
                        Pre-filled from the authorized station; update if
                        dispensed elsewhere.
                    </p>
                    <input
                        ref={fuelStationRef}
                        id={stationId}
                        name="fuel_station"
                        type="text"
                        maxLength={255}
                        value={fuelStation}
                        onChange={(event) => {
                            setFuelStation(event.target.value);
                            dismissServerError('fuel_station');
                        }}
                        aria-invalid={
                            effectiveFuelStationError ? 'true' : 'false'
                        }
                        aria-describedby={
                            effectiveFuelStationError
                                ? `${stationHintId} ${stationErrorId}`
                                : stationHintId
                        }
                        className={cn(
                            'min-h-11 w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink focus-visible:ring-2 focus-visible:outline-hidden lg:min-h-9',
                            effectiveFuelStationError
                                ? 'border-danger focus-visible:ring-danger/30'
                                : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                        )}
                    />
                    {effectiveFuelStationError && (
                        <FieldErrorAlert
                            id={stationErrorId}
                            message={effectiveFuelStationError}
                        />
                    )}
                </div>

                <div className="space-y-1.5">
                    <label
                        htmlFor={dispensedAtId}
                        className="block text-xs font-medium text-ink"
                    >
                        Dispensed at
                    </label>
                    <p id={dispensedAtHintId} className="text-xs text-ink-soft">
                        {isPetronPartner
                            ? 'Optional pump time if different from now — used to check Petron PO expiry.'
                            : 'Optional actual pump time if recording later.'}
                    </p>
                    <input
                        ref={dispensedAtRef}
                        id={dispensedAtId}
                        name="dispensed_at"
                        type="datetime-local"
                        value={dispensedAt}
                        onChange={(event) => {
                            const next = event.target.value;
                            setDispensedAt(next);
                            setDirtyFields((prev) => ({
                                ...prev,
                                dispensedAt: true,
                            }));
                            dismissServerError('dispensed_at');

                            if (validateOptionalDispensedAt(next) === null) {
                                setDispensedAtError(null);
                            }
                        }}
                        onBlur={() => {
                            if (dirtyFields.dispensedAt || submitted) {
                                setDispensedAtError(
                                    validateOptionalDispensedAt(dispensedAt),
                                );
                            }
                        }}
                        aria-invalid={
                            effectiveDispensedAtError ? 'true' : 'false'
                        }
                        aria-describedby={
                            effectiveDispensedAtError
                                ? `${dispensedAtHintId} ${dispensedAtErrorId}`
                                : dispensedAtHintId
                        }
                        className={cn(
                            'min-h-11 w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink tabular-nums focus-visible:ring-2 focus-visible:outline-hidden lg:min-h-9',
                            effectiveDispensedAtError
                                ? 'border-danger focus-visible:ring-danger/30'
                                : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                        )}
                    />
                    {effectiveDispensedAtError && (
                        <FieldErrorAlert
                            id={dispensedAtErrorId}
                            message={effectiveDispensedAtError}
                        />
                    )}
                </div>

                <div className="space-y-1.5">
                    <label
                        htmlFor={receiptNumberId}
                        className="block text-xs font-medium text-ink"
                    >
                        Charge slip / Receipt #
                    </label>
                    <p
                        id={receiptNumberHintId}
                        className="text-xs text-ink-soft"
                    >
                        Optional charge slip, official receipt, or bowser log
                        reference.
                    </p>
                    <input
                        ref={receiptNumberRef}
                        id={receiptNumberId}
                        name="receipt_number"
                        type="text"
                        maxLength={64}
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        value={receiptNumber}
                        onChange={(event) => {
                            setReceiptNumber(event.target.value);
                            dismissServerError('receipt_number');
                        }}
                        aria-invalid={
                            effectiveReceiptNumberError ? 'true' : 'false'
                        }
                        aria-describedby={
                            effectiveReceiptNumberError
                                ? `${receiptNumberHintId} ${receiptNumberErrorId}`
                                : receiptNumberHintId
                        }
                        className={cn(
                            'min-h-11 w-full rounded-md border bg-surface px-3 py-2 font-mono text-sm text-ink focus-visible:ring-2 focus-visible:outline-hidden lg:min-h-9',
                            effectiveReceiptNumberError
                                ? 'border-danger focus-visible:ring-danger/30'
                                : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                        )}
                    />
                    {effectiveReceiptNumberError && (
                        <FieldErrorAlert
                            id={receiptNumberErrorId}
                            message={effectiveReceiptNumberError}
                        />
                    )}
                </div>

                <fieldset className="space-y-3 rounded-lg border border-line bg-surface-subtle/30 p-3">
                    <legend className="px-1 text-xs font-semibold text-ink">
                        Receipt evidence
                    </legend>

                    {isAuthorizedBowser && !receiptFile && (
                        <p
                            data-testid="proxy-bowser-receipt-cue"
                            className="rounded-md border border-line bg-surface px-2.5 py-2 text-xs text-ink-soft"
                        >
                            Authorized on-site bowser — retail receipt not
                            required.
                        </p>
                    )}

                    <div className="space-y-1.5">
                        <label
                            htmlFor={receiptFileId}
                            className="block text-xs font-medium text-ink"
                        >
                            Receipt / charge slip file
                        </label>
                        <p
                            id={receiptFileHintId}
                            className="text-xs text-ink-soft"
                        >
                            Attach a photo or PDF (JPEG, PNG, WebP, PDF · max 15
                            MB), or choose a no-receipt reason below.
                        </p>
                        <input
                            ref={receiptInputRef}
                            id={receiptFileId}
                            name="receipt"
                            type="file"
                            accept="image/jpeg,image/png,image/webp,application/pdf"
                            onChange={(event) => {
                                const file = event.target.files?.[0] ?? null;
                                setReceiptFile(file);
                                dismissServerError('receipt');

                                if (file) {
                                    setEvidenceError(null);
                                    setNoReceiptNoteError(null);
                                    dismissServerError(
                                        'no_receipt_reason',
                                        'no_receipt_note',
                                    );
                                } else if (
                                    isAuthorizedBowser &&
                                    noReceiptReason === ''
                                ) {
                                    setNoReceiptReason('on_site_bowser');
                                }
                            }}
                            aria-invalid={
                                effectiveReceiptError ? 'true' : 'false'
                            }
                            aria-describedby={
                                effectiveReceiptError
                                    ? `${receiptFileHintId} ${receiptFileErrorId}`
                                    : receiptFileHintId
                            }
                            className={cn(
                                'block min-h-11 w-full rounded-md border bg-surface px-2.5 py-2 text-xs text-ink file:mr-3 file:rounded file:border-0 file:bg-surface-subtle file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-ink focus-visible:ring-2 focus-visible:outline-hidden lg:min-h-9',
                                effectiveReceiptError
                                    ? 'border-danger focus-visible:ring-danger/30'
                                    : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                            )}
                        />
                        {effectiveReceiptError && (
                            <FieldErrorAlert
                                id={receiptFileErrorId}
                                message={effectiveReceiptError}
                            />
                        )}
                        {receiptFile && (
                            <div className="flex items-center justify-between gap-2 text-xs text-ink-soft">
                                <span className="truncate font-medium text-ink">
                                    {receiptFile.name}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setReceiptFile(null);
                                        dismissServerError('receipt');

                                        if (receiptInputRef.current) {
                                            receiptInputRef.current.value = '';
                                        }

                                        if (
                                            isAuthorizedBowser &&
                                            noReceiptReason === ''
                                        ) {
                                            setNoReceiptReason(
                                                'on_site_bowser',
                                            );
                                        }
                                    }}
                                    className="inline-flex min-h-8 items-center rounded px-2 text-xs font-medium text-ink-soft hover:bg-surface hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                >
                                    Remove file
                                </button>
                            </div>
                        )}
                    </div>

                    {!receiptFile && (
                        <div className="space-y-1.5">
                            <label
                                htmlFor={noReceiptReasonId}
                                className="block text-xs font-medium text-ink"
                            >
                                No receipt reason
                            </label>
                            <p
                                id={noReceiptReasonHintId}
                                className="text-xs text-ink-soft"
                            >
                                {isAuthorizedBowser
                                    ? 'Pre-selected for on-site bowser; change if another reason applies.'
                                    : 'Required when logging without a receipt file.'}
                            </p>
                            <select
                                ref={noReceiptReasonRef}
                                id={noReceiptReasonId}
                                name="no_receipt_reason"
                                value={noReceiptReason}
                                onChange={(event) => {
                                    const next = event.target.value as
                                        FuelNoReceiptReasonValue | '';
                                    setNoReceiptReason(next);
                                    setDirtyFields((prev) => ({
                                        ...prev,
                                        noReceiptReason: true,
                                    }));
                                    dismissServerError('no_receipt_reason');

                                    if (next !== '') {
                                        setEvidenceError(null);
                                    }

                                    if (next !== 'other') {
                                        setNoReceiptNoteError(null);
                                        dismissServerError('no_receipt_note');
                                    }
                                }}
                                onBlur={() => {
                                    if (
                                        (dirtyFields.noReceiptReason ||
                                            submitted) &&
                                        noReceiptReason === ''
                                    ) {
                                        setEvidenceError(
                                            'Attach a receipt file, or choose why there is no receipt.',
                                        );
                                    }
                                }}
                                aria-invalid={
                                    effectiveEvidenceError ? 'true' : 'false'
                                }
                                aria-describedby={
                                    effectiveEvidenceError
                                        ? `${noReceiptReasonHintId} ${noReceiptReasonErrorId}`
                                        : noReceiptReasonHintId
                                }
                                className={cn(
                                    'min-h-11 w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink focus-visible:ring-2 focus-visible:outline-hidden lg:min-h-9',
                                    effectiveEvidenceError
                                        ? 'border-danger focus-visible:ring-danger/30'
                                        : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                                )}
                            >
                                <option value="">Select a reason…</option>
                                {NO_RECEIPT_REASON_OPTIONS.map((option) => (
                                    <option
                                        key={option.value}
                                        value={option.value}
                                    >
                                        {option.label}
                                    </option>
                                ))}
                            </select>
                            {effectiveEvidenceError && (
                                <FieldErrorAlert
                                    id={noReceiptReasonErrorId}
                                    message={effectiveEvidenceError}
                                />
                            )}
                        </div>
                    )}

                    {!receiptFile && noReceiptReason === 'other' && (
                        <div className="space-y-1.5">
                            <label
                                htmlFor={noReceiptNoteId}
                                className="block text-xs font-medium text-ink"
                            >
                                Explain why there is no receipt{' '}
                                <span
                                    aria-hidden="true"
                                    className="text-danger"
                                >
                                    *
                                </span>
                            </label>
                            <p
                                id={noReceiptNoteHintId}
                                className="text-xs text-ink-soft"
                            >
                                Required when selecting Other as the no-receipt
                                reason.
                            </p>
                            <textarea
                                ref={noReceiptNoteRef}
                                id={noReceiptNoteId}
                                name="no_receipt_note"
                                required
                                rows={2}
                                maxLength={2000}
                                value={noReceiptNote}
                                onChange={(event) => {
                                    const next = event.target.value;
                                    setNoReceiptNote(next);
                                    setDirtyFields((prev) => ({
                                        ...prev,
                                        noReceiptNote: true,
                                    }));
                                    dismissServerError('no_receipt_note');

                                    if (next.trim() !== '') {
                                        setNoReceiptNoteError(null);
                                    }
                                }}
                                onBlur={() => {
                                    if (
                                        (dirtyFields.noReceiptNote ||
                                            submitted) &&
                                        noReceiptNote.trim() === ''
                                    ) {
                                        setNoReceiptNoteError(
                                            'Explain why there is no receipt.',
                                        );
                                    }
                                }}
                                aria-invalid={
                                    effectiveNoReceiptNoteError
                                        ? 'true'
                                        : 'false'
                                }
                                aria-describedby={
                                    effectiveNoReceiptNoteError
                                        ? `${noReceiptNoteHintId} ${noReceiptNoteErrorId}`
                                        : noReceiptNoteHintId
                                }
                                className={cn(
                                    'w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink focus-visible:ring-2 focus-visible:outline-hidden',
                                    effectiveNoReceiptNoteError
                                        ? 'border-danger focus-visible:ring-danger/30'
                                        : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                                )}
                            />
                            {effectiveNoReceiptNoteError && (
                                <FieldErrorAlert
                                    id={noReceiptNoteErrorId}
                                    message={effectiveNoReceiptNoteError}
                                />
                            )}
                        </div>
                    )}
                </fieldset>

                <div className="space-y-1.5">
                    <label
                        htmlFor={remarksId}
                        className="block text-xs font-medium text-ink"
                    >
                        Remarks
                    </label>
                    <p id={remarksHintId} className="text-xs text-ink-soft">
                        Optional operational notes for this refuel record.
                    </p>
                    <textarea
                        ref={remarksRef}
                        id={remarksId}
                        name="remarks"
                        rows={2}
                        maxLength={2000}
                        value={remarks}
                        onChange={(event) => {
                            setRemarks(event.target.value);
                            dismissServerError('remarks');
                        }}
                        aria-invalid={effectiveRemarksError ? 'true' : 'false'}
                        aria-describedby={
                            effectiveRemarksError
                                ? `${remarksHintId} ${remarksErrorId}`
                                : remarksHintId
                        }
                        className={cn(
                            'w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink focus-visible:ring-2 focus-visible:outline-hidden',
                            effectiveRemarksError
                                ? 'border-danger focus-visible:ring-danger/30'
                                : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                        )}
                    />
                    {effectiveRemarksError && (
                        <FieldErrorAlert
                            id={remarksErrorId}
                            message={effectiveRemarksError}
                        />
                    )}
                </div>
            </form>
        </StandardDialog>
    );
}
