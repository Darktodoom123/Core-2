import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from 'react-native';
import type { PhotoAttachment } from '../components/attachments/PhotoAttachmentPicker';
import { PhotoAttachmentPicker } from '../components/attachments/PhotoAttachmentPicker';
import { createSelectionStyles } from '../components/common/selection';
import { TileScreenHeader } from '../components/layout/tile-screen-header';
import { DigitalSignatureModal } from '../components/signature/DigitalSignatureModal';
import { signaturePngDataUri } from '../components/signature/signature-png';
import type { FieldApiClient } from '../services/apiClient';
import { durableAttachmentStorage } from '../services/durableAttachmentStorage';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors } from '../theme';
import type { AssetAssignment, DispatchJob } from '../types';
import { checkHandoverForm } from './rental/handover-form';
import {
    HandoverSyncBanner,
    ReadingField,
    SectionHeading,
    Segments,
    SignOffFields,
    UnitClientRow,
} from './rental/handover-sections';

const MAX_PHOTOS = 4;

type HandoverAssetOption = Pick<
    AssetAssignment,
    'operational_asset_id' | 'asset_code' | 'asset_name'
>;

interface RentalReservationOption {
    reservationId: number;
    jobId: number;
    reference: string;
    client: string;
    statusLabel: string;
    isCompleted: boolean;
    suggestedMode: 'checkout' | 'return';
    assets: HandoverAssetOption[];
}

function parseReservationId(value: string | number | undefined): number | null {
    if (typeof value === 'number' && Number.isFinite(value)) {
        return value;
    }

    if (typeof value === 'string' && value.trim().length > 0) {
        const parsed = parseInt(value, 10);

        return Number.isFinite(parsed) ? parsed : null;
    }

    return null;
}

function toReservationOption(job: DispatchJob): RentalReservationOption | null {
    if (
        job.source?.type !== 'rental_reservation' ||
        typeof job.source.id !== 'number' ||
        job.status?.value === 'cancelled'
    ) {
        return null;
    }

    const isCompleted =
        job.status?.value === 'completed' || Boolean(job.completed_at);

    return {
        reservationId: job.source.id,
        jobId: job.id,
        reference: job.source.reference || job.reference,
        client: job.client,
        statusLabel:
            job.status?.label || (isCompleted ? 'Completed' : 'Active'),
        isCompleted,
        suggestedMode: isCompleted ? 'return' : 'checkout',
        assets: (job.asset_assignments ?? []).map((asset) => ({
            operational_asset_id: asset.operational_asset_id,
            asset_code: asset.asset_code,
            asset_name: asset.asset_name,
        })),
    };
}

export interface RentalHandoverScreenProps {
    jobId?: number;
    reservationId?: string | number;
    reservationReference?: string;
    clientName?: string;
    assetId?: number;
    assetName?: string;
    assetCode?: string;
    assignedAssets?: HandoverAssetOption[];
    rentalJobs?: DispatchJob[];
    apiClient?: Pick<FieldApiClient, 'fetchJobHistory'>;
    actorId?: number | string;
    mode?: 'checkout' | 'return';
    syncStatus?:
        'idle' | 'saving' | 'queued' | 'submitting' | 'success' | 'failed';
    syncErrorMessage?: string | null;
    onBack?: () => void;
    onCompleteCheckout?: (data: RentalCheckoutData) => void | Promise<void>;
    onCompleteReturn?: (data: RentalReturnData) => void | Promise<void>;
    onRetrySync?: () => void;
}

export interface RentalCheckoutData {
    jobId?: number;
    reservationId?: number;
    assetId?: number;
    hourMeter: number;
    fuelLevelPercent: number;
    conditionAssessment?: 'excellent' | 'good' | 'fair' | 'poor';
    conditionNotes?: string;
    damageNoted?: boolean;
    damageNotes?: string;
    photos: PhotoAttachment[];
    signatureBase64?: string;
    signeeName: string;
    signeeRole?: string;
}

