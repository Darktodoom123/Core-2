import { useEffect, useMemo, useRef, useState } from 'react';
import type { PhotoAttachment } from '../../components/attachments/PhotoAttachmentPicker';
import { createSelectionStyles } from '../../components/common/selection';
import { durableAttachmentStorage } from '../../services/durableAttachmentStorage';
import { useTheme, useThemedStyles } from '../../theme';
import type { DispatchJob } from '../../types';
import { checkHandoverForm } from './handover-form';
import { parseReservationId, toReservationOption } from './handover-options';
import type { RentalReservationOption } from './handover-options';
import { createStyles } from './handover-styles';
import type { RentalHandoverScreenProps } from './handover-types';

export function useRentalHandoverScreen({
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
}: RentalHandoverScreenProps) {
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

    // With several machines the operator has to say which one: a preselected
    // machine would silently collect another one's evidence.
    const [selectedAssetId, setSelectedAssetId] = useState<number | null>(
        effectiveAssignedAssets.length === 0
            ? (assetId ?? null)
            : effectiveAssignedAssets.length === 1
              ? effectiveAssignedAssets[0].operational_asset_id
              : null,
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
            : effectiveAssignedAssets.length > 1
              ? ''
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

    // Readings, photos and the signature belong to the machine and client they
    // were taken for, so they never carry over to another reservation.
    const clearEvidence = () => {
        setHourMeter('');
        setFuelLevel('');
        setConditionNotes('');
        setDamageNoted(false);
        setPhotos([]);
        setSigneeName('');
        setSigneeRole('');
        setSignatureCaptured(false);
        setSignatureData(undefined);
        setFormProblems([]);
        setLocalSyncStatus('idle');
        setLocalErrorMessage(null);
    };

    const handleSelectReservation = (option: RentalReservationOption) => {
        // The evidence being saved belongs to the current reservation.
        // Choosing it again changes nothing, the chosen machine included.
        if (
            submitInFlightRef.current ||
            option.reservationId === selectedReservationId
        ) {
            return;
        }

        if (selectedReservationId !== null) {
            clearEvidence();
        }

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

    const handleSelectAsset = (nextAssetId: number) => {
        if (submitInFlightRef.current) {
            return;
        }

        if (selectedAssetId !== null && nextAssetId !== selectedAssetId) {
            clearEvidence();
        }

        setSelectedAssetId(nextAssetId);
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

    return {
        jobId,
        reservationId,
        reservationReference,
        clientName,
        assetId,
        assetName,
        assetCode,
        assignedAssets,
        rentalJobs,
        apiClient,
        actorId,
        initialMode,
        propSyncStatus,
        propSyncErrorMessage,
        onBack,
        onCompleteCheckout,
        onCompleteReturn,
        onRetrySync,
        theme,
        styles,
        selection,
        propReservationId,
        needsReservationPicker,
        historyRentalJobs,
        setHistoryRentalJobs,
        loadingHistory,
        setLoadingHistory,
        reservationOptions,
        selectedReservationId,
        setSelectedReservationId,
        reservationSelectionError,
        setReservationSelectionError,
        userToggledMode,
        setUserToggledMode,
        mode,
        setMode,
        hourMeter,
        setHourMeter,
        fuelLevel,
        setFuelLevel,
        conditionNotes,
        setConditionNotes,
        damageNoted,
        setDamageNoted,
        photos,
        setPhotos,
        signeeName,
        setSigneeName,
        signatureModalVisible,
        setSignatureModalVisible,
        signatureCaptured,
        setSignatureCaptured,
        signatureData,
        setSignatureData,
        signeeRole,
        setSigneeRole,
        formProblems,
        setFormProblems,
        localSyncStatus,
        setLocalSyncStatus,
        localErrorMessage,
        setLocalErrorMessage,
        activeReservationOption,
        effectiveAssignedAssets,
        selectedAssetId,
        setSelectedAssetId,
        assetSelectionError,
        setAssetSelectionError,
        submitInFlightRef,
        effectiveReservationId,
        effectiveJobId,
        effectiveReservationReference,
        effectiveClientName,
        selectedAsset,
        effectiveAssetCode,
        displayedAssetName,
        activeSyncStatus,
        isServerConfirmedSuccess,
        activeErrorMessage,
        isSubmitting,
        isCheckout,
        handleSelectReservation,
        handleSelectAsset,
        handleConfirm,
        handleModeChange,
        retry,
    };
}

export type RentalHandoverScreenState = ReturnType<
    typeof useRentalHandoverScreen
>;
