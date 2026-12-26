import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert } from 'react-native';
import type { PhotoAttachment } from '../../components/attachments/PhotoAttachmentPicker';
import { findDefects } from '../../components/inspection';
import type {
    WalkaroundAngle,
    WalkaroundPhotosMap,
} from '../../components/inspection';
import { isActionableCommandState } from '../../services/outbox/outboxShared';
import { useTheme, useThemedStyles } from '../../theme';
import type {
    DvirInspectionRecord,
    OutboxCommandState,
} from '../../types/index';
import {
    getEquipmentPresentation,
    resolveDesignatedEquipmentType,
} from '../../utils/equipmentClassification';
import type { DesignatedEquipmentType } from '../../utils/equipmentClassification';
import { mapApiRecordToHistory } from './dvir-history-mapper';
import { dvirMissingItems } from './dvir-missing';
import { DvirPhotoStorageError, storeDvirPhotos } from './dvir-photo-storage';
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

/** Where a stored inspection stands; an outbox command moves through these. */
type DvirSyncState = NonNullable<DvirInspectionRecord['syncState']>;

const syncStateOf = (state: OutboxCommandState): DvirSyncState =>
    state === 'completed'
        ? 'server'
        : isActionableCommandState(state)
          ? 'rejected'
          : 'on_phone';

