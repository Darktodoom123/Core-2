import * as ImagePicker from 'expo-image-picker';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { fuelDraftStore } from '../../storage/fuelDraftStore';
import type {
    FuelDraftStore,
    FuelLogDraft,
} from '../../storage/fuelDraftStore';
import { useTheme } from '../../theme';
import { fuelNoReceiptReasons, fuelSourceShortLabels } from '../../types/fuel';
import type {
    FuelNoReceiptReason,
    FuelReceiptUpload,
    MobileFuelRequest,
    RecordFuelPayload,
} from '../../types/fuel';
import type { PhotoAttachment } from '../attachments/PhotoAttachmentPicker';
import { Icon } from '../common/Icon';
import { isFuelPoExpired } from './fuel-authorization-card';
import {
    FuelBanner,
    FuelButton,
    FuelConnectionPill,
    FuelField,
    FuelFieldError,
    FuelSheet,
    FuelSheetOption,
    FuelUnitField,
    fuelStyles,
} from './fuel-controls';
import { ExpiredPoPill, FuelStatusPill } from './fuel-request-detail';

type LogFieldErrors = Partial<
    Record<'receipt' | 'quantity' | 'meter' | 'cost' | 'note', string>
>;

const MAX_RECEIPT_BYTES = 15 * 1024 * 1024;

async function pickReceipt(
    source: 'camera' | 'gallery',
): Promise<PhotoAttachment | null> {
    const permission =
        source === 'camera'
            ? await ImagePicker.requestCameraPermissionsAsync()
            : await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (permission.status !== 'granted') {
        Alert.alert(
            source === 'camera'
                ? 'Camera permission required'
                : 'Photo permission required',
            'Allow access in device settings to attach the fuel receipt.',
        );

        return null;
    }

    const launch =
        source === 'camera'
            ? ImagePicker.launchCameraAsync
            : ImagePicker.launchImageLibraryAsync;
    const result = await launch({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.7,
    });
    const asset = result.canceled ? undefined : result.assets?.[0];

    if (!asset) {
        return null;
    }

    return {
        uri: asset.uri,
        fileName: asset.fileName || `fuel-receipt-${Date.now()}.jpg`,
        fileSize: asset.fileSize,
    };
}

function mimeFor(name: string): string {
    const extension = name.split('.').pop()?.toLowerCase();

    return extension === 'png'
        ? 'image/png'
        : extension === 'webp'
          ? 'image/webp'
          : 'image/jpeg';
}

function buildContextHeader(request: MobileFuelRequest): string {
    const sourceShort =
        request.fuel_source_short_label ??
        (request.fuel_source
            ? fuelSourceShortLabels[request.fuel_source]
            : null);

    if (request.po_number && request.authorized_station_name) {
        return `${request.po_number} · ${request.authorized_station_name}`;
    }

    if (request.po_number) {
        return request.po_number;
    }

    if (sourceShort && request.authorized_station_name) {
        return `${sourceShort} · ${request.authorized_station_name}`;
    }

    if (request.authorized_station_name) {
        return request.authorized_station_name;
    }

    if (sourceShort) {
        return sourceShort;
    }

    return 'Approved request';
}