export interface RentalReturnData {
    jobId?: number;
    reservationId?: number;
    assetId?: number;
    hourMeter: number;
    fuelLevelPercent: number;
    conditionAssessment?: 'excellent' | 'good' | 'fair' | 'poor';
    conditionNotes?: string;
    damageNoted: boolean;
    damageNotes?: string;
    photos: PhotoAttachment[];
    signatureBase64?: string;
    signeeName: string;
    signeeRole?: string;
}

export const RentalHandoverScreen: React.FC<RentalHandoverScreenProps> = ({
    jobId,
    reservationId,
    reservationReference = '',
    clientName = '',
    assetId,
    assetName = '',
    assetCode = '',
    assignedAssets = [],
    rentalJobs,
    apiClient,
    actorId = '1',
    mode: initialMode = 'checkout',
    syncStatus: propSyncStatus,
    syncErrorMessage: propSyncErrorMessage,
    onBack,
    onCompleteCheckout,
    onCompleteReturn,
    onRetrySync,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const selection = useThemedStyles(createSelectionStyles);
    const propReservationId = parseReservationId(reservationId);
    const needsReservationPicker =
        propReservationId === null &&
        (rentalJobs !== undefined || apiClient !== undefined);
    const [historyRentalJobs, setHistoryRentalJobs] = useState<DispatchJob[]>(
        [],
    );
    const [loadingHistory, setLoadingHistory] = useState(
        Boolean(needsReservationPicker && apiClient?.fetchJobHistory),
    );

    useEffect(() => {
        if (!needsReservationPicker || !apiClient?.fetchJobHistory) {
            return;
        }

        let cancelled = false;

        apiClient
            .fetchJobHistory(1, 30)
            .then((page) => {
                if (cancelled) {
                    return;
                }

                setHistoryRentalJobs(
                    (page.items ?? []).filter(
                        (job) => job.source?.type === 'rental_reservation',
                    ),
                );
            })
            .catch(() => {
                // Offline or transient history fetch error: live rentalJobs remain usable.
            })
            .finally(() => {
                if (!cancelled) {
                    setLoadingHistory(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [apiClient, needsReservationPicker]);

    const reservationOptions = useMemo<RentalReservationOption[]>(() => {
        if (!needsReservationPicker) {
            return [];
        }

        const byReservationId = new Map<number, RentalReservationOption>();

        for (const job of rentalJobs ?? []) {
            const option = toReservationOption(job);

            if (option && !byReservationId.has(option.reservationId)) {
                byReservationId.set(option.reservationId, option);
            }
        }

        for (const job of historyRentalJobs) {
            const option = toReservationOption(job);

            if (option && !byReservationId.has(option.reservationId)) {
                byReservationId.set(option.reservationId, option);
            }
        }

        return Array.from(byReservationId.values());
    }, [historyRentalJobs, needsReservationPicker, rentalJobs]);

    const [selectedReservationId, setSelectedReservationId] = useState<
        number | null
    >(() =>
        propReservationId !== null
            ? propReservationId
            : reservationOptions.length === 1
              ? reservationOptions[0].reservationId
              : null,
    );
    const [reservationSelectionError, setReservationSelectionError] = useState<
        string | null
    >(null);
    const [userToggledMode, setUserToggledMode] = useState(false);
    const [mode, setMode] = useState<'checkout' | 'return'>(() => {
        if (propReservationId === null && reservationOptions.length === 1) {
            return reservationOptions[0].suggestedMode;
        }

        return initialMode;
    });
    // Read off the machine by the operator; never pre-filled.
    const [hourMeter, setHourMeter] = useState('');
    const [fuelLevel, setFuelLevel] = useState('');
    const [conditionNotes, setConditionNotes] = useState('');
    const [damageNoted, setDamageNoted] = useState(false);
    const [photos, setPhotos] = useState<PhotoAttachment[]>([]);
    const [signeeName, setSigneeName] = useState('');
    const [signatureModalVisible, setSignatureModalVisible] = useState(false);
    const [signatureCaptured, setSignatureCaptured] = useState(false);
    const [signatureData, setSignatureData] = useState<string | undefined>(
        undefined,
    );
    const [signeeRole, setSigneeRole] = useState('');
    const [formProblems, setFormProblems] = useState<string[]>([]);
    const [localSyncStatus, setLocalSyncStatus] = useState<
        'idle' | 'saving' | 'queued' | 'submitting' | 'success' | 'failed'
    >('idle');
    const [localErrorMessage, setLocalErrorMessage] = useState<string | null>(
        null,
    );

    const activeReservationOption = useMemo(
        () =>
            needsReservationPicker
                ? (reservationOptions.find(
                      (opt) => opt.reservationId === selectedReservationId,
                  ) ?? null)
                : null,
        [needsReservationPicker, reservationOptions, selectedReservationId],
    );

    const effectiveAssignedAssets =
        assignedAssets.length > 0
            ? assignedAssets
            : (activeReservationOption?.assets ?? []);

    const [selectedAssetId, setSelectedAssetId] = useState<number | null>(
        assetId ??
            (effectiveAssignedAssets.length === 1
                ? effectiveAssignedAssets[0].operational_asset_id
                : null),
    );
    const [assetSelectionError, setAssetSelectionError] = useState<
        string | null
    >(null);
    const submitInFlightRef = useRef(false);

    if (
        needsReservationPicker &&
        selectedReservationId === null &&
        reservationOptions.length === 1
    ) {
        const onlyOption = reservationOptions[0];

        setSelectedReservationId(onlyOption.reservationId);

        if (!userToggledMode) {
            setMode(onlyOption.suggestedMode);
        }

        if (onlyOption.assets.length === 1) {
            setSelectedAssetId(onlyOption.assets[0].operational_asset_id);
        }
    }

    const effectiveReservationId =
        propReservationId ?? activeReservationOption?.reservationId;
    const effectiveJobId = jobId ?? activeReservationOption?.jobId;
    const effectiveReservationReference =
        reservationReference || activeReservationOption?.reference || '';
    const effectiveClientName =
        clientName || activeReservationOption?.client || '';

    const selectedAsset = effectiveAssignedAssets.find(
        (asset) => asset.operational_asset_id === selectedAssetId,
    );
    const effectiveAssetCode =
        selectedAsset?.asset_code ??
        (effectiveAssignedAssets.length === 1
            ? effectiveAssignedAssets[0].asset_code
            : assetCode);
    const displayedAssetName =
        selectedAsset?.asset_name ??
        (effectiveAssignedAssets.length > 1
            ? 'Choose the assigned machine covered by this evidence'
            : (effectiveAssignedAssets[0]?.asset_name ?? assetName));

    const activeSyncStatus = propSyncStatus ?? localSyncStatus;
    const isServerConfirmedSuccess = propSyncStatus === 'success';
    const activeErrorMessage = propSyncErrorMessage ?? localErrorMessage;
    const isSubmitting =
        activeSyncStatus === 'submitting' || activeSyncStatus === 'saving';

    const isCheckout = mode === 'checkout';

    const handleSelectReservation = (option: RentalReservationOption) => {
        setSelectedReservationId(option.reservationId);
        setReservationSelectionError(null);
        setMode(option.suggestedMode);
        setSelectedAssetId(
            option.assets.length === 1
                ? option.assets[0].operational_asset_id
                : null,
        );
        setAssetSelectionError(null);
    };

    const handleConfirm = async () => {
        if (submitInFlightRef.current) {
            return;
        }

        if (needsReservationPicker && effectiveReservationId === undefined) {
            setReservationSelectionError(
                'Select the rental reservation covered by this handover before submitting.',
            );

            return;
        }

        setReservationSelectionError(null);

        if (effectiveAssignedAssets.length > 1 && !selectedAsset) {
            setAssetSelectionError(
                'Select the assigned machine covered by this evidence before submitting.',
            );

            return;
        }

        setAssetSelectionError(null);
        const form = checkHandoverForm({
            hourMeter,
            fuelLevel,
            signeeName,
            signatureData,
        });

        if (!form.ok) {
            setFormProblems(form.problems);

            return;
        }

        setFormProblems([]);
        submitInFlightRef.current = true;
        const { values } = form;
        const notes = conditionNotes.trim() || undefined;
        const role = signeeRole.trim() || undefined;

        setLocalSyncStatus('saving');
        setLocalErrorMessage(null);

        try {
            // Durable attachment persistence: copy temporary photos to durable storage before queueing/reporting saved
            const durablePhotos: PhotoAttachment[] = [];

            for (const photo of photos) {
                const stored =
                    await durableAttachmentStorage.saveAttachmentDurably(
                        {
                            uri: photo.uri,
                            base64: photo.base64,
                            fileName: photo.fileName,
                        },
                        actorId,
                    );
                durablePhotos.push({
                    uri: stored.uri,
                    fileName: stored.fileName,
                    fileSize: stored.fileSize ?? photo.fileSize,
                    base64: photo.base64,
                });
            }

            setLocalSyncStatus('submitting');

            const resolvedAssetId =
                selectedAssetId ??
                (effectiveAssignedAssets.length === 1
                    ? effectiveAssignedAssets[0].operational_asset_id
                    : assetId);

            if (isCheckout) {
                await onCompleteCheckout?.({
                    jobId: effectiveJobId,
                    reservationId: effectiveReservationId,
                    assetId: resolvedAssetId,
                    hourMeter: values.hourMeter,
                    fuelLevelPercent: values.fuelLevelPercent,
                    conditionNotes: notes,
                    photos: durablePhotos,
                    signatureBase64: values.signatureBase64,
                    signeeName: values.signeeName,
                    signeeRole: role,
                });
            } else {
                await onCompleteReturn?.({
                    jobId: effectiveJobId,
                    reservationId: effectiveReservationId,
                    assetId: resolvedAssetId,
                    hourMeter: values.hourMeter,
                    fuelLevelPercent: values.fuelLevelPercent,
                    conditionNotes: notes,
                    damageNoted,
                    damageNotes: damageNoted ? notes : undefined,
                    photos: durablePhotos,
                    signatureBase64: values.signatureBase64,
                    signeeName: values.signeeName,
                    signeeRole: role,
                });
            }

            setLocalSyncStatus('queued');
        } catch (err: unknown) {
            setLocalSyncStatus('failed');
            setLocalErrorMessage(
                err instanceof Error
                    ? err.message
                    : 'Handover submission failed.',
            );
        } finally {
            submitInFlightRef.current = false;
        }
    };

    const handleModeChange = (nextMode: 'checkout' | 'return') => {
        if (nextMode === mode) {
            return;
        }

        setUserToggledMode(true);
        setMode(nextMode);
        setLocalSyncStatus('idle');
        setLocalErrorMessage(null);
        setFormProblems([]);
    };

    const retry = () => {
        if (onRetrySync) {
            onRetrySync();
        } else {
            void handleConfirm();
        }
    };

    return (
        <View style={styles.screen} testID="rental-handover-screen">
            <TileScreenHeader
                backAccessibilityLabel="Go back"
                backTestID="rental-back-button"
                context={
                    [effectiveAssetCode, effectiveReservationReference]
                        .filter(Boolean)
                        .join(' · ') || undefined
                }
                onBack={onBack}
                title={isCheckout ? 'Rental checkout' : 'Rental return'}
            />

            <ScrollView
                contentContainerStyle={styles.scrollContent}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
            >
                {needsReservationPicker ? (
                    <View testID="rental-reservation-selector">
                        <SectionHeading
                            note="Required"
                            title="Rental reservation"
                        />
                        {reservationOptions.length > 0 ? (
                            <>
                                <Text style={styles.helper}>
                                    Choose the rental dispatch for checkout or
                                    return evidence.
                                </Text>
                                <View
                                    accessibilityRole="radiogroup"
                                    style={styles.assetList}
                                >
                                    {reservationOptions.map((option, index) => {
                                        const isSelected =
                                            selectedReservationId ===
                                            option.reservationId;

                                        return (
                                            <Pressable
                                                accessibilityLabel={`Select ${option.reference}, ${option.client}`}
                                                accessibilityRole="radio"
                                                accessibilityState={{
                                                    selected: isSelected,
                                                }}
                                                key={option.reservationId}
                                                onPress={() =>
                                                    handleSelectReservation(
                                                        option,
                                                    )
                                                }
                                                style={[
                                                    styles.assetRow,
                                                    index > 0 &&
                                                        styles.assetDivider,
                                                    isSelected &&
                                                        selection.radioRowSelected,
                                                ]}
                                                testID={`rental-reservation-${option.reservationId}`}
                                            >
                                                <View style={styles.flex}>
                                                    <Text
                                                        style={styles.assetCode}
                                                    >
                                                        {option.reference}
                                                    </Text>
                                                    <Text
                                                        numberOfLines={2}
                                                        style={styles.assetName}
                                                    >
                                                        {option.client} ·{' '}
                                                        {option.statusLabel}
                                                    </Text>
                                                </View>
                                                <View
                                                    style={[
                                                        selection.radioRing,
                                                        isSelected &&
                                                            selection.radioRingSelected,
                                                    ]}
                                                >
                                                    {isSelected ? (
                                                        <View
                                                            style={
                                                                selection.radioDot
                                                            }
                                                        />
                                                    ) : null}
                                                </View>
                                            </Pressable>
                                        );
                                    })}
                                </View>
                            </>
                        ) : (
                            <Text
                                style={styles.helper}
                                testID="rental-reservation-empty"
                            >
                                {loadingHistory
                                    ? 'Checking recent rental dispatches…'
                                    : 'No active or recent rental reservations found for your account.'}
                            </Text>
                        )}
                        {reservationSelectionError ? (
                            <Text
                                accessibilityRole="alert"
                                style={styles.error}
                            >
                                {reservationSelectionError}
                            </Text>
                        ) : null}
                    </View>
                ) : null}

                <SectionHeading title="Handover" />
                <Segments
                    onChange={handleModeChange}
                    options={[
                        {
                            value: 'checkout',
                            label: 'Checkout',
                            testID: 'tab-checkout',
                            accessibilityLabel: 'Checkout Handover Tab',
                        },
                        {
                            value: 'return',
                            label: 'Return',
                            testID: 'tab-return',
                            accessibilityLabel: 'Return Check-in Tab',
                        },
                    ]}
                    role="tab"
                    value={mode}
                />

                <SectionHeading title="Unit and client" />
                <UnitClientRow
                    client={effectiveClientName}
                    name={displayedAssetName}
                />

                {effectiveAssignedAssets.length > 1 ? (
                    <View testID="rental-asset-selector">
                        <SectionHeading note="Required" title="Which unit?" />
                        <Text style={styles.helper}>
                            Choose which assigned machine this handover covers.
                        </Text>
                        <View
                            accessibilityRole="radiogroup"
                            style={styles.assetList}
                        >
                            {effectiveAssignedAssets.map((asset, index) => {
                                const isSelected =
                                    selectedAssetId ===
                                    asset.operational_asset_id;

                                return (
                                    <Pressable
                                        accessibilityLabel={`Select ${asset.asset_code}, ${asset.asset_name}`}
                                        accessibilityRole="radio"
                                        accessibilityState={{
                                            selected: isSelected,
                                        }}
                                        key={asset.operational_asset_id}
                                        onPress={() => {
                                            setSelectedAssetId(
                                                asset.operational_asset_id,
                                            );
                                            setAssetSelectionError(null);
                                        }}
                                        style={[
                                            styles.assetRow,
                                            index > 0 && styles.assetDivider,
                                            isSelected &&
                                                selection.radioRowSelected,
                                        ]}
                                        testID={`rental-asset-${asset.operational_asset_id}`}
                                    >
                                        <View style={styles.flex}>
                                            <Text style={styles.assetCode}>
                                                {asset.asset_code}
                                            </Text>
                                            <Text
                                                numberOfLines={2}
                                                style={styles.assetName}
                                            >
                                                {asset.asset_name}
                                            </Text>
                                        </View>
                                        <View
                                            style={[
                                                selection.radioRing,
                                                isSelected &&
                                                    selection.radioRingSelected,
                                            ]}
                                        >
                                            {isSelected ? (
                                                <View
                                                    style={selection.radioDot}
                                                />
                                            ) : null}
                                        </View>
                                    </Pressable>
                                );
                            })}
                        </View>
                        {assetSelectionError ? (
                            <Text
                                accessibilityRole="alert"
                                style={styles.error}
                            >
                                {assetSelectionError}
                            </Text>
                        ) : null}
                    </View>
                ) : null}

                <SectionHeading
                    note="Required"
                    title="Readings from the machine"
                />
                <View style={styles.readings}>
                    <ReadingField
                        accessibilityLabel="Hour Meter in hours"
                        label="Hour meter"
                        onChange={setHourMeter}
                        placeholder="0.0"
                        testID="input-hour-meter"
                        unit="hrs"
                        value={hourMeter}
                    />
                    <ReadingField
                        accessibilityLabel="Fuel Level percentage"
                        label="Fuel level"
                        onChange={setFuelLevel}
                        placeholder="0"
                        testID="input-fuel-level"
                        unit="%"
                        value={fuelLevel}
                    />
                    <Text style={styles.helper}>
                        Read both off the machine. Fuel is a whole number from 0
                        to 100.
                    </Text>
                </View>

                {!isCheckout ? (
                    <>
                        <SectionHeading title="Condition on return" />
                        <Segments
                            onChange={(value) =>
                                setDamageNoted(value === 'damage')
                            }
                            options={[
                                {
                                    value: 'clean',
                                    label: 'No new damage',
                                    testID: 'toggle-damage-clean',
                                },
                                {
                                    value: 'damage',
                                    label: 'Damage or wear',
                                    testID: 'toggle-damage-diff',
                                },
                            ]}
                            value={damageNoted ? 'damage' : 'clean'}
                        />
                        {damageNoted ? (
                            <Text style={[styles.helper, styles.helperGap]}>
                                Photograph the damage and describe it in the
                                notes. The client signs off below.
                            </Text>
                        ) : null}
                    </>
                ) : null}

                <SectionHeading
                    note={
                        isCheckout
                            ? 'Optional'
                            : `${photos.length} of ${MAX_PHOTOS}`
                    }
                    title={isCheckout ? 'Baseline photos' : 'Return photos'}
                />
                <PhotoAttachmentPicker
                    attachments={photos}
                    helperText={
                        isCheckout
                            ? 'Unit condition, hour meter and attachments. Up to 4 photos.'
                            : 'Return condition, hour meter and any wear or damage.'
                    }
                    hideHeader
                    maxCount={MAX_PHOTOS}
                    onAddAttachment={(att) =>
                        setPhotos((prev) => [...prev, att])
                    }
                    onRemoveAttachment={(idx) =>
                        setPhotos((prev) => prev.filter((_, i) => i !== idx))
                    }
                />

                <SectionHeading
                    note="Optional"
                    title={isCheckout ? 'Remarks' : 'Remarks and damage notes'}
                />
                <TextInput
                    accessibilityLabel="Inspection remarks and condition notes"
                    multiline
                    onChangeText={setConditionNotes}
                    placeholder={
                        isCheckout
                            ? 'Tyres, outriggers, fluid leaks, boom condition'
                            : 'Scratches, hydraulic seals, leaks'
                    }
                    placeholderTextColor={theme.textSecondary}
                    style={styles.notes}
                    testID="input-condition-notes"
                    value={conditionNotes}
                />

                <SectionHeading note="Required" title="Client sign-off" />
                <SignOffFields
                    onChangeName={setSigneeName}
                    onOpenSignature={() => setSignatureModalVisible(true)}
                    signatureCaptured={signatureCaptured}
                    signeeName={signeeName}
                />

                <HandoverSyncBanner
                    errorMessage={activeErrorMessage}
                    onRetry={retry}
                    serverConfirmed={isServerConfirmedSuccess}
                    status={activeSyncStatus}
                />

                {formProblems.length > 0 ? (
                    <View
                        accessibilityRole="alert"
                        style={styles.problems}
                        testID="handover-form-problems"
                    >
                        {formProblems.map((problem) => (
                            <Text key={problem} style={styles.error}>
                                {problem}
                            </Text>
                        ))}
                    </View>
                ) : null}
            </ScrollView>

            <View style={styles.bar} testID="rental-action-bar">
                <Text style={styles.barNote}>
                    Saved on this phone first, then sent to the office when
                    online.
                </Text>
                <Pressable
                    accessibilityLabel={
                        isCheckout
                            ? 'Save checkout evidence'
                            : 'Save return evidence'
                    }
                    accessibilityRole="button"
                    accessibilityState={{
                        busy: isSubmitting,
                        disabled: isSubmitting,
                    }}
                    disabled={isSubmitting}
                    onPress={handleConfirm}
                    style={({ pressed }) => [
                        styles.save,
                        isSubmitting && styles.saveBusy,
                        pressed && !isSubmitting && styles.pressed,
                    ]}
                    testID="confirm-handover-button"
                >
                    <Text style={styles.saveText}>
                        {isSubmitting
                            ? 'Saving…'
                            : isCheckout
                              ? 'Save checkout evidence'
                              : 'Save return evidence'}
                    </Text>
                </Pressable>
            </View>

            <DigitalSignatureModal
                clientName={effectiveClientName}
                jobReference={effectiveReservationReference}
                onClose={() => setSignatureModalVisible(false)}
                onConfirmSignature={(data) => {
                    setSignatureCaptured(true);

                    if (data?.signerName) {
                        setSigneeName(data.signerName);
                    }

                    if (data?.signerRole) {
                        setSigneeRole(data.signerRole);
                    }

                    setSignatureData(
                        signaturePngDataUri(data?.strokes ?? []) ?? undefined,
                    );
                    setSignatureModalVisible(false);
                }}
                visible={signatureModalVisible}
            />
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        screen: {
            backgroundColor: theme.canvas,
            flex: 1,
        },
        scrollContent: {
            paddingBottom: 32,
            paddingHorizontal: 16,
        },
        flex: {
            flex: 1,
        },
        helper: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 20,
        },
        helperGap: {
            marginTop: 8,
        },
        readings: {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: 12,
            borderWidth: 1,
            gap: 16,
            padding: 16,
        },
        assetList: {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: 12,
            borderWidth: 1,
            marginTop: 8,
            overflow: 'hidden',
        },
        assetRow: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 16,
            minHeight: 64,
            paddingHorizontal: 16,
            paddingVertical: 12,
        },
        assetDivider: {
            borderTopColor: theme.border,
            borderTopWidth: 1,
        },
        assetCode: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '700',
        },
        assetName: {
            color: theme.textSecondary,
            fontSize: 14,
        },
        notes: {
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            color: theme.textPrimary,
            fontSize: 16,
            minHeight: 96,
            padding: 12,
            textAlignVertical: 'top',
        },
        problems: {
            gap: 4,
            marginTop: 16,
        },
        error: {
            color: theme.hazardRedText,
            fontSize: 14,
            fontWeight: '500',
            marginTop: 8,
        },
        bar: {
            backgroundColor: theme.surface,
            borderTopColor: theme.border,
            borderTopWidth: 1,
            gap: 8,
            paddingBottom: 16,
            paddingHorizontal: 16,
            paddingTop: 12,
        },
        barNote: {
            color: theme.textSecondary,
            fontSize: 12,
        },
        save: {
            alignItems: 'center',
            backgroundColor: theme.brandAmber,
            borderRadius: 12,
            justifyContent: 'center',
            minHeight: 56,
        },
        saveBusy: {
            opacity: 0.6,
        },
        saveText: {
            color: theme.surfaceDark,
            fontSize: 16,
            fontWeight: '700',
        },
        pressed: {
            opacity: 0.85,
        },
    });