const NOT_SAVED_MESSAGE =
    'This inspection was not saved or sent. What you entered is still here: submit again. If it keeps failing, call dispatch.';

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
            : uncontrolledAssetId) ??
        // Assignments can load after the screen opens; the only unit is the
        // one the form shows, so it is the one the inspection names.
        (assetAssignments?.length === 1
            ? assetAssignments[0].operational_asset_id
            : null);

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
    const [isSaved, setIsSavedState] = useState(false);
    // Every edit clears isSaved, so this also counts edits: one made while an
    // inspection is being stored is not part of what was stored.
    const editCountRef = useRef(0);
    const setIsSaved: React.Dispatch<React.SetStateAction<boolean>> = (
        action,
    ) => {
        editCountRef.current += 1;
        setIsSavedState(action);
    };
    const [isSaving, setIsSaving] = useState(false);
    const savingRef = useRef(false);
    const mountedRef = useRef(true);
    // The inspection the footer describes; a late answer about an earlier one
    // must not change it.
    const latestRecordRef = useRef<DvirInspectionRecord | null>(null);
    // Where the inspection just saved stands (frame 86).
    const [savedSyncState, setSavedSyncState] =
        useState<DvirSyncState>('on_phone');
    const isSent = savedSyncState === 'server';
    const isRejected = savedSyncState === 'rejected';
    // Inspections stored from this screen, by outbox command.
    const storedRecordsRef = useRef(new Map<string, DvirInspectionRecord>());

    useEffect(() => {
        mountedRef.current = true;

        return () => {
            mountedRef.current = false;
        };
    }, []);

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
    const assetKeyRef = useRef(currentTrackedAssetKey);

    // Any sync can deliver or refuse an inspection, not only the one started
    // here, so its state follows the outbox for as long as the screen is open.
    useEffect(
        () =>
            commandOutbox?.subscribe((commands) => {
                for (const command of commands) {
                    const record = storedRecordsRef.current.get(command.id);

                    if (!record) {
                        continue;
                    }

                    const syncState = syncStateOf(command.state);

                    if (latestRecordRef.current === record) {
                        setSavedSyncState(syncState);
                    }

                    setHistory((prev) =>
                        prev.some(
                            (item) =>
                                item.id === record.id &&
                                item.syncState !== syncState,
                        )
                            ? prev.map((item) =>
                                  item.id === record.id
                                      ? { ...item, syncState }
                                      : item,
                              )
                            : prev,
                    );
                }
            }),
        [commandOutbox, setHistory],
    );

    useEffect(() => {
        assetKeyRef.current = currentTrackedAssetKey;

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
        editCountRef.current += 1;
        setIsSavedState(false);
        setSavedSyncState('on_phone');
        setSyncError(null);
        setDefectFallbackModalOpen(false);
        setReplacementOpen(false);
        setReplacementRequested(false);
    }, [currentTrackedAssetKey, setSyncError]);

    const modeRef = useRef(mode);

    useEffect(() => {
        modeRef.current = mode;
    }, [mode]);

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

    const buildInspection = () => {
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

        return { photosPayload, record };
    };

    type Inspection = ReturnType<typeof buildInspection>;

    /** Stores the inspection where it survives a restart, or throws. */
    const storeInspection = async ({ photosPayload, record }: Inspection) => {
        const payload = buildDvirSubmitPayload({
            attested,
            currentAssetName,
            dispatchJobId,
            inspectorName,
            localAssetCode,
            operationalAssetId: activeSelectedAssetId,
            photosPayload: await storeDvirPhotos(photosPayload, actorId),
            record,
        });

        if (commandOutbox) {
            const command = await commandOutbox.enqueueSubmitDvir(payload);

            return { commandId: command.id, serverRecord: null };
        }

        return {
            commandId: null,
            serverRecord: apiClient
                ? mapApiRecordToHistory(
                      await apiClient.createDvirInspection(payload),
                  )
                : null,
        };
    };

    const reportSaveFailure = (error: unknown, isSameForm: boolean) => {
        if (isSameForm) {
            const message =
                error instanceof DvirPhotoStorageError
                    ? error.message
                    : NOT_SAVED_MESSAGE;
            setSyncError(message);

            // History hides the footer that would say so.
            if (modeRef.current === 'history') {
                Alert.alert('Inspection not saved', message);
            }
        } else {
            // The form is gone, so nothing on it could tell them.
            Alert.alert(
                'Inspection not saved',
                `The inspection for ${localAssetCode} was not saved or sent. Fill it in again. If it keeps failing, call dispatch.`,
            );
        }
    };

    const handleCompleteDvir = async () => {
        if (savingRef.current) {
            return;
        }

        const inspection = buildInspection();
        const { record } = inspection;
        const editCount = editCountRef.current;
        const assetKey = assetKeyRef.current;
        const isSameForm = () =>
            mountedRef.current && assetKeyRef.current === assetKey;
        savingRef.current = true;
        setIsSaving(true);
        setSyncError(null);
        let stored: Awaited<ReturnType<typeof storeInspection>>;

        // Nothing below may run for an inspection that was not stored: the
        // lockout unlinks the unit, which would also clear this form.
        try {
            stored = await storeInspection(inspection);
        } catch (error) {
            reportSaveFailure(error, isSameForm());

            return;
        } finally {
            savingRef.current = false;
            setIsSaving(false);
        }

        const isSentNow = stored.serverRecord !== null;
        const isPreTripClear = mode === 'pre_trip' && !isUnsafe;

        setHistory((prev) => [stored.serverRecord ?? record, ...prev]);

        if (editCountRef.current === editCount) {
            setIsSavedState(true);
        }

        latestRecordRef.current = record;
        setSavedSyncState(isSentNow ? 'server' : 'on_phone');

        if (stored.commandId !== null) {
            storedRecordsRef.current.set(stored.commandId, record);
        }

        onSaveInspectionRecord?.(record);

        if (isPreTripClear) {
            onPreTripPending?.();

            if (isSentNow) {
                onPreTripPassed?.(localAssetCode, record);
            }
        } else if (isUnsafe) {
            onDefectLockout?.(localAssetCode, record);

            if (mode === 'pre_trip' && isSameForm()) {
                setDefectFallbackModalOpen(true);
            }
        }

        if (stored.commandId === null || !commandOutbox || !apiClient) {
            return;
        }

        try {
            await commandOutbox.processQueue(apiClient);
        } catch {
            // Safely retained in the offline outbox.
        }

        if (
            isPreTripClear &&
            commandOutbox.getCommand(stored.commandId)?.state === 'completed'
        ) {
            onPreTripPassed?.(localAssetCode, record);
        }
    };

    const handleNextOrSubmit = () => {
        if (isSaved) {
            onBack?.();

            return;
        }

        if (isUnassigned || hasUnselectedMultiAsset || missing.length > 0) {
            return;
        }

        void handleCompleteDvir();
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
        isSaving,
        isSent,
        isRejected,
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
