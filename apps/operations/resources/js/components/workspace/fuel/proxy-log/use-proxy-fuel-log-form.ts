import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { humanize } from '@/lib/formatters';
import type { FuelNoReceiptReasonValue } from '@/types/workspace';
import { useDialogServerErrors } from '../fuel-dialog-fields';
import type { FuelProxyLogPayload } from '../fuel-dialog-shared';
import type { RecordProxyFuelLogDialogProps } from './proxy-fuel-log-types';
import {
    validateOptionalCost,
    validateOptionalDispensedAt,
    validateOptionalMeter,
    validatePositiveQuantity,
} from './proxy-fuel-log-validation';

export function useProxyFuelLogForm({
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

    return {
        open,
        request,
        busy,
        serverErrors,
        onClose,
        onSubmit,
        isAuthorizedBowser,
        isPetronPartner,
        meterType,
        isHourMeter,
        proxyReason,
        setProxyReason,
        quantityLitres,
        setQuantityLitres,
        meterValue,
        setMeterValue,
        totalCost,
        setTotalCost,
        fuelStation,
        setFuelStation,
        dispensedAt,
        setDispensedAt,
        receiptNumber,
        setReceiptNumber,
        receiptFile,
        setReceiptFile,
        noReceiptReason,
        setNoReceiptReason,
        noReceiptNote,
        setNoReceiptNote,
        remarks,
        setRemarks,
        dirtyFields,
        setDirtyFields,
        submitted,
        setSubmitted,
        proxyReasonError,
        setProxyReasonError,
        quantityError,
        setQuantityError,
        meterError,
        setMeterError,
        totalCostError,
        setTotalCostError,
        dispensedAtError,
        setDispensedAtError,
        evidenceError,
        setEvidenceError,
        noReceiptNoteError,
        setNoReceiptNoteError,
        proxyReasonRef,
        quantityRef,
        meterRef,
        totalCostRef,
        fuelStationRef,
        dispensedAtRef,
        receiptNumberRef,
        receiptInputRef,
        noReceiptReasonRef,
        noReceiptNoteRef,
        remarksRef,
        serverSummaryRef,
        baseId,
        formId,
        proxyReasonId,
        proxyReasonHintId,
        proxyReasonErrorId,
        quantityId,
        quantityHintId,
        quantityErrorId,
        meterId,
        meterHintId,
        meterErrorId,
        totalCostId,
        totalCostHintId,
        totalCostErrorId,
        stationId,
        stationHintId,
        stationErrorId,
        dispensedAtId,
        dispensedAtHintId,
        dispensedAtErrorId,
        receiptNumberId,
        receiptNumberHintId,
        receiptNumberErrorId,
        receiptFileId,
        receiptFileHintId,
        receiptFileErrorId,
        noReceiptReasonId,
        noReceiptReasonHintId,
        noReceiptReasonErrorId,
        noReceiptNoteId,
        noReceiptNoteHintId,
        noReceiptNoteErrorId,
        remarksId,
        remarksHintId,
        remarksErrorId,
        activeServerError,
        dismissServerError,
        unmappedServerErrors,
        meterKey,
        mappedKeys,
        unmappedErrors,
        effectiveProxyReasonError,
        effectiveQuantityError,
        effectiveMeterError,
        effectiveTotalCostError,
        effectiveFuelStationError,
        effectiveDispensedAtError,
        effectiveReceiptNumberError,
        effectiveReceiptError,
        effectiveEvidenceError,
        effectiveNoReceiptNoteError,
        effectiveRemarksError,
        handleSubmit,
        fuelTypeLabel,
    };
}

export type ProxyFuelLogFormState = ReturnType<typeof useProxyFuelLogForm>;