export function FuelLogForm({
    request,
    busy,
    isOnline,
    outboxReady,
    actorId,
    draftStore,
    onSave,
    onCancel,
}: {
    request: MobileFuelRequest;
    busy: boolean;
    isOnline: boolean;
    outboxReady: boolean;
    actorId?: number;
    draftStore?: FuelDraftStore;
    onSave: (
        payload: RecordFuelPayload,
        receipt?: FuelReceiptUpload,
    ) => Promise<boolean>;
    onCancel: () => void;
}) {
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

        void activeStore
            .loadFuelLogDraft(actorId, request.id)
            .then((saved) => {
                if (ignore || !saved || dirtyRef.current) {
                    return;
                }

                setQuantity(saved.quantity ?? '');
                setMeter(saved.meter ?? '');
                setCost(saved.cost ?? '');
                setStation(
                    saved.station || request.authorized_station_name || '',
                );
                setReceiptNumber(saved.receiptNumber ?? '');
                setRemarks(saved.remarks ?? '');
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
        // Flush draft before launching Android camera Activity so low-RAM
        // background kills never lose typed pump-side fields.
        if (dirtyRef.current) {
            await persistDraftNow();
        }

        setPicking(true);

        try {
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

    return (
        <View style={fuelStyles.section} testID="fuel-log-form">
            <Text
                style={[fuelStyles.title, { color: theme.textPrimary }]}
                accessibilityRole="header"
            >
                Record refueling
            </Text>
            <FuelConnectionPill online={isOnline} />
            {poExpired ? (
                <FuelBanner
                    tone="warning"
                    message="PO expired - recording will be flagged for office review unless dispensed before expiry."
                    testID="fuel-log-expired-po-warning"
                />
            ) : null}

            <View
                style={[
                    fuelStyles.card,
                    styles.context,
                    {
                        backgroundColor: theme.surface,
                        borderColor: theme.border,
                    },
                ]}
            >
                <View style={{ flex: 1, gap: 6 }}>
                    {poExpired ? (
                        <ExpiredPoPill />
                    ) : (
                        <FuelStatusPill status="verified" />
                    )}
                    <Text
                        style={[styles.reference, { color: theme.textPrimary }]}
                        testID="fuel-log-context-header"
                    >
                        {contextHeader}
                    </Text>
                    <Text
                        style={{
                            color: theme.textPrimary,
                            fontSize: 14,
                            fontWeight: '600',
                        }}
                        testID="fuel-log-context-cap"
                    >
                        Up to {request.quantity_litres} L{' '}
                        {request.fuel_type === 'diesel' ? 'diesel' : 'gasoline'}
                        {request.asset ? ` · ${request.asset.code}` : ''}
                        {request.job ? ` · ${request.job.reference}` : ''}
                    </Text>
                    <Text
                        selectable
                        style={[
                            styles.referenceCode,
                            { color: theme.textSecondary },
                        ]}
                        testID="fuel-log-request-reference"
                    >
                        {request.reference}
                    </Text>
                </View>
                <Icon
                    name={request.asset ? 'crane' : 'fuel'}
                    size={40}
                    color={theme.textSecondary}
                />
            </View>

            <Text
                accessibilityRole="header"
                style={[styles.group, { color: theme.textSecondary }]}
            >
                What you received
            </Text>

            <View style={{ gap: 6 }}>
                <FuelUnitField
                    label="Actual quantity"
                    unit="L"
                    testID="fuel-actual-quantity-input"
                    value={quantity}
                    onChangeText={(value) => {
                        markDirty();
                        setQuantity(value);
                    }}
                    keyboardType="decimal-pad"
                    editable={!locked}
                    error={errors.quantity}
                    helper={
                        isPetron
                            ? `PO cap: ${request.quantity_litres} L. Enter litres dispensed.`
                            : `Requested ${request.quantity_litres} L. Enter what was actually dispensed.`
                    }
                />
                {overPoCap ? (
                    <View
                        style={fuelStyles.inlineRow}
                        testID="fuel-quantity-over-cap-warning"
                    >
                        <Icon
                            name="alert"
                            size={16}
                            color={theme.warningOrangeText}
                        />
                        <Text
                            style={{
                                color: theme.warningOrangeText,
                                fontSize: 13,
                                flex: 1,
                            }}
                        >
                            Exceeds the {request.quantity_litres} L PO cap. You
                            can still save; the office will review the variance.
                        </Text>
                    </View>
                ) : null}
            </View>

            {metered && (
                <View style={{ gap: 6 }}>
                    <FuelUnitField
                        label={hours ? 'Engine hours' : 'Odometer (km)'}
                        unit={hours ? 'hr' : 'km'}
                        testID="fuel-meter-input"
                        value={meter}
                        onChangeText={(value) => {
                            markDirty();
                            setMeter(value);
                        }}
                        keyboardType={hours ? 'decimal-pad' : 'number-pad'}
                        editable={!locked}
                        error={errors.meter}
                        helper={
                            request.asset?.meter_value !== null &&
                            request.asset?.meter_value !== undefined
                                ? `Last recorded: ${request.asset.meter_value} ${hours ? 'hr' : 'km'}`
                                : undefined
                        }
                    />
                    {meterBelowLast ? (
                        <View
                            style={fuelStyles.inlineRow}
                            testID="fuel-meter-below-last-warning"
                        >
                            <Icon
                                name="alert"
                                size={16}
                                color={theme.warningOrangeText}
                            />
                            <Text
                                style={{
                                    color: theme.warningOrangeText,
                                    fontSize: 13,
                                    flex: 1,
                                }}
                            >
                                Lower than last recorded{' '}
                                {request.asset?.meter_value}{' '}
                                {hours ? 'hr' : 'km'}. Double-check the reading
                                — you can still save.
                            </Text>
                        </View>
                    ) : null}
                </View>
            )}

            {!isBowser && (
                <FuelUnitField
                    label={
                        isPetron
                            ? 'Charge slip total'
                            : isOtherRetail
                              ? 'Total cost (OR)'
                              : 'Total cost'
                    }
                    optional
                    unit="PHP"
                    testID="fuel-cost-input"
                    value={cost}
                    onChangeText={(value) => {
                        markDirty();
                        setCost(value);
                    }}
                    keyboardType="decimal-pad"
                    editable={!locked}
                    error={errors.cost}
                    helper={
                        isPetron
                            ? 'Leave blank if your Petron slip shows litres only.'
                            : undefined
                    }
                />
            )}

            <View style={fuelStyles.field}>
                <Text style={[styles.group, { color: theme.textPrimary }]}>
                    {receiptHeading}
                </Text>
                <View
                    style={[
                        fuelStyles.card,
                        {
                            backgroundColor: showBowserConfirmedCard
                                ? theme.successEmeraldLight
                                : theme.surface,
                            borderColor: errors.receipt
                                ? theme.hazardRed
                                : showBowserConfirmedCard
                                  ? theme.successEmerald
                                  : theme.border,
                            borderWidth: errors.receipt ? 2 : 1,
                        },
                    ]}
                    testID="fuel-receipt-picker"
                >
                    {receipt ? (
                        <View style={styles.attached}>
                            <Image
                                source={{ uri: receipt.uri }}
                                style={styles.thumb}
                                accessibilityLabel="Receipt photo preview"
                            />
                            <View style={{ flex: 1, gap: 8 }}>
                                <View style={fuelStyles.inlineRow}>
                                    <Icon
                                        name="check-circle"
                                        size={18}
                                        color={theme.successEmerald}
                                    />
                                    <Text
                                        style={{
                                            color: theme.textPrimary,
                                            fontWeight: '700',
                                            flex: 1,
                                        }}
                                        numberOfLines={1}
                                        ellipsizeMode="middle"
                                    >
                                        Photo attached · {receipt.fileName}
                                    </Text>
                                </View>
                                <View style={{ flexDirection: 'row', gap: 8 }}>
                                    <SmallAction
                                        icon="camera"
                                        title="Retake"
                                        onPress={() => void attach('camera')}
                                        disabled={locked}
                                        testID="fuel-receipt-retake"
                                    />
                                    <SmallAction
                                        icon="trash"
                                        title="Remove"
                                        onPress={() => {
                                            markDirty();
                                            setReceipt(null);
                                            const nextReason = isBowser
                                                ? 'on_site_bowser'
                                                : null;
                                            setNoReceiptReason(nextReason);
                                            void persistDraftNow({
                                                receipt: null,
                                                noReceiptReason: nextReason,
                                            });
                                        }}
                                        disabled={locked}
                                        testID="fuel-receipt-remove"
                                    />
                                </View>
                            </View>
                        </View>
                    ) : showBowserConfirmedCard ? (
                        <View
                            style={{ gap: 12 }}
                            testID="fuel-bowser-no-receipt-card"
                        >
                            <View style={fuelStyles.inlineRow}>
                                <Icon
                                    name="check-circle"
                                    size={18}
                                    color={theme.successEmeraldText}
                                />
                                <Text
                                    style={{
                                        color: theme.successEmeraldText,
                                        fontWeight: '700',
                                        fontSize: 14,
                                        flex: 1,
                                    }}
                                >
                                    On-site bowser — no retail receipt required
                                </Text>
                            </View>
                            <FuelField
                                label="Bowser sheet / log # (optional)"
                                value={receiptNumber}
                                onChangeText={(value) => {
                                    markDirty();
                                    setReceiptNumber(value);
                                }}
                                maxLength={64}
                                autoCapitalize="characters"
                                editable={!locked}
                                placeholder="e.g. BWS-2026-041"
                                testID="fuel-bowser-sheet-input"
                            />
                            <FuelButton
                                title="Attach bowser slip photo (optional)"
                                onPress={() => void attach('camera')}
                                disabled={locked}
                                testID="fuel-bowser-attach-photo"
                            />
                        </View>
                    ) : noReceiptReason ? (
                        <View style={{ gap: 10 }}>
                            <View style={fuelStyles.inlineRow}>
                                <Icon
                                    name="alert"
                                    size={18}
                                    color={theme.textPrimary}
                                />
                                <Text
                                    style={{
                                        color: theme.textPrimary,
                                        fontWeight: '700',
                                        flex: 1,
                                    }}
                                >
                                    No receipt: {reasonLabel}
                                </Text>
                            </View>
                            <Text
                                style={{
                                    color: theme.textSecondary,
                                    fontSize: 13,
                                }}
                            >
                                The office reviews every refuel logged without a
                                receipt.
                            </Text>
                            <FuelField
                                label={
                                    noReceiptReason === 'other'
                                        ? 'Explain (required)'
                                        : 'Details (optional)'
                                }
                                value={noReceiptNote}
                                onChangeText={(value) => {
                                    markDirty();
                                    setNoReceiptNote(value);
                                }}
                                maxLength={2000}
                                multiline
                                editable={!locked}
                                error={errors.note}
                                placeholder="e.g. Bowser sheet number"
                            />
                        </View>
                    ) : (
                        <View style={{ gap: 10 }}>
                            <Text
                                style={{
                                    color: theme.textSecondary,
                                    fontSize: 13,
                                }}
                            >
                                {isPetron
                                    ? 'Photograph the Petron charge slip so the PO number, litres, and date are readable.'
                                    : 'Photograph the whole receipt so the amount and date are readable.'}
                            </Text>
                            <View style={{ flexDirection: 'row', gap: 8 }}>
                                <View style={{ flex: 1 }}>
                                    <FuelButton
                                        title="Take photo"
                                        onPress={() => void attach('camera')}
                                        disabled={locked}
                                        testID="fuel-receipt-picker-take-photo"
                                    />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <FuelButton
                                        title="Choose photo"
                                        onPress={() => void attach('gallery')}
                                        disabled={locked}
                                        testID="fuel-receipt-picker-choose-gallery"
                                    />
                                </View>
                            </View>
                        </View>
                    )}
                    {!receipt && !showBowserConfirmedCard && (
                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={
                                noReceiptReason
                                    ? 'Change no-receipt reason'
                                    : 'No receipt? Choose a reason'
                            }
                            accessibilityState={{ disabled: locked }}
                            onPress={() => setReasonSheet(true)}
                            disabled={locked}
                            testID="fuel-no-receipt-toggle"
                            style={[
                                styles.reasonRow,
                                { borderTopColor: theme.border },
                            ]}
                        >
                            <Text
                                style={{
                                    flex: 1,
                                    color: theme.textPrimary,
                                    fontWeight: '700',
                                    textDecorationLine: 'underline',
                                }}
                            >
                                {noReceiptReason
                                    ? 'Change reason'
                                    : 'No receipt? Choose a reason'}
                            </Text>
                            <Icon
                                name="chevron-right"
                                size={18}
                                color={theme.textSecondary}
                            />
                        </Pressable>
                    )}
                </View>
                <FuelFieldError message={errors.receipt} />
            </View>

            {isPetron ? (
                <FuelField
                    label="Charge slip / Invoice # (optional)"
                    value={receiptNumber}
                    onChangeText={(value) => {
                        markDirty();
                        setReceiptNumber(value);
                    }}
                    maxLength={64}
                    autoCapitalize="characters"
                    editable={!locked}
                    placeholder="e.g. CS-01482"
                    testID="fuel-receipt-number-input"
                />
            ) : null}

            {isOtherRetail ? (
                <>
                    <FuelField
                        label="OR number (optional)"
                        value={receiptNumber}
                        onChangeText={(value) => {
                            markDirty();
                            setReceiptNumber(value);
                        }}
                        maxLength={64}
                        autoCapitalize="characters"
                        editable={!locked}
                        placeholder="e.g. OR-01482"
                        testID="fuel-receipt-number-input"
                    />
                    {stationInline ? (
                        <FuelField
                            label="Station name (optional)"
                            value={station}
                            onChangeText={(value) => {
                                markDirty();
                                setStation(value);
                            }}
                            maxLength={255}
                            editable={!locked}
                            placeholder="e.g. Shell C-5 Taguig"
                            testID="fuel-station-inline-input"
                        />
                    ) : null}
                </>
            ) : null}

            <Pressable
                accessibilityLabel="More details"
                accessibilityRole="button"
                accessibilityState={{ expanded: moreOpen }}
                onPress={() => setMoreOpen((open) => !open)}
                style={[styles.moreRow, { borderColor: theme.border }]}
                testID="fuel-log-more-details"
            >
                <View style={{ flex: 1, gap: 2, paddingVertical: 8 }}>
                    <Text
                        style={[styles.moreText, { color: theme.textPrimary }]}
                    >
                        More details
                    </Text>
                    {showStationSummary ? (
                        <Text
                            numberOfLines={1}
                            style={{
                                color: theme.textSecondary,
                                fontSize: 13,
                            }}
                            testID="fuel-more-details-station-summary"
                        >
                            Station: {station.trim()}
                        </Text>
                    ) : null}
                </View>
                <Icon
                    color={theme.textSecondary}
                    name={moreOpen ? 'chevron-up' : 'chevron-down'}
                    size={20}
                />
            </Pressable>
            {moreOpen ? (
                <>
                    {isBowser ? (
                        <FuelUnitField
                            label="Total cost"
                            optional
                            unit="PHP"
                            testID="fuel-cost-input"
                            value={cost}
                            onChangeText={(value) => {
                                markDirty();
                                setCost(value);
                            }}
                            keyboardType="decimal-pad"
                            editable={!locked}
                            error={errors.cost}
                        />
                    ) : null}
                    {!stationInline ? (
                        <FuelField
                            label={
                                fuelSource === null
                                    ? 'Fuel source'
                                    : 'Fuel station'
                            }
                            testID="fuel-station-more-input"
                            value={station}
                            onChangeText={(value) => {
                                markDirty();
                                setStation(value);
                            }}
                            maxLength={255}
                            editable={!locked}
                            placeholder="e.g. On-site bowser 04"
                        />
                    ) : null}
                    {fuelSource === null ? (
                        <FuelField
                            label="Receipt number"
                            value={receiptNumber}
                            onChangeText={(value) => {
                                markDirty();
                                setReceiptNumber(value);
                            }}
                            maxLength={64}
                            autoCapitalize="characters"
                            editable={!locked}
                            placeholder="e.g. OR-01482"
                        />
                    ) : null}
                    <FuelField
                        label="Remarks"
                        value={remarks}
                        onChangeText={(value) => {
                            markDirty();
                            setRemarks(value);
                        }}
                        maxLength={2000}
                        multiline
                        editable={!locked}
                        placeholder="Anything the office should know"
                    />
                </>
            ) : null}

            <View style={{ gap: 10 }}>
                <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
                    {isOnline
                        ? 'Creates a permanent fuel log. The receipt is attached as evidence for the office.'
                        : 'Creates a permanent fuel log. Saved on this device with the receipt and uploaded when you reconnect.'}
                </Text>
                <FuelButton
                    title={busy ? 'Saving refueling…' : 'Save refueling'}
                    primary
                    onPress={() => void save()}
                    disabled={locked || !outboxReady}
                    testID="fuel-save-log-button"
                />
                <FuelButton title="Cancel" onPress={onCancel} disabled={busy} />
            </View>

            <FuelSheet
                visible={reasonSheet}
                title="Why is there no receipt?"
                onClose={() => setReasonSheet(false)}
                testID="fuel-no-receipt-sheet"
            >
                {fuelNoReceiptReasons.map((reason) => (
                    <FuelSheetOption
                        key={reason.value}
                        title={reason.label}
                        hint={
                            reason.value === 'other'
                                ? 'You will be asked to explain.'
                                : undefined
                        }
                        selected={noReceiptReason === reason.value}
                        onPress={() => {
                            markDirty();
                            setNoReceiptReason(reason.value);
                            setErrors((current) => ({
                                ...current,
                                receipt: undefined,
                            }));
                            setReasonSheet(false);
                        }}
                        testID={`fuel-no-receipt-${reason.value}`}
                    />
                ))}
                {noReceiptReason && (
                    <FuelButton
                        title="I have a receipt after all"
                        onPress={() => {
                            markDirty();
                            setNoReceiptReason(null);
                            setNoReceiptNote('');
                            setReasonSheet(false);
                        }}
                    />
                )}
            </FuelSheet>
        </View>
    );
}

function SmallAction({
    icon,
    title,
    onPress,
    disabled,
    testID,
}: {
    icon: 'camera' | 'trash';
    title: string;
    onPress: () => void;
    disabled: boolean;
    testID: string;
}) {
    const { theme } = useTheme();

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${title} receipt photo`}
            accessibilityState={{ disabled }}
            onPress={onPress}
            disabled={disabled}
            testID={testID}
            style={({ pressed }) => [
                styles.smallAction,
                { borderColor: theme.borderStrong },
                (pressed || disabled) && { opacity: disabled ? 0.5 : 0.8 },
            ]}
        >
            <Icon name={icon} size={16} color={theme.textPrimary} />
            <Text style={{ color: theme.textPrimary, fontWeight: '700' }}>
                {title}
            </Text>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    moreRow: {
        alignItems: 'center',
        borderBottomWidth: 1,
        borderTopWidth: 1,
        flexDirection: 'row',
        justifyContent: 'space-between',
        minHeight: 56,
    },
    moreText: {
        fontSize: 16,
        fontWeight: '500',
    },
    context: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    reference: { fontSize: 18, fontWeight: '700' },
    referenceCode: { fontSize: 12, fontWeight: '500' },
    group: { fontSize: 15, fontWeight: '700' },
    attached: { flexDirection: 'row', gap: 12, alignItems: 'center' },
    thumb: { width: 72, height: 88, borderRadius: 8 },
    reasonRow: {
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 48,
        borderTopWidth: 1,
        paddingTop: 6,
    },
    smallAction: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        minHeight: 48,
        paddingHorizontal: 12,
        borderRadius: 8,
        borderWidth: 1,
    },
});
