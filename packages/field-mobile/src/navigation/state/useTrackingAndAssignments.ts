import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect } from 'react';
import { Alert } from 'react-native';
import { buildReplacementRequest } from '../../components/sheets/replacement-request/replacement-request';
import type { DigitalSignatureData } from '../../components/signature/DigitalSignatureModal';
import { useResumeTracking } from '../../hooks/useResumeTracking';
import { stopBackgroundLocationUpdates } from '../../native/backgroundLocationBridge';
import { durableAttachmentStorage } from '../../services/durableAttachmentStorage';
import { jobReportPayload } from '../../services/jobReportPayload';
import type { DispatchStatus, ReportDelayPayload } from '../../types/index';
import type { DutyStatusState } from './useDutyStatus';
import type { JobsAndPushState } from './useJobsAndPush';
import type { NavigatorCoreState } from './useNavigatorCore';
import type { OutboxSyncAndSosState } from './useOutboxSyncAndSos';
import type { UnitLocationAndSosState } from './useUnitLocationAndSos';

export function useTrackingAndAssignments({
    user,
    apiClient,
    jobs,
    setIsLoadingJobs,
    locationSharingActive,
    setLocationSharingActive,
    setLocationTrackingError,
    shiftInfo,
    handleLogout,
    commandOutbox,
    locationService,
    isUnitLinked,
    pausedByOperator,
    markTrackingPaused,
    clearTrackingPause,
    handleRequestFailure,
    fetchJobs,
    syncQueue,
    stopTrackingRef,
    activeJob,
    currentJob,
    activeTrackingJob,
}: NavigatorCoreState &
    UnitLocationAndSosState &
    JobsAndPushState &
    OutboxSyncAndSosState &
    DutyStatusState) {
    const resumeTracking = useCallback(() => {
        setLocationTrackingError(null);
        setLocationSharingActive(true);
    }, [setLocationSharingActive, setLocationTrackingError]);

    // After a restart the saved link comes back; so does tracking.
    useResumeTracking(
        {
            isLinked: isUnitLinked,
            isSharing: locationSharingActive,
            pausedByOperator,
            // Same rule as LocationSharingService.canShareLocation for a job.
            canShare: Boolean(
                user?.is_active &&
                activeTrackingJob?.capabilities?.can_share_location,
            ),
            shiftInfo,
        },
        resumeTracking,
    );

    const handleLocationCaptureIssue = useCallback(
        (error: unknown | null) => {
            if (error === null) {
                setLocationTrackingError(null);
                void syncQueue(false);

                return;
            }

            const errorMessage =
                error instanceof Error ? error.message.toLowerCase() : '';
            const permissionUnavailable = /permission|denied|revoked/.test(
                errorMessage,
            );

            setLocationTrackingError(
                permissionUnavailable
                    ? 'Location access is off. Allow location access in device settings, then resume telemetry.'
                    : 'No GPS fix is available yet. Check device Location Services; telemetry will retry automatically.',
            );

            if (permissionUnavailable) {
                setLocationSharingActive(false);
            }
        },
        [syncQueue, setLocationSharingActive, setLocationTrackingError],
    );

    // Stops tracking on the phone and tells dispatch sharing is paused.
    const stopTracking = useCallback(() => {
        setLocationSharingActive(false);
        setLocationTrackingError(null);
        locationService.stopAutoTracking();
        void stopBackgroundLocationUpdates().catch(() => undefined);

        if (user && activeTrackingJob) {
            void locationService
                .pauseSharing(user, activeTrackingJob)
                .then(() => syncQueue(false))
                .catch(() => undefined);
        }
    }, [
        activeTrackingJob,
        locationService,
        syncQueue,
        user,
        setLocationSharingActive,
        setLocationTrackingError,
    ]);

    useEffect(() => {
        stopTrackingRef.current = stopTracking;
    }, [stopTracking, stopTrackingRef]);

    // The operator's own pause is kept across a restart.
    const handleToggleLocationSharing = useCallback(() => {
        if (locationSharingActive) {
            stopTracking();
            markTrackingPaused();

            return;
        }

        clearTrackingPause();
        resumeTracking();
    }, [
        clearTrackingPause,
        locationSharingActive,
        markTrackingPaused,
        resumeTracking,
        stopTracking,
    ]);

    const handleAcceptAssignment = useCallback(
        async (jobId: number, assignmentId: number, version: number) => {
            setIsLoadingJobs(true);

            try {
                await commandOutbox.enqueueRespondAssignment(
                    jobId,
                    assignmentId,
                    'accepted',
                    undefined,
                    version,
                );
                await syncQueue();
            } catch (error: unknown) {
                await handleRequestFailure(
                    error,
                    'Failed to accept assignment.',
                );
            } finally {
                setIsLoadingJobs(false);
            }
        },
        [commandOutbox, handleRequestFailure, syncQueue, setIsLoadingJobs],
    );

    const handleRejectAssignment = useCallback(
        async (
            jobId: number,
            assignmentId: number,
            reason: string,
            version: number,
        ) => {
            setIsLoadingJobs(true);

            try {
                await commandOutbox.enqueueRespondAssignment(
                    jobId,
                    assignmentId,
                    'rejected',
                    reason,
                    version,
                );
                await syncQueue();
            } catch (error: unknown) {
                await handleRequestFailure(
                    error,
                    'Failed to reject assignment.',
                );
            } finally {
                setIsLoadingJobs(false);
            }
        },
        [commandOutbox, handleRequestFailure, syncQueue, setIsLoadingJobs],
    );

    const handleTransitionStatus = useCallback(
        async (
            jobId: number,
            nextStatus: DispatchStatus,
            version: number,
            signatureData?: DigitalSignatureData,
        ) => {
            setIsLoadingJobs(true);

            try {
                if (nextStatus === 'completed' && signatureData) {
                    await commandOutbox.enqueueSubmitJobReport(
                        jobId,
                        jobReportPayload(jobId, signatureData),
                    );
                }

                await commandOutbox.enqueueTransitionStatus(
                    jobId,
                    nextStatus,
                    version,
                );
                await syncQueue();
            } catch (error: unknown) {
                await handleRequestFailure(error, 'Failed to progress status.');
            } finally {
                setIsLoadingJobs(false);
            }
        },
        [commandOutbox, handleRequestFailure, syncQueue, setIsLoadingJobs],
    );

    const handleReportDelay = useCallback(
        async (jobId: number, payload: ReportDelayPayload) => {
            setIsLoadingJobs(true);
            let queued = false;

            try {
                const targetJob =
                    jobs.find((j) => j.id === jobId) ||
                    (activeJob?.id === jobId ? activeJob : null);
                const expectedVersion =
                    payload.version ??
                    payload.job_version ??
                    targetJob?.version;
                const delayRest = { ...payload };
                delete delayRest.job_version;

                await commandOutbox.enqueueReportDelay(
                    {
                        ...delayRest,
                        dispatch_job_id: jobId,
                        version: expectedVersion,
                        reported_at:
                            payload.reported_at ?? new Date().toISOString(),
                    },
                    expectedVersion,
                );
                queued = true;

                await syncQueue();
            } catch (error: unknown) {
                await handleRequestFailure(
                    error,
                    'Delay report saved locally and will retry.',
                );

                if (!queued) {
                    throw error;
                }
            } finally {
                setIsLoadingJobs(false);
            }
        },
        [
            activeJob,
            commandOutbox,
            handleRequestFailure,
            jobs,
            syncQueue,
            setIsLoadingJobs,
        ],
    );

    /**
     * Ask dispatch for a replacement unit. The phone never switches units by
     * itself: only dispatch can assign one, and the job updates when it does.
     */
    const handleRequestReplacement = useCallback(
        async (note: string) => {
            if (!currentJob) {
                return;
            }

            try {
                await commandOutbox.enqueueReportDelay(
                    buildReplacementRequest({
                        // Only name a unit when the job has exactly one.
                        asset:
                            currentJob.asset_assignments?.length === 1
                                ? currentJob.asset_assignments[0]
                                : null,
                        job: currentJob,
                        note,
                        reportedAt: new Date().toISOString(),
                    }),
                    currentJob.version,
                );
                void syncQueue();
            } catch (error: unknown) {
                await handleRequestFailure(
                    error,
                    'Replacement request saved on this phone and will retry.',
                );
            }
        },
        [commandOutbox, currentJob, handleRequestFailure, syncQueue],
    );

    const handleAcceptServerState = useCallback(
        (commandId: string) => {
            void commandOutbox
                .resolveConflictAcceptServer(commandId)
                .then(fetchJobs)
                .catch((error: unknown) =>
                    handleRequestFailure(
                        error,
                        'Failed to accept current server state.',
                    ),
                );
        },
        [commandOutbox, fetchJobs, handleRequestFailure],
    );

    const handleRetryNewVersion = useCallback(
        (commandId: string, newVersion: number) => {
            void commandOutbox
                .resolveConflictWithNewVersion(commandId, newVersion, apiClient)
                .then(fetchJobs)
                .catch((error: unknown) =>
                    handleRequestFailure(
                        error,
                        'Failed to create the reviewed command.',
                    ),
                );
        },
        [apiClient, commandOutbox, fetchJobs, handleRequestFailure],
    );

    const handleRetryCommand = useCallback(
        (commandId: string) => {
            void commandOutbox
                .retryCommand(commandId, apiClient)
                .then(async (result) => {
                    if (result.requiresAuthentication) {
                        await handleLogout();
                    } else if (result.completed > 0) {
                        await fetchJobs();
                    }
                })
                .catch((error: unknown) =>
                    handleRequestFailure(
                        error,
                        'Failed to retry the queued command.',
                    ),
                );
        },
        [
            apiClient,
            commandOutbox,
            fetchJobs,
            handleLogout,
            handleRequestFailure,
        ],
    );

    const handleDiscardCommand = useCallback(
        (commandId: string) => {
            void commandOutbox
                .discardCommand(commandId)
                .catch((error: unknown) =>
                    handleRequestFailure(
                        error,
                        'Failed to discard the queued command.',
                    ),
                );
        },
        [commandOutbox, handleRequestFailure],
    );

    const handleAcknowledgeUnresolved = useCallback(
        (commandId: string) => {
            void commandOutbox
                .acknowledgeUnresolvedCommand(commandId)
                .catch((error: unknown) =>
                    handleRequestFailure(
                        error,
                        'Failed to remove the unresolved command.',
                    ),
                );
        },
        [commandOutbox, handleRequestFailure],
    );

    const handleRecaptureAttachment = useCallback(
        (commandId: string, oldUri: string) => {
            if (!user?.id) {
                return;
            }

            void (async () => {
                try {
                    const permission =
                        await ImagePicker.requestCameraPermissionsAsync();

                    if (permission.status !== 'granted') {
                        Alert.alert(
                            'Camera Permission Required',
                            'Please allow camera access in device settings to recapture the missing photo.',
                        );

                        return;
                    }

                    const result = await ImagePicker.launchCameraAsync({
                        mediaTypes: ['images'],
                        allowsEditing: false,
                        quality: 0.7,
                        base64: true,
                    });

                    if (result.canceled || !result.assets?.length) {
                        return;
                    }

                    const asset = result.assets[0];
                    const stored =
                        await durableAttachmentStorage.saveAttachmentDurably(
                            {
                                uri: asset.uri,
                                base64: asset.base64 ?? undefined,
                                fileName: asset.fileName ?? undefined,
                            },
                            user.id,
                        );

                    await commandOutbox.correctCommandAttachment(
                        commandId,
                        oldUri,
                        stored.uri,
                        {
                            base64: asset.base64 ?? undefined,
                            fileName: stored.fileName,
                            fileSize: stored.fileSize,
                        },
                    );
                    await syncQueue();
                } catch (error: unknown) {
                    await handleRequestFailure(
                        error,
                        'Failed to recapture the missing photo.',
                    );
                }
            })();
        },
        [commandOutbox, handleRequestFailure, syncQueue, user],
    );

    // A rejected duty change holds every later one; once it is discarded
    // or retried, send the rest straight away.
    const handleDiscardDutyChange = useCallback(
        (commandId: string) => {
            void commandOutbox
                .discardCommand(commandId)
                .then(() => syncQueue())
                .catch((error: unknown) =>
                    handleRequestFailure(
                        error,
                        'Failed to discard the duty change.',
                    ),
                );
        },
        [commandOutbox, handleRequestFailure, syncQueue],
    );

    const handleRetryDutyChange = useCallback(
        (commandId: string) => {
            void commandOutbox
                .retryCommand(commandId, apiClient)
                .then(() => syncQueue())
                .catch((error: unknown) =>
                    handleRequestFailure(
                        error,
                        'Failed to retry the duty change.',
                    ),
                );
        },
        [apiClient, commandOutbox, handleRequestFailure, syncQueue],
    );

    return {
        resumeTracking,
        handleLocationCaptureIssue,
        stopTracking,
        handleToggleLocationSharing,
        handleAcceptAssignment,
        handleRejectAssignment,
        handleTransitionStatus,
        handleReportDelay,
        handleRequestReplacement,
        handleAcceptServerState,
        handleRetryNewVersion,
        handleRetryCommand,
        handleDiscardCommand,
        handleAcknowledgeUnresolved,
        handleRecaptureAttachment,
        handleDiscardDutyChange,
        handleRetryDutyChange,
    };
}

export type TrackingAndAssignmentsState = ReturnType<
    typeof useTrackingAndAssignments
>;
