import { useCallback, useEffect, useMemo } from 'react';
import { offlineSessionVerificationError } from '../../auth/AuthContext';
import { useTrackingPause } from '../../hooks/useTrackingPause';
import { useUnitLink } from '../../hooks/useUnitLink';
import { nativeLocationAdapter } from '../../native/locationAdapter';
import { LocationSharingService } from '../../services/locationService';
import { configurePlaceLookup } from '../../services/placeNames';
import { sosConfigStore } from '../../storage/sosConfigStore';
import type { SosConfiguration } from '../../types/index';
import type { AppNavigatorProps } from '../appNavigatorTypes';
import { SOS_LIVE_FIX_WAIT_MS } from '../emergencyLocation';
import type { NavigatorCoreState } from './useNavigatorCore';

export function useUnitLocationAndSos({
    unitLinkStore,
    trackingPauseStore,
    user,
    status,
    bootstrap,
    apiClient,
    authError,
    setJobsError,
    outboxCommands,
    setOutboxCommands,
    isOnline,
    setIsOnline,
    activeSosIncident,
    setActiveSosIncident,
    activeSosIncidentRef,
    setSosResolvedPendingAck,
    sosClearedCommandId,
    setSosClearedCommandId,
    sosConfiguration,
    setSosConfiguration,
    previousOnlineRef,
    commandOutbox,
    connectivity,
}: AppNavigatorProps & NavigatorCoreState) {
    const locationService = useMemo(
        () => new LocationSharingService(commandOutbox),
        [commandOutbox],
    );
    // Held by the server so every phone agrees; saved on the phone so a
    // restart or a dead zone keeps it. Release removes it.
    const {
        unitLink,
        link: linkUnit,
        unlink: unlinkUnit,
    } = useUnitLink(
        user?.id,
        {
            canFetch: status === 'authenticated' && isOnline === true,
            apiClient,
            outbox: commandOutbox,
            outboxCommands,
        },
        unitLinkStore,
    );
    const isUnitLinked = unitLink !== null;
    const {
        pausedByOperator,
        markPaused: markTrackingPaused,
        clearPause: clearTrackingPause,
    } = useTrackingPause(user?.id, unitLink, trackingPauseStore);
    const getCurrentLocation = useCallback(
        (isStationary = false) =>
            nativeLocationAdapter.getCurrentLocation(isStationary),
        [],
    );
    const getTrackingLocation = useCallback(
        () => nativeLocationAdapter.getTrackingLocation(),
        [],
    );
    // SOS wants the most precise fix available: a live high-accuracy GPS
    // reading first, then the general fallback chain (fresh cache, last known).
    const getSosLocation = useCallback(async () => {
        const live = nativeLocationAdapter.getTrackingLocation();
        live.catch(() => undefined);

        // Wait briefly for a live high-accuracy fix; if the radio is slow,
        // answer with the fresh-cache/fallback chain so the operator sees a
        // position within seconds. The SOS sheet refreshes every 10 s and
        // keeps the more accurate fix, so a later live reading still wins.
        const quick = await Promise.race([
            live.catch(() => null),
            new Promise<null>((resolve) =>
                setTimeout(() => resolve(null), SOS_LIVE_FIX_WAIT_MS),
            ),
        ]);

        return quick ?? nativeLocationAdapter.getCurrentLocation(false);
    }, []);

    useEffect(() => {
        configurePlaceLookup({
            server:
                status === 'authenticated'
                    ? (lat, lon) => apiClient.fetchPlace(lat, lon)
                    : null,
            device: (lat, lon) =>
                nativeLocationAdapter.reverseGeocodeAddress(lat, lon),
        });
    }, [apiClient, status]);

    const refreshActiveSosIncident = useCallback(async () => {
        if (status !== 'authenticated') {
            return;
        }

        try {
            const nextIncident = await apiClient.fetchActiveSosIncident();
            const previousIncident = activeSosIncidentRef.current;

            if (
                nextIncident === null &&
                previousIncident !== null &&
                previousIncident.status !== 'resolved' &&
                previousIncident.status !== 'cancelled'
            ) {
                setSosResolvedPendingAck(true);
            } else if (nextIncident !== null) {
                setSosResolvedPendingAck(false);
            }

            setActiveSosIncident(nextIncident);
        } catch {
            // SOS refresh is best-effort. The local delivery state remains
            // visible until the server can be reached again.
        }
    }, [
        apiClient,
        status,
        activeSosIncidentRef,
        setActiveSosIncident,
        setSosResolvedPendingAck,
    ]);

    useEffect(
        () => commandOutbox.subscribe(setOutboxCommands),
        [commandOutbox, setOutboxCommands],
    );

    useEffect(() => {
        let active = true;
        const unsubscribe = connectivity.subscribe((online) => {
            setIsOnline(online);

            if (online === false) {
                setJobsError(null);
            }
        });

        void connectivity
            .fetchIsOnline()
            .then((online) => {
                if (active) {
                    setIsOnline(online);

                    if (online === false) {
                        setJobsError(null);
                    }
                }
            })
            .catch(() => {
                if (active) {
                    setIsOnline(false);
                    setJobsError(null);
                }
            });

        return () => {
            active = false;
            unsubscribe();
        };
    }, [connectivity, setIsOnline, setJobsError]);

    useEffect(() => {
        if (status !== 'authenticated' || !user) {
            return;
        }

        let active = true;

        void sosConfigStore
            .read(user.id)
            .then((saved) => {
                if (!active || !saved) {
                    return;
                }

                setSosConfiguration(saved);
                commandOutbox.setSosRetryWindowMs(
                    saved.automatic_retry_window_minutes * 60 * 1000,
                );
            })
            .catch(() => undefined);

        return () => {
            active = false;
        };
    }, [commandOutbox, status, user, setSosConfiguration]);

    useEffect(() => {
        if (status !== 'authenticated' || !user || isOnline !== true) {
            return;
        }

        let active = true;
        queueMicrotask(() => {
            if (!active) {
                return;
            }

            void refreshActiveSosIncident();
            void apiClient
                .fetchSosConfiguration()
                .then((configuration) => {
                    if (!active) {
                        return;
                    }

                    setSosConfiguration(configuration);
                    commandOutbox.setSosRetryWindowMs(
                        configuration.automatic_retry_window_minutes *
                            60 *
                            1000,
                    );
                    void sosConfigStore
                        .write(user.id, configuration)
                        .catch(() => undefined);
                })
                .catch(() => undefined);
        });

        return () => {
            active = false;
        };
    }, [
        apiClient,
        commandOutbox,
        isOnline,
        refreshActiveSosIncident,
        status,
        user,
        setSosConfiguration,
    ]);

    useEffect(() => {
        const hasSosDisabledFailure = outboxCommands.some(
            (command) =>
                command.type === 'activate_sos' &&
                command.state === 'failed' &&
                command.error?.code === 'SOS_DISABLED',
        );

        if (hasSosDisabledFailure && sosConfiguration.enabled !== false) {
            const disabledConfig: SosConfiguration = {
                ...sosConfiguration,
                enabled: false,
            };
            queueMicrotask(() => {
                setSosConfiguration(disabledConfig);
            });

            if (user?.id) {
                void sosConfigStore
                    .write(user.id, disabledConfig)
                    .catch(() => undefined);
            }
        }
    }, [outboxCommands, sosConfiguration, user?.id, setSosConfiguration]);

    useEffect(() => {
        if (
            status !== 'authenticated' ||
            !activeSosIncident ||
            activeSosIncident.status === 'resolved' ||
            activeSosIncident.status === 'cancelled'
        ) {
            return;
        }

        const interval = setInterval(() => {
            if (isOnline === true) {
                void refreshActiveSosIncident();
            }
        }, 30_000);

        return () => clearInterval(interval);
    }, [activeSosIncident, isOnline, refreshActiveSosIncident, status]);

    const newestSosCommand = outboxCommands
        .filter((command) => command.type === 'activate_sos')
        .sort((left, right) =>
            right.createdAt.localeCompare(left.createdAt),
        )[0];
    const completedSosCommandId =
        newestSosCommand?.state === 'completed' ? newestSosCommand.id : null;

    useEffect(() => {
        // A completed SOS with no active incident is either still being
        // fetched or already closed on the server. Ask once; only a confirmed
        // "no active incident" re-arms the sheet for a new SOS.
        if (
            status !== 'authenticated' ||
            isOnline !== true ||
            activeSosIncident ||
            !completedSosCommandId ||
            sosClearedCommandId === completedSosCommandId
        ) {
            return;
        }

        let cancelled = false;
        void apiClient
            .fetchActiveSosIncident()
            .then((incident) => {
                if (cancelled) {
                    return;
                }

                if (incident) {
                    setActiveSosIncident(incident);
                } else {
                    setSosClearedCommandId(completedSosCommandId);
                }
            })
            .catch(() => {
                // Stay on the truthful "delivered" state until reachable.
            });

        return () => {
            cancelled = true;
        };
    }, [
        activeSosIncident,
        apiClient,
        completedSosCommandId,
        isOnline,
        sosClearedCommandId,
        status,
        setActiveSosIncident,
        setSosClearedCommandId,
    ]);

    useEffect(() => {
        const reconnected =
            previousOnlineRef.current === false && isOnline === true;
        previousOnlineRef.current = isOnline;

        if (
            reconnected &&
            status === 'unauthenticated' &&
            authError === offlineSessionVerificationError
        ) {
            queueMicrotask(() => void bootstrap());
        }
    }, [authError, bootstrap, isOnline, status, previousOnlineRef]);

    return {
        locationService,
        unitLink,
        linkUnit,
        unlinkUnit,
        isUnitLinked,
        pausedByOperator,
        markTrackingPaused,
        clearTrackingPause,
        getCurrentLocation,
        getTrackingLocation,
        getSosLocation,
        refreshActiveSosIncident,
        newestSosCommand,
        completedSosCommandId,
    };
}

export type UnitLocationAndSosState = ReturnType<typeof useUnitLocationAndSos>;
