import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PhotoAttachment } from '../../components/attachments/PhotoAttachmentPicker';
import { findDefects } from '../../components/inspection';
import type {
    WalkaroundAngle,
    WalkaroundPhotosMap,
} from '../../components/inspection';
import { durableAttachmentStorage } from '../../services/durableAttachmentStorage';
import { useTheme, useThemedStyles } from '../../theme';
import {
    getEquipmentPresentation,
    resolveDesignatedEquipmentType,
} from '../../utils/equipmentClassification';
import type { DesignatedEquipmentType } from '../../utils/equipmentClassification';
import { mapApiRecordToHistory } from './dvir-history-mapper';
import { dvirMissingItems } from './dvir-missing';
import { checkReadings } from './dvir-readings';
import {
    buildDvirChecks,
    buildDvirRecord,
    buildDvirSubmitPayload,
    buildWalkaroundPhotosPayload,
} from './dvir-record-builder';
import { createStyles } from './dvir-screen-styles';
import type { DvirScreenProps } from './dvir-screen-types';
import type { PostTripAnswers } from './post-trip-checks';
import {
    failedPostTripChecks,
    postTripChecksFor,
    postTripInspectionChecks,
    unansweredPostTripChecks,
} from './post-trip-checks';
import { useDvirHistory } from './use-dvir-history';

