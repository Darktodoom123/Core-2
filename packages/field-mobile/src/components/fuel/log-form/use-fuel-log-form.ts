import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { fuelDraftStore } from '../../../storage/fuelDraftStore';
import type { FuelLogDraft } from '../../../storage/fuelDraftStore';
import { useTheme } from '../../../theme';
import { fuelNoReceiptReasons } from '../../../types/fuel';
import type { FuelNoReceiptReason } from '../../../types/fuel';
import type { PhotoAttachment } from '../../attachments/PhotoAttachmentPicker';
import { isFuelPoExpired } from '../fuel-authorization-card';
import {
    MAX_RECEIPT_BYTES,
    buildContextHeader,
    mimeFor,
    pickReceipt,
} from './fuel-log-form-helpers';
import type { LogFieldErrors } from './fuel-log-form-helpers';
import type { FuelLogFormProps } from './fuel-log-form-props';

export function useFuelLogForm({
    request,
    busy,
    isOnline,
    outboxReady,
    actorId,
    draftStore,
    onSave,
    onCancel,
}: FuelLogFormProps) {
    const { theme } = useTheme();
    const poExpired = isFuelPoExpired(request);
    const fuelSource = request.fuel_source ?? null;
    const isPetron = fuelSource === 'petron_partner';
    const isBowser = fuelSource === 'on_site_bowser';
    const isOtherRetail = fuelSource === 'other_retail';
    const activeStore =
        actorId !== undefined ? (draftStore ?? fuelDraftStore) : null;

    const [quantity, setQuantity] = useState('');
    const [meter, setMeter] = useState('');
    const [cost, setCost] = useState('');
    const [station, setStation] = useState(
        () => request.authorized_station_name ?? '',
    );
    const [receiptNumber, setReceiptNumber] = useState('');
    const [remarks, setRemarks] = useState('');
    const [moreOpen, setMoreOpen] = useState(false);
    const [receipt, setReceipt] = useState<PhotoAttachment | null>(null);
    const [picking, setPicking] = useState(false);
    const [reasonSheet, setReasonSheet] = useState(false);
    const [noReceiptReason, setNoReceiptReason] =
        useState<FuelNoReceiptReason | null>(() =>
            isBowser ? 'on_site_bowser' : null,
        );
    const [noReceiptNote, setNoReceiptNote] = useState('');
    const [errors, setErrors] = useState<LogFieldErrors>({});
    const [draftLoaded, setDraftLoaded] = useState(
        actorId === undefined || !activeStore?.loadFuelLogDraft,
    );
    const isDraftReady =
        draftLoaded || actorId === undefined || !activeStore?.loadFuelLogDraft;

    const dirtyRef = useRef(false);
    const savedRef = useRef(false);
    const pickingRef = useRef(false);

    const markDirty = () => {
        dirtyRef.current = true;
    };

    const currentDraftSnapshot = useCallback(
        (overrides?: Partial<FuelLogDraft>): FuelLogDraft => ({
            quantity,
            meter,
            cost,
            station,
            receiptNumber,
            remarks,
            noReceiptReason,
            noReceiptNote,
            receipt: receipt
                ? {
                      uri: receipt.uri,
                      fileName: receipt.fileName,
                      fileSize: receipt.fileSize,
                  }
                : null,
            ...overrides,
            savedAt: new Date().toISOString(),
        }),
        [
            cost,
            meter,
            noReceiptNote,
            noReceiptReason,
            quantity,
            receipt,
            receiptNumber,
            remarks,
            station,
        ],
    );

    const persistDraftNow = useCallback(
        async (overrides?: Partial<FuelLogDraft>) => {
            if (
                actorId === undefined ||
                !activeStore?.saveFuelLogDraft ||
                savedRef.current
            ) {
                return;
            }

            await activeStore
                .saveFuelLogDraft(
                    actorId,
                    request.id,
                    currentDraftSnapshot(overrides),
                )
                .catch(() => undefined);
        },
        [activeStore, actorId, currentDraftSnapshot, request.id],
    );

    useEffect(() => {
        if (actorId === undefined || !activeStore?.loadFuelLogDraft) {
            return;
        }

        let ignore = false;
        const initialStation = request.authorized_station_name ?? '';

        void activeStore
            .loadFuelLogDraft(actorId, request.id)
            .then((saved) => {
                if (ignore || !saved) {
                    return;
                }

                // Whatever was typed while this loaded wins; the draft fills
                // in the rest. The receipt controls stay locked until then.
                setQuantity((typed) => typed || (saved.quantity ?? ''));
                setMeter((typed) => typed || (saved.meter ?? ''));
                setCost((typed) => typed || (saved.cost ?? ''));
                setStation((typed) =>
                    typed !== initialStation
                        ? typed
                        : saved.station || initialStation,
                );
                setReceiptNumber(
                    (typed) => typed || (saved.receiptNumber ?? ''),
                );
                setRemarks((typed) => typed || (saved.remarks ?? ''));
                setReceipt(saved.receipt ?? null);
                setNoReceiptReason(
                    saved.receipt
                        ? null
                        : (saved.noReceiptReason ??
                              (isBowser ? 'on_site_bowser' : null)),
                );
                setNoReceiptNote(saved.noReceiptNote ?? '');
            })
            .catch(() => undefined)
            .finally(() => {
                if (!ignore) {
                    setDraftLoaded(true);
                }
            });

        return () => {
            ignore = true;
        };
    }, [
        activeStore,
        actorId,
        isBowser,
        request.authorized_station_name,
        request.id,
    ]);

    useEffect(() => {
        if (
            actorId === undefined ||
            !activeStore?.saveFuelLogDraft ||
            !isDraftReady ||
            !dirtyRef.current ||
            savedRef.current
        ) {
            return;
        }

        const timer = setTimeout(() => {
            void persistDraftNow();
        }, 250);

        return () => clearTimeout(timer);
    }, [
        activeStore,
        actorId,
        cost,
        isDraftReady,
        meter,
        noReceiptNote,
        noReceiptReason,
        persistDraftNow,
        quantity,
        receipt,
        receiptNumber,
        remarks,
        station,
    ]);

    const meterType = request.asset?.meter_type;
    const hours = meterType === 'hour_meter' || meterType === 'engine_hours';
    const metered =
        hours || meterType === 'odometer' || meterType === 'odometer_km';
    const reasonLabel = fuelNoReceiptReasons.find(
        (reason) => reason.value === noReceiptReason,
    )?.label;
    const locked = busy || picking;
    const receiptLocked = locked || !isDraftReady;

    const requestedLitres = Number(request.quantity_litres);
    const enteredLitres = quantity.trim() ? Number(quantity) : undefined;
    const overPoCap =
        isPetron &&
        enteredLitres !== undefined &&
        Number.isFinite(enteredLitres) &&
        Number.isFinite(requestedLitres) &&
        enteredLitres > requestedLitres;

    const rawLastMeter = request.asset?.meter_value;
    const lastMeter =
        rawLastMeter !== null &&
        rawLastMeter !== undefined &&
        String(rawLastMeter).trim() !== ''
            ? Number(rawLastMeter)
            : undefined;
    const enteredMeter = meter.trim() ? Number(meter) : undefined;
    const meterBelowLast =
        metered &&
        enteredMeter !== undefined &&
        lastMeter !== undefined &&
        Number.isFinite(enteredMeter) &&
        Number.isFinite(lastMeter) &&
        enteredMeter < lastMeter;

    const stationInline = isOtherRetail && !request.authorized_station_name;
    const showStationSummary = !stationInline && station.trim().length > 0;
    const contextHeader = buildContextHeader(request);
    const receiptHeading = isPetron
        ? 'Petron charge slip photo'
        : isBowser
          ? 'Bowser slip'
          : isOtherRetail
            ? 'Official Receipt (OR) photo'
            : 'Receipt photo';

    const attach = async (source: 'camera' | 'gallery') => {
        // Saving the draft takes a moment; a second tap must not open a
        // second camera.
        if (pickingRef.current) {
            return;
        }

        pickingRef.current = true;
        setPicking(true);

        try {
            // Flush draft before launching Android camera Activity so low-RAM
            // background kills never lose typed pump-side fields.
            if (dirtyRef.current) {
                await persistDraftNow();
            }

            const photo = await pickReceipt(source);

            if (photo) {
                markDirty();
                setReceipt(photo);
                setNoReceiptReason(null);
                setErrors((current) => ({
                    ...current,
                    receipt: undefined,
                    note: undefined,
                }));
                await persistDraftNow({
                    receipt: {
                        uri: photo.uri,
                        fileName: photo.fileName,
                        fileSize: photo.fileSize,
                    },
                    noReceiptReason: null,
                });
            }
        } catch {
            Alert.alert(
                'Could not attach the photo',
                'Try again, or choose why there is no receipt.',
            );
        } finally {
            pickingRef.current = false;
            setPicking(false);
        }
    };

    const validate = (): LogFieldErrors => {
        const next: LogFieldErrors = {};
        const liters = Number(quantity);
        const reading = meter.trim() ? Number(meter) : undefined;
        const total = cost.trim() ? Number(cost) : undefined;

        if (!receipt && noReceiptReason === null && !isBowser) {
            next.receipt =
                'Attach the receipt photo, or choose why there is no receipt.';
        } else if (
            !receipt &&
            noReceiptReason === 'other' &&
            !noReceiptNote.trim()
        ) {
            next.note = 'Explain why there is no receipt.';
        }

        if (receipt?.fileSize && receipt.fileSize > MAX_RECEIPT_BYTES) {
            next.receipt = 'Choose a receipt photo smaller than 15 MB.';
        }

        if (
            quantity.trim() === '' ||
            !Number.isFinite(liters) ||
            liters < 0.01 ||
            liters > 100000
        ) {
            next.quantity = 'Enter the litres actually received.';
        }

        if (
            metered &&
            (reading === undefined ||
                !Number.isFinite(reading) ||
                reading < 0 ||
                (!hours && !Number.isInteger(reading)))
        ) {
            next.meter = hours
                ? 'Enter the engine hour reading.'
                : 'Enter a whole-number odometer reading in km.';
        }

        if (total !== undefined && (!Number.isFinite(total) || total < 0)) {
            next.cost = 'Enter a valid total cost in PHP.';
        }

        return next;
    };

    const save = async () => {
        const next = validate();
        setErrors(next);

        if (Object.keys(next).length > 0) {
            if (next.cost && isBowser) {
                setMoreOpen(true);
            }

            return;
        }

        const reading = meter.trim() ? Number(meter) : undefined;
        const total = cost.trim() ? Number(cost) : undefined;
        const name = receipt?.fileName ?? 'fuel-receipt.jpg';
        const resolvedNoReceiptReason =
            !receipt &&
            (noReceiptReason ?? (isBowser ? 'on_site_bowser' : null));

        const saved = await onSave(
            {
                quantity_litres: Number(quantity),
                dispensed_at: new Date().toISOString(),
                ...(metered && reading !== undefined
                    ? hours
                        ? { hour_meter: reading }
                        : { odometer_km: reading }
                    : {}),
                ...(total !== undefined ? { total_cost: total } : {}),
                ...(station.trim() ? { fuel_station: station.trim() } : {}),
                ...(receiptNumber.trim()
                    ? { receipt_number: receiptNumber.trim() }
                    : {}),
                ...(remarks.trim() ? { remarks: remarks.trim() } : {}),
                ...(resolvedNoReceiptReason
                    ? {
                          no_receipt_reason: resolvedNoReceiptReason,
                          ...(noReceiptNote.trim()
                              ? { no_receipt_note: noReceiptNote.trim() }
                              : {}),
                      }
                    : {}),
            },
            receipt
                ? { uri: receipt.uri, name, type: mimeFor(name) }
                : undefined,
        );

        if (saved) {
            savedRef.current = true;

            if (actorId !== undefined && activeStore?.clearFuelLogDraft) {
                await activeStore
                    .clearFuelLogDraft(actorId, request.id)
                    .catch(() => undefined);
            }
        }
    };

    const showBowserConfirmedCard =
        isBowser && !receipt && noReceiptReason === 'on_site_bowser';

    return {
        request,
        busy,
        isOnline,
        outboxReady,
        actorId,
        draftStore,
        onSave,
        onCancel,
        theme,
        poExpired,
        fuelSource,
        isPetron,
        isBowser,
        isOtherRetail,
        activeStore,
        quantity,
        setQuantity,
        meter,
        setMeter,
        cost,
        setCost,
        station,
        setStation,
        receiptNumber,
        setReceiptNumber,
        remarks,
        setRemarks,
        moreOpen,
        setMoreOpen,
        receipt,
        setReceipt,
        picking,
        setPicking,
        reasonSheet,
        setReasonSheet,
        noReceiptReason,
        setNoReceiptReason,
        noReceiptNote,
        setNoReceiptNote,
        errors,
        setErrors,
        draftLoaded,
        setDraftLoaded,
        isDraftReady,
        dirtyRef,
        savedRef,
        markDirty,
        currentDraftSnapshot,
        persistDraftNow,
        meterType,
        hours,
        metered,
        reasonLabel,
        locked,
        receiptLocked,
        requestedLitres,
        enteredLitres,
        overPoCap,
        rawLastMeter,
        lastMeter,
        enteredMeter,
        meterBelowLast,
        stationInline,
        showStationSummary,
        contextHeader,
        receiptHeading,
        attach,
        validate,
        save,
        showBowserConfirmedCard,
    };
}

export type FuelLogFormState = ReturnType<typeof useFuelLogForm>;
