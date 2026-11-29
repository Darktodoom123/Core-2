import React, { useRef, useState } from 'react';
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
import { signatureSvgDataUri } from '../components/signature/signature-svg';
import { durableAttachmentStorage } from '../services/durableAttachmentStorage';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors } from '../theme';
import type { AssetAssignment } from '../types';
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

export interface RentalHandoverScreenProps {
    jobId?: number;
    reservationId?: string | number;
    reservationReference?: string;
    clientName?: string;
    assetId?: number;
    assetName?: string;
    assetCode?: string;
    assignedAssets?: HandoverAssetOption[];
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
    const [mode, setMode] = useState<'checkout' | 'return'>(initialMode);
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
    const [selectedAssetId, setSelectedAssetId] = useState<number | null>(
        assetId ??
            (assignedAssets.length === 1
                ? assignedAssets[0].operational_asset_id
                : null),
    );
    const [assetSelectionError, setAssetSelectionError] = useState<
        string | null
    >(null);
    const submitInFlightRef = useRef(false);

    const selectedAsset = assignedAssets.find(
        (asset) => asset.operational_asset_id === selectedAssetId,
    );
    const displayedAssetName =
        selectedAsset?.asset_name ??
        (assignedAssets.length > 1
            ? 'Choose the assigned machine covered by this evidence'
            : assetName);

    const activeSyncStatus = propSyncStatus ?? localSyncStatus;
    const isServerConfirmedSuccess = propSyncStatus === 'success';
    const activeErrorMessage = propSyncErrorMessage ?? localErrorMessage;
    const isSubmitting =
        activeSyncStatus === 'submitting' || activeSyncStatus === 'saving';

    const isCheckout = mode === 'checkout';

    const handleConfirm = async () => {
        if (submitInFlightRef.current) {
            return;
        }

        if (assignedAssets.length > 1 && !selectedAsset) {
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

            const numericReservationId =
                typeof reservationId === 'number'
                    ? reservationId
                    : reservationId
                      ? parseInt(String(reservationId), 10)
                      : undefined;

            if (isCheckout) {
                await onCompleteCheckout?.({
                    jobId,
                    reservationId: numericReservationId,
                    assetId: selectedAssetId ?? assetId,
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
                    jobId,
                    reservationId: numericReservationId,
                    assetId: selectedAssetId ?? assetId,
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
                    [
                        selectedAsset?.asset_code ?? assetCode,
                        reservationReference,
                    ]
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
                <UnitClientRow client={clientName} name={displayedAssetName} />

                {assignedAssets.length > 1 ? (
                    <View testID="rental-asset-selector">
                        <SectionHeading note="Required" title="Which unit?" />
                        <Text style={styles.helper}>
                            Choose which assigned machine this handover covers.
                        </Text>
                        <View
                            accessibilityRole="radiogroup"
                            style={styles.assetList}
                        >
                            {assignedAssets.map((asset, index) => {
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
                clientName={clientName}
                jobReference={reservationReference}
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
                        signatureSvgDataUri(data?.strokes ?? []) ?? undefined,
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