export function useDvirScreen({
    actorId = '1',
    assetCode = '',
    assetName = '',
    assetKind,
    equipmentType,
    inspectorName = '',
    activeJobReference,
    dispatchJobId,
    initialMode = 'pre_trip',
    apiClient,
    commandOutbox,
    assetAssignments,
    selectedAssetId,
    operationalAssetId,
    onSelectAsset,
    onBack,
    onSaveInspectionRecord,
    onDefectLockout,
    onRequestReplacement,
    canRequestReplacement = false,
    onSwitchToStandby,
    onPreTripPassed,
    onPreTripPending,
    returnLabel,
}: DvirScreenProps) {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    const [uncontrolledAssetId, setUncontrolledAssetId] = useState<
        number | null
    >(
        assetAssignments && assetAssignments.length === 1
            ? assetAssignments[0].operational_asset_id
            : (operationalAssetId ?? null),
    );

    const [userSelection, setUserSelection] = useState<{
        forPropAssetId: number | null | undefined;
        assetId: number | null;
    } | null>(null);

    const userSelectedAssetId =
        userSelection && userSelection.forPropAssetId === selectedAssetId
            ? userSelection.assetId
            : null;
    const setUserSelectedAssetId: React.Dispatch<
        React.SetStateAction<number | null>
    > = (action) => {
        setUserSelection((prev) => {
            const current =
                prev && prev.forPropAssetId === selectedAssetId
                    ? prev.assetId
                    : null;
            const next =
                typeof action === 'function' ? action(current) : action;

            return { forPropAssetId: selectedAssetId, assetId: next };
        });
    };

    const activeSelectedAssetId =
        userSelectedAssetId ??
        (selectedAssetId !== undefined && selectedAssetId !== null
            ? selectedAssetId
            : uncontrolledAssetId);

    const activeAssignment =
        assetAssignments?.find(
            (a) => a.operational_asset_id === activeSelectedAssetId,
        ) ??
        (assetAssignments && assetAssignments.length === 1
            ? assetAssignments[0]
            : null);

    const currentAssetCode = activeAssignment?.asset_code || assetCode;
    const currentAssetName = activeAssignment?.asset_name || assetName;
    const currentAssetKind = activeAssignment?.asset_kind || assetKind;
    const lastEngineHours =
        typeof activeAssignment?.engine_hours === 'number'
            ? activeAssignment.engine_hours
            : null;

    const localAssetCode = currentAssetCode;

    const isUnassigned =
        !localAssetCode ||
        localAssetCode === 'UNASSIGNED' ||
        (assetAssignments !== undefined && assetAssignments.length === 0);

    const hasUnselectedMultiAsset = Boolean(
        assetAssignments &&
        assetAssignments.length > 1 &&
        !activeSelectedAssetId,
    );

    const [defectFallbackModalOpen, setDefectFallbackModalOpen] =
        useState(false);
    const [replacementOpen, setReplacementOpen] = useState(false);
    const [replacementRequested, setReplacementRequested] = useState(false);

    const [modeState, setModeState] = useState<{
        forInitialMode: 'pre_trip' | 'post_trip' | 'history';
        value: 'pre_trip' | 'post_trip' | 'history';
    }>({ forInitialMode: initialMode, value: initialMode });
    const mode =
        modeState.forInitialMode === initialMode
            ? modeState.value
            : initialMode;
    const setMode: React.Dispatch<
        React.SetStateAction<'pre_trip' | 'post_trip' | 'history'>
    > = (action) => {
        setModeState((prev) => {
            const current =
                prev.forInitialMode === initialMode ? prev.value : initialMode;
            const next =
                typeof action === 'function' ? action(current) : action;

            return { forInitialMode: initialMode, value: next };
        });
    };
    const [safetyStatus, setSafetyStatus] = useState<'safe' | 'unsafe'>('safe');
    const [selectedDefectIds, setSelectedDefectIds] = useState<string[]>([]);
    const [isDefectsModalOpen, setIsDefectsModalOpen] = useState(false);
    const [walkaroundPhotos, setWalkaroundPhotos] =
        useState<WalkaroundPhotosMap>({});
    // Readings start empty: the operator reads them off the unit.
    const [odometerKm, setOdometerKm] = useState('');
    const [engineHours, setEngineHours] = useState('');
    const [remarks, setRemarks] = useState('');
    const readings = checkReadings(engineHours, odometerKm, lastEngineHours);
    const [isSaved, setIsSaved] = useState(false);
    // True once the server has the inspection just saved (frame 86).
    const [isSent, setIsSent] = useState(false);
    const {
        history,
        historyStatus,
        isHistoryLoading,
        olderRecords,
        past7DaysRecords,
        retryHistory,
        setHistory,
        setSyncError,
        syncError,
        todayRecords,
    } = useDvirHistory(apiClient);
    // The operator confirms the inspection; it is sent as signature_captured.
    const [attested, setAttested] = useState(false);

    const [chosenUnitType, setChosenUnitType] =
        useState<DesignatedEquipmentType | null>(null);

    // Parked-and-secured answers; every check starts unanswered.
    const [postTripAnswers, setPostTripAnswers] = useState<PostTripAnswers>({});

    const currentTrackedAssetKey = activeSelectedAssetId
        ? String(activeSelectedAssetId)
        : localAssetCode;

    const isFirstAssetRenderRef = useRef(true);

    useEffect(() => {
        if (isFirstAssetRenderRef.current) {
            isFirstAssetRenderRef.current = false;

            return;
        }

        setSelectedDefectIds([]);
        setWalkaroundPhotos({});
        setSafetyStatus('safe');
        setRemarks('');
        // Readings and the confirmation belong to the unit they were taken on.
        setEngineHours('');
        setOdometerKm('');
        setAttested(false);
        setChosenUnitType(null);
        setPostTripAnswers({});
        setIsSaved(false);
        setIsSent(false);
        setDefectFallbackModalOpen(false);
    }, [currentTrackedAssetKey]);

    const modeBeforeHistoryRef = useRef<'pre_trip' | 'post_trip'>(
        initialMode === 'post_trip' ? 'post_trip' : 'pre_trip',
    );

    useEffect(() => {
        if (initialMode && initialMode !== 'history') {
            modeBeforeHistoryRef.current = initialMode;
        }
    }, [initialMode]);

    // Resolve designated equipment type and presentation attributes
    // The unit's type decides which defects exist. When it can't be
    // recognised the operator picks it in Add defects; nothing is guessed.
    const designatedEquipment: DesignatedEquipmentType | null = useMemo(
        () =>
            chosenUnitType ??
            resolveDesignatedEquipmentType({
                assetCode: localAssetCode,
                assetName: currentAssetName,
                assetKind: currentAssetKind,
                equipmentType,
            }),
        [
            chosenUnitType,
            localAssetCode,
            currentAssetName,
            currentAssetKind,
            equipmentType,
        ],
    );

    const presentation = useMemo(
        () => getEquipmentPresentation(designatedEquipment),
        [designatedEquipment],
    );

    // Lookup selected defects details
    const selectedDefects = useMemo(
        () => findDefects(selectedDefectIds),
        [selectedDefectIds],
    );

    // The server takes the unit out of service for any reported defect, not
    // only critical ones, so every pick counts as a lockout here too.
    const postTripChecks = useMemo(
        () => postTripChecksFor(designatedEquipment),
        [designatedEquipment],
    );
    const isPostTrip = mode === 'post_trip';
    const postTripFailed = isPostTrip
        ? failedPostTripChecks(postTripChecks, postTripAnswers)
        : [];
    const postTripUnanswered = isPostTrip
        ? unansweredPostTripChecks(postTripChecks, postTripAnswers).length
        : 0;
    // A "no" on a shutdown check is a reported defect, as on the server.
    const isUnsafe =
        safetyStatus === 'unsafe' ||
        selectedDefects.length > 0 ||
        postTripFailed.length > 0;
    const needsDefectPhotos = isUnsafe;
    // A reported problem needs words: where it is and how bad it is.
    const remarksMissing = needsDefectPhotos && remarks.trim() === '';
    // Walkaround photos are optional on pre- and post-trip; whatever is
    // taken is sent with the inspection.
    const missing = dvirMissingItems({
        readingsValid: readings.isValid,
        shutdownChecksUnanswered: postTripUnanswered,
        remarksMissing,
        attested,
    });

    const handleCapturePhoto = (
        angle: WalkaroundAngle,
        photo: PhotoAttachment,
    ) => {
        setWalkaroundPhotos((prev) => ({
            ...prev,
            [angle]: photo,
        }));
        setIsSaved(false);
    };

    const handleRemovePhoto = (angle: WalkaroundAngle) => {
        setWalkaroundPhotos((prev) => {
            const next = { ...prev };

            delete next[angle];

            return next;
        });
        setIsSaved(false);
    };

    const handleRemoveDefect = (id: string) => {
        setSelectedDefectIds((prev) => prev.filter((item) => item !== id));
        setIsSaved(false);
    };

    const handleApplyDefects = (defectIds: string[]) => {
        setSelectedDefectIds(defectIds);

        if (defectIds.length > 0) {
            setSafetyStatus('unsafe');
        }

        setIsSaved(false);
    };

    const handleCompleteDvir = () => {
        // Construct checks list with tailored default items for equipment + selected defects
        const checksList = buildDvirChecks({
            declaredUnsafe: safetyStatus === 'unsafe',
            designatedEquipment,
            mode,
            postTripChecks: postTripInspectionChecks(
                postTripChecks,
                postTripAnswers,
            ),
            selectedDefects,
        });

        // Defect close-ups only go with an inspection that reports a defect.
        const photosPayload = buildWalkaroundPhotosPayload(
            needsDefectPhotos
                ? walkaroundPhotos
                : Object.fromEntries(
                      Object.entries(walkaroundPhotos).filter(
                          ([angle]) => !angle.startsWith('defect_'),
                      ),
                  ),
        );
        const record = buildDvirRecord({
            checksList,
            attested,
            currentAssetName,
            engineHours,
            inspectorName,
            isUnsafe,
            localAssetCode,
            mode,
            odometerKm,
            photosPayload,
            remarks,
            selectedDefects,
        });

        setHistory((prev) => [record, ...prev]);
        setIsSaved(true);
        setIsSent(false);
        onSaveInspectionRecord?.(record);

        const isPreTripLockout = mode === 'pre_trip' && isUnsafe;
        const isLockoutDefect =
            isUnsafe && (mode === 'pre_trip' || mode === 'post_trip');

        if (isLockoutDefect) {
            onDefectLockout?.(localAssetCode, record);

            if (isPreTripLockout) {
                setDefectFallbackModalOpen(true);
            }
        } else if (mode === 'pre_trip') {
            onPreTripPending?.();
        }

        const persistAndSubmit = async () => {
            let photosToSubmit = photosPayload;

            if (photosPayload.length > 0) {
                const persisted: typeof photosPayload = [];

                for (const photo of photosPayload) {
                    try {
                        const stored =
                            await durableAttachmentStorage.saveAttachmentDurably(
                                {
                                    uri: photo.uri,
                                    base64: photo.base64,
                                    fileName: photo.file_name,
                                },
                                actorId,
                            );
                        persisted.push({
                            ...photo,
                            uri: stored.uri,
                            file_name: stored.fileName,
                            file_size: stored.fileSize ?? photo.file_size,
                        });
                    } catch (err) {
                        if (photo.base64) {
                            persisted.push(photo);
                        } else {
                            setSyncError(
                                err instanceof Error
                                    ? err.message
                                    : 'Could not save DVIR photo on this device.',
                            );

                            return;
                        }
                    }
                }

                photosToSubmit = persisted;
            }

            const dvirPayload = buildDvirSubmitPayload({
                attested,
                currentAssetName,
                dispatchJobId,
                inspectorName,
                localAssetCode,
                operationalAssetId: activeSelectedAssetId,
                photosPayload: photosToSubmit,
                record,
            });

            if (commandOutbox) {
                try {
                    const command =
                        await commandOutbox.enqueueSubmitDvir(dvirPayload);
                    setSyncError(null);

                    if (apiClient) {
                        try {
                            await commandOutbox.processQueue(apiClient);

                            if (
                                commandOutbox.getCommand(command.id)?.state ===
                                'completed'
                            ) {
                                setIsSent(true);
                                setHistory((prev) =>
                                    prev.map((item) =>
                                        item === record
                                            ? { ...item, syncState: 'server' }
                                            : item,
                                    ),
                                );
                            }

                            if (
                                mode === 'pre_trip' &&
                                !isPreTripLockout &&
                                commandOutbox.getCommand(command.id)?.state ===
                                    'completed'
                            ) {
                                onPreTripPassed?.(localAssetCode, record);
                            }
                        } catch {
                            // Safely retained in offline outbox
                        }
                    }
                } catch {
                    setSyncError(
                        'DVIR saved on device only — will not appear in server history.',
                    );
                }
            } else if (apiClient) {
                try {
                    const responseRecord =
                        await apiClient.createDvirInspection(dvirPayload);
                    const mapped = mapApiRecordToHistory(responseRecord);
                    setHistory((prev) => [
                        mapped,
                        ...prev.filter((item) => item !== record),
                    ]);
                    setSyncError(null);
                    setIsSent(true);

                    if (mode === 'pre_trip' && !isPreTripLockout) {
                        onPreTripPassed?.(localAssetCode, record);
                    }
                } catch {
                    setSyncError(
                        'DVIR saved on device only — will not appear in server history.',
                    );
                }
            }
        };

        void persistAndSubmit();
    };

    const handleNextOrSubmit = () => {
        if (isSaved) {
            onBack?.();

            return;
        }

        if (isUnassigned || hasUnselectedMultiAsset || missing.length > 0) {
            return;
        }

        handleCompleteDvir();
    };

    return {
        actorId,
        assetCode,
        assetName,
        assetKind,
        equipmentType,
        inspectorName,
        activeJobReference,
        dispatchJobId,
        initialMode,
        apiClient,
        commandOutbox,
        assetAssignments,
        selectedAssetId,
        operationalAssetId,
        onSelectAsset,
        onBack,
        onSaveInspectionRecord,
        onDefectLockout,
        onRequestReplacement,
        canRequestReplacement,
        onSwitchToStandby,
        onPreTripPassed,
        onPreTripPending,
        returnLabel,
        theme,
        styles,
        uncontrolledAssetId,
        setUncontrolledAssetId,
        userSelection,
        setUserSelection,
        userSelectedAssetId,
        setUserSelectedAssetId,
        activeSelectedAssetId,
        activeAssignment,
        currentAssetCode,
        currentAssetName,
        currentAssetKind,
        lastEngineHours,
        localAssetCode,
        isUnassigned,
        hasUnselectedMultiAsset,
        defectFallbackModalOpen,
        setDefectFallbackModalOpen,
        replacementOpen,
        setReplacementOpen,
        replacementRequested,
        setReplacementRequested,
        modeState,
        setModeState,
        mode,
        setMode,
        safetyStatus,
        setSafetyStatus,
        selectedDefectIds,
        setSelectedDefectIds,
        isDefectsModalOpen,
        setIsDefectsModalOpen,
        walkaroundPhotos,
        setWalkaroundPhotos,
        odometerKm,
        setOdometerKm,
        engineHours,
        setEngineHours,
        remarks,
        setRemarks,
        readings,
        isSaved,
        setIsSaved,
        isSent,
        setIsSent,
        history,
        historyStatus,
        isHistoryLoading,
        olderRecords,
        past7DaysRecords,
        retryHistory,
        setHistory,
        setSyncError,
        syncError,
        todayRecords,
        attested,
        setAttested,
        chosenUnitType,
        setChosenUnitType,
        postTripAnswers,
        setPostTripAnswers,
        currentTrackedAssetKey,
        isFirstAssetRenderRef,
        modeBeforeHistoryRef,
        designatedEquipment,
        presentation,
        selectedDefects,
        postTripChecks,
        isPostTrip,
        postTripFailed,
        postTripUnanswered,
        isUnsafe,
        needsDefectPhotos,
        remarksMissing,
        missing,
        handleCapturePhoto,
        handleRemovePhoto,
        handleRemoveDefect,
        handleApplyDefects,
        handleCompleteDvir,
        handleNextOrSubmit,
    };
}

export type DvirScreenState = ReturnType<typeof useDvirScreen>;
