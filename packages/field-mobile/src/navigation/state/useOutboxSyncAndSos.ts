import { useCallback, useEffect, useRef } from 'react';
import { AppState, BackHandler } from 'react-native';
import { isSuspendedAccountError } from '../../auth/AuthContext';
import { useSosCancel } from '../../hooks/useSosCancel';
import { ApiClientError } from '../../services/apiClient';
import { createCommandId } from '../../services/commandOutbox';
import type {
    ActivateSosIncidentPayload,
    OutboxCommand,
    SosIncidentCategory,
} from '../../types/index';
import { captureBoundedEmergencyLocation } from '../emergencyLocation';
import { isSosIncidentOpen, isSosOnItsWay } from '../sosDeliveryState';
import type { FieldStatusRefreshState } from './useFieldStatusRefresh';
import type { JobsAndPushState } from './useJobsAndPush';
import type { NavigatorCoreState } from './useNavigatorCore';
import type { UnitLocationAndSosState } from './useUnitLocationAndSos';

const SOS_EXPIRY_RECHECK_MS = 1_000;

export function useOutboxSyncAndSos({
    user,
    status,
    apiClient,
    selectedJobId,
    setSelectedJobId,
    selectedAssetId,
    setSelectedAssetId,
    setJobs,
    setJobsError,
    outboxCommands,
    isOnline,
    isOutboxReady,
    setIsOutboxReady,
    activeSosIncident,
    setActiveSosIncident,
    setSosResolvedPendingAck,
    sosConfiguration,
    setIsSosActivating,
    activeAppView,
    setActiveAppView,
    setFuelFocusRequestId,
    dvirReturnView,
    setDvirReturnView,
    setWeather,
    setWeatherError,
    handleLogout,
    commandOutbox,
    getSosLocation,
    handleRequestFailure,
    fetchJobs,
    refreshWeather,
    refreshHosClocks,
    enrichSosLocation,
    refreshDvirStatus,
}: NavigatorCoreState &
    UnitLocationAndSosState &
    JobsAndPushState &
    FieldStatusRefreshState) {
    const syncQueue = useCallback(
        async (refreshViewState = true) => {
            if (
                status !== 'authenticated' ||
                isOnline !== true ||
                !isOutboxReady
            ) {
                return;
            }

            const commandsBefore = commandOutbox.getCommands();
            const pendingSosIds = new Set(
                commandsBefore
                    .filter(
                        (cmd) =>
                            cmd.type === 'activate_sos' &&
                            cmd.state !== 'completed' &&
                            cmd.state !== 'expired',
                    )
                    .map((cmd) => cmd.id),
            );
            const pendingDvirIds = new Set(
                commandsBefore
                    .filter(
                        (cmd) =>
                            cmd.type === 'submit_dvir' &&
                            cmd.state !== 'completed',
                    )
                    .map((cmd) => cmd.id),
            );

            const result = await commandOutbox.processQueue(apiClient);

            if (result.requiresAuthentication) {
                await handleLogout();

                return;
            }

            const commandsAfter = commandOutbox.getCommands();
            const completedSosCommand = commandsAfter.find(
                (cmd) => pendingSosIds.has(cmd.id) && cmd.state === 'completed',
            );
            const completedDvirCommand = commandsAfter.find(
                (cmd) =>
                    pendingDvirIds.has(cmd.id) && cmd.state === 'completed',
            );

            if (completedSosCommand) {
                const locationPromise =
                    captureBoundedEmergencyLocation(getSosLocation);

                try {
                    const incident = await apiClient.fetchActiveSosIncident();
                    setActiveSosIncident(incident);
                    await enrichSosLocation(
                        incident,
                        completedSosCommand.id,
                        locationPromise,
                    );
                } catch {
                    // Best-effort SOS refresh & location enrichment
                }
            }

            if (completedDvirCommand) {
                await refreshDvirStatus();
            }

            if (result.completed > 0 && refreshViewState) {
                await fetchJobs();
                await refreshHosClocks();

                if (!completedDvirCommand) {
                    await refreshDvirStatus();
                }
            }
        },
        [
            apiClient,
            commandOutbox,
            enrichSosLocation,
            fetchJobs,
            getSosLocation,
            handleLogout,
            refreshDvirStatus,
            refreshHosClocks,
            isOnline,
            isOutboxReady,
            status,
            setActiveSosIncident,
        ],
    );

    // Set while the newest press only adds to an alert that is already out, so
    // calling that press off never cancels the first alert (BR-SOS-009).
    const repeatPressRef = useRef<Promise<OutboxCommand | null> | null>(null);

    const handleActivateSos = useCallback(
        async (payload: ActivateSosIncidentPayload) => {
            if (sosConfiguration?.enabled === false) {
                return;
            }

            setIsSosActivating(true);

            try {
                const isRepeatPress =
                    isSosIncidentOpen(activeSosIncident) ||
                    commandOutbox.getCommands().some(isSosOnItsWay);
                const saving = commandOutbox.enqueueActivateSos(payload);
                repeatPressRef.current = isRepeatPress
                    ? saving.catch(() => null)
                    : null;
                const command = await saving;

                // The new alert is saved: the finished one can leave the sheet.
                setSosResolvedPendingAck(false);

                if (
                    activeSosIncident &&
                    !isSosIncidentOpen(activeSosIncident)
                ) {
                    setActiveSosIncident(null);
                }

                // Start the server attempt before location enrichment. GPS is
                // useful context, never a prerequisite for an emergency alert.
                const processPromise =
                    isOnline === true
                        ? commandOutbox.processQueue(apiClient)
                        : Promise.resolve(null);
                const locationPromise =
                    captureBoundedEmergencyLocation(getSosLocation);
                const result = await processPromise;

                if (result?.requiresAuthentication) {
                    await handleLogout();

                    return;
                }

                if (result && result.completed > 0) {
                    const incident = await apiClient.fetchActiveSosIncident();
                    setActiveSosIncident(incident);

                    if (incident && !incident.location) {
                        const location = await locationPromise;

                        if (location) {
                            try {
                                setActiveSosIncident(
                                    await apiClient.updateSosLocation(
                                        incident.id,
                                        location,
                                        command.id,
                                    ),
                                );
                            } catch {
                                // Delivery remains truthful; an optional location
                                // enrichment failure does not undo the alert.
                            }
                        }
                    }
                }
            } catch (error: unknown) {
                await handleRequestFailure(
                    error,
                    'Emergency SOS could not be saved on this device.',
                );
            } finally {
                setIsSosActivating(false);
            }
        },
        [
            activeSosIncident,
            apiClient,
            commandOutbox,
            getSosLocation,
            handleLogout,
            handleRequestFailure,
            isOnline,
            sosConfiguration?.enabled,
            setActiveSosIncident,
            setIsSosActivating,
            setSosResolvedPendingAck,
        ],
    );

    const handleCancelSos = useSosCancel({
        apiClient,
        commandOutbox,
        activeIncident: activeSosIncident,
        repeatPressRef,
        onIncident: setActiveSosIncident,
        onError: handleRequestFailure,
    });

    const handleClassifySos = useCallback(
        async (category: SosIncidentCategory, note?: string) => {
            if (!activeSosIncident) {
                return;
            }

            try {
                setActiveSosIncident(
                    await apiClient.classifySosIncident(
                        activeSosIncident.id,
                        category,
                        await createCommandId(),
                        note,
                        selectedAssetId ??
                            activeSosIncident.asset?.id ??
                            undefined,
                    ),
                );
            } catch (error: unknown) {
                if (
                    error instanceof ApiClientError &&
                    (error.status === 401 || isSuspendedAccountError(error))
                ) {
                    await handleLogout();
                }

                throw error;
            }
        },
        [
            activeSosIncident,
            apiClient,
            handleLogout,
            selectedAssetId,
            setActiveSosIncident,
        ],
    );

    useEffect(() => {
        let active = true;

        if (status === 'authenticated' && user) {
            queueMicrotask(() => {
                if (active) {
                    setIsOutboxReady(false);
                }
            });
            void commandOutbox
                .activateActor(user.id)
                .then(() => {
                    if (active) {
                        setIsOutboxReady(true);
                    }
                })
                .catch(() => {
                    if (active) {
                        setJobsError(
                            'Secure offline storage could not be initialized.',
                        );
                    }
                });
        } else {
            commandOutbox.deactivateActor();
            queueMicrotask(() => {
                if (active) {
                    setIsOutboxReady(false);
                }
            });
        }

        return () => {
            active = false;
        };
    }, [commandOutbox, status, user, setIsOutboxReady, setJobsError]);

    useEffect(() => {
        if (status === 'authenticated') {
            if (isOnline === true) {
                queueMicrotask(() => void fetchJobs());
                queueMicrotask(() => void refreshHosClocks());
            }
        } else {
            queueMicrotask(() => {
                setJobs([]);
                setSelectedJobId(null);
                setSelectedAssetId(null);
                setWeather(null);
                setWeatherError(null);
            });
        }
    }, [
        fetchJobs,
        isOnline,
        refreshHosClocks,
        refreshWeather,
        status,
        setJobs,
        setSelectedAssetId,
        setSelectedJobId,
        setWeather,
        setWeatherError,
    ]);

    useEffect(() => {
        if (isOnline === true && isOutboxReady) {
            queueMicrotask(() => void syncQueue());
        }
    }, [isOnline, isOutboxReady, syncQueue]);

    useEffect(() => {
        if (isOnline !== true || !isOutboxReady) {
            return;
        }

        const nextRetryAt = commandOutbox.getNextRetryAt();

        if (!nextRetryAt) {
            return;
        }

        const delay = Math.max(0, Date.parse(nextRetryAt) - Date.now());
        const timeout = setTimeout(() => void syncQueue(), delay);

        return () => clearTimeout(timeout);
    }, [commandOutbox, isOnline, isOutboxReady, outboxCommands, syncQueue]);

    // Runs without a network too: an SOS that ran out of time is never sent,
    // so the sheet must stop saying that it will be.
    useEffect(() => {
        const expiresAt = isOutboxReady
            ? commandOutbox.getNextSosExpiryAt()
            : null;

        if (!expiresAt) {
            return;
        }

        let timeout: ReturnType<typeof setTimeout>;
        let isStopped = false;

        const scheduleCheck = (delay: number) => {
            timeout = setTimeout(() => void markOverdueSos(), delay);
        };

        // A timer can fire just before the time limit, or while the outbox is
        // busy. Nothing changes then, so this has to look again by itself.
        const markOverdueSos = async () => {
            try {
                await commandOutbox.expireOverdueSos();
            } catch (error: unknown) {
                console.warn('Failed to mark an overdue SOS:', error);
            }

            if (!isStopped && commandOutbox.getNextSosExpiryAt()) {
                scheduleCheck(SOS_EXPIRY_RECHECK_MS);
            }
        };

        scheduleCheck(Math.max(0, Date.parse(expiresAt) - Date.now()));

        return () => {
            isStopped = true;
            clearTimeout(timeout);
        };
    }, [commandOutbox, isOutboxReady, outboxCommands]);

    useEffect(() => {
        const subscription = AppState.addEventListener('change', (state) => {
            if (state === 'active' && status === 'authenticated' && user) {
                void commandOutbox
                    .activateActor(user.id)
                    .then(() => void syncQueue())
                    .catch((error: unknown) => {
                        console.warn(
                            'Failed to reactivate outbox on app resume:',
                            error,
                        );
                    });
            }
        });

        return () => subscription.remove();
    }, [commandOutbox, status, syncQueue, user]);

    useEffect(() => {
        const subscription = BackHandler.addEventListener(
            'hardwareBackPress',
            () => {
                if (activeAppView !== 'main') {
                    if (activeAppView === 'dvir') {
                        setActiveAppView(dvirReturnView);
                        setDvirReturnView('main');
                    } else {
                        if (activeAppView === 'fuel') {
                            setFuelFocusRequestId(null);
                        }

                        setActiveAppView('main');
                    }

                    return true;
                }

                if (selectedJobId !== null) {
                    setSelectedJobId(null);
                    setSelectedAssetId(null);

                    return true;
                }

                return false;
            },
        );

        return () => subscription.remove();
    }, [
        activeAppView,
        dvirReturnView,
        selectedJobId,
        setActiveAppView,
        setDvirReturnView,
        setFuelFocusRequestId,
        setSelectedAssetId,
        setSelectedJobId,
    ]);

    return {
        syncQueue,
        handleActivateSos,
        handleCancelSos,
        handleClassifySos,
    };
}

export type OutboxSyncAndSosState = ReturnType<typeof useOutboxSyncAndSos>;
