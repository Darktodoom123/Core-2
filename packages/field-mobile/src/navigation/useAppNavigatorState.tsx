import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppStateStatus } from 'react-native';
import {
    Alert,
    AppState,
    BackHandler,
    Platform,
    useWindowDimensions,
} from 'react-native';
import {
    useAuth,
    isSuspendedAccountError,
    offlineSessionVerificationError,
} from '../auth/AuthContext';
import {
    activeJobs,
    currentJobFor,
} from '../components/cards/job-card/job-lifecycle';
import type { SyncStatusValue } from '../components/layout/sync-status-context';
import { buildReplacementRequest } from '../components/sheets/replacement-request/replacement-request';
import type { DigitalSignatureData } from '../components/signature/DigitalSignatureModal';
import {
    defaultNetworkMonitor,
    isFetchError,
} from '../connectivity/networkMonitor';
import { useAppUpdates } from '../hooks/useAppUpdates';
import { useLastServerView } from '../hooks/useLastServerView';
import { useResumeTracking } from '../hooks/useResumeTracking';
import { useServerPostTrip } from '../hooks/useServerPostTrip';
import { useSosCancel } from '../hooks/useSosCancel';
import { useTrackingPause } from '../hooks/useTrackingPause';
import { useUnitLink } from '../hooks/useUnitLink';
import {
    startBackgroundLocationUpdates,
    stopBackgroundLocationUpdates,
} from '../native/backgroundLocationBridge';
import { nativeLocationAdapter } from '../native/locationAdapter';
import { walletAssets } from '../screens/documents/document-catalog';
import { deriveDvirStatusFromInspections } from '../screens/dvir/dvir-readiness';
import { HOS_CERTIFICATION_STATEMENT } from '../screens/hos/hos-constants';
import {
    planDutyCommand,
    queuedHosCommands,
    serverClockOffsetMs,
} from '../screens/hos/hos-duty-command';
import type { TimelineDayHistory } from '../screens/HosScreen';
import type {
    RentalCheckoutData,
    RentalReturnData,
} from '../screens/RentalHandoverScreen';
import { ApiClientError } from '../services/apiClient';
import { buildClientVersionTag } from '../services/appUpdates';
import { rawAppVersion } from '../services/appVersion';
import {
    CommandOutboxManager,
    createCommandId,
} from '../services/commandOutbox';
import { durableAttachmentStorage } from '../services/durableAttachmentStorage';
import { jobReportPayload } from '../services/jobReportPayload';
import { JobsEtagTracker } from '../services/jobsEtag';
import { LocationSharingService } from '../services/locationService';
import type { TapNotice } from '../services/notification-tap-notice';
import {
    checkNotificationPermissions,
    clearNotificationTokenCache,
    configureNotificationHandler,
    extractEventFromNotification,
    extractJobIdFromNotification,
    extractTicketIdFromNotification,
    getLastNotificationResponseAsync,
    registerDevicePushToken,
    requestNotificationPermissions,
    revokeDevicePushToken,
    setupNotificationListeners,
} from '../services/notificationService';
import { projectOutbox } from '../services/outboxProjection';
import {
    configurePlaceLookup,
    placeLabel,
    resolvePlace,
} from '../services/placeNames';
import { createDefaultOutboxRepository } from '../storage/outboxRepository';
import { sosConfigStore } from '../storage/sosConfigStore';
import { useTheme } from '../theme';
import type {
    CurrentHosShiftResponse,
    DispatchJob,
    DispatchStatus,
    DutyStatus,
    OutboxCommand,
    ActivateSosIncidentPayload,
    SosConfiguration,
    SosDeliveryState,
    SosIncident,
    SosIncidentCategory,
    ShiftInfo,
    StandbyReason,
    WeatherTelemetry,
    ReportDelayPayload,
} from '../types/index';
import type { AppNavigatorProps } from './appNavigatorTypes';
import { dutyTarget } from './dutyTarget';
import {
    SOS_LIVE_FIX_WAIT_MS,
    captureBoundedEmergencyLocation,
} from './emergencyLocation';
import { mapHosCycleHistory } from './hosCycleHistory';
import { shiftStateFromServer } from './shiftFromServer';
import { statusBarAppearance } from './status-bar-appearance';

export function useAppNavigatorState({
    networkMonitor,
    outboxHasher,
    outboxRepository,
    unitLinkStore,
    trackingPauseStore,
    lastServerViewStores,
    onReady,
}: AppNavigatorProps) {
    const {
        user,
        status,
        bootstrap,
        logout,
        isInitializing,
        apiClient,
        error: authError,
    } = useAuth();
    const [selectedJobId, setSelectedJobId] = useState<number | null>(null);
    const [selectedAssetId, setSelectedAssetId] = useState<number | null>(null);
    const [jobs, setJobs] = useState<DispatchJob[]>([]);
    // Finished jobs are history: they never drive tracking, the unit or the site.
    const liveJobs = useMemo(() => activeJobs(jobs), [jobs]);
    const [jobsError, setJobsError] = useState<string | null>(null);
    const [tapNotice, setTapNotice] = useState<TapNotice | null>(null);
    const [outboxCommands, setOutboxCommands] = useState<OutboxCommand[]>([]);
    const [isLoadingJobs, setIsLoadingJobs] = useState(false);
    const [hasJobsAnswer, setHasJobsAnswer] = useState(false);
    const [isOnline, setIsOnline] = useState<boolean | null>(null);
    const [isOutboxReady, setIsOutboxReady] = useState(false);
    const [profileOutboxSheetOpen, setProfileOutboxSheetOpen] = useState(false);
    const [locationSharingActive, setLocationSharingActive] = useState(false);
    const [locationTrackingError, setLocationTrackingError] = useState<
        string | null
    >(null);
    const [sosSheetOpen, setSosSheetOpen] = useState(false);
    const [activeSosIncident, setActiveSosIncident] =
        useState<SosIncident | null>(null);
    const activeSosIncidentRef = useRef<SosIncident | null>(null);
    useEffect(() => {
        activeSosIncidentRef.current = activeSosIncident;
    }, [activeSosIncident]);
    // True after a previously active SOS disappears on server poll (manager resolved it),
    // until the operator explicitly taps Done.
    const [sosResolvedPendingAck, setSosResolvedPendingAck] = useState(false);
    // Id of the last completed or dismissed SOS command so a new SOS can be raised.
    const [sosClearedCommandId, setSosClearedCommandId] = useState<
        string | null
    >(null);
    const [sosConfiguration, setSosConfiguration] = useState<SosConfiguration>({
        enabled: true,
        automatic_retry_window_minutes: 15,
        actions: [],
    });
    const [isSosActivating, setIsSosActivating] = useState(false);
    const { theme } = useTheme();
    const [activeAppView, setActiveAppView] = useState<
        | 'main'
        | 'dvir'
        | 'documents'
        | 'inspection'
        | 'fuel'
        | 'hos'
        | 'rental'
        | 'dispatch'
        | 'profile'
    >('main');
    const [dvirInitialMode, setDvirInitialMode] = useState<
        'pre_trip' | 'post_trip'
    >('pre_trip');
    const [fuelFocusRequestId, setFuelFocusRequestId] = useState<number | null>(
        null,
    );
    const appUpdateSafetyState = useMemo(
        () => ({
            hasActiveSos:
                activeSosIncident !== null || sosSheetOpen || isSosActivating,
            hasUnsavedForm:
                activeAppView === 'dvir' ||
                activeAppView === 'inspection' ||
                activeAppView === 'rental',
            isOutboxSubmitting: outboxCommands.some(
                (command) => command.state === 'syncing',
            ),
        }),
        [
            activeAppView,
            activeSosIncident,
            isSosActivating,
            outboxCommands,
            sosSheetOpen,
        ],
    );
    const appUpdates = useAppUpdates({
        isOnline: isOnline === true,
        safetyState: appUpdateSafetyState,
    });
    const clientVersionTag = useMemo(
        () =>
            buildClientVersionTag(
                rawAppVersion(),
                appUpdates.diagnostics.updateId,
            ),
        [appUpdates.diagnostics.updateId],
    );
    // Server time minus phone time; keeps duty events on the server's clock.
    const serverClockOffsetRef = useRef(0);
    // The ETag belongs to the exact list the server sent. Any other list
    // (restored, changed here, cleared) has none, so the next fetch is full.
    const jobsEtags = useMemo(() => new JobsEtagTracker(), []);
    const jobsRef = useRef<DispatchJob[]>(jobs);
    useEffect(() => {
        jobsRef.current = jobs;
    }, [jobs]);
    const [shiftInfo, setShiftInfo] = useState<ShiftInfo>({
        status: 'off_shift',
        dutyStatus: 'off_duty',
        startedAt: null,
        hoursElapsed: undefined,
        shiftElapsedMinutes: null,
        operatingMinutes: null,
        drivingMinutes: null,
        standbyMinutes: null,
        breakMinutes: null,
    });
    const [timelineHistory, setTimelineHistory] = useState<
        TimelineDayHistory[]
    >([]);
    // Unit code of the last post-trip DVIR saved this shift; cleared on release.
    const [postTripDoneFor, setPostTripDoneFor] = useState<string | null>(null);
    // ISO start of the server's active shift; bounds which post-trips count.
    const [shiftStartedAtIso, setShiftStartedAtIso] = useState<string | null>(
        null,
    );
    const applyShift = useCallback((shift: CurrentHosShiftResponse) => {
        const next = shiftStateFromServer(shift);

        if (next) {
            setShiftStartedAtIso(next.startedAtIso);
            setShiftInfo(next.shiftInfo);
        }
    }, []);
    const lastServerViewHandlers = useMemo(
        () => ({ restoreJobs: setJobs, restoreShift: applyShift }),
        [applyShift],
    );
    // The last jobs and shift the server sent, shown after an offline start.
    const {
        restoredFrom: lastServerViewAt,
        rememberJobs,
        rememberShift,
        forget: forgetServerView,
    } = useLastServerView(
        user?.id,
        lastServerViewHandlers,
        lastServerViewStores,
    );
    // Where the DVIR's back button returns to (HoS opens the post-trip).
    const [dvirReturnView, setDvirReturnView] = useState<'main' | 'hos'>(
        'main',
    );
    const [dvirStatus, setDvirStatus] = useState<
        'pending' | 'cleared' | 'passed' | 'defect'
    >('pending');
    const [weather, setWeather] = useState<WeatherTelemetry | null>(null);
    const [isLoadingWeather, setIsLoadingWeather] = useState(false);
    const [weatherError, setWeatherError] = useState<string | null>(null);
    // Null until the device answers; the UI shows "Checking…", not "Active".
    const [pushNotificationsEnabled, setPushNotificationsEnabled] = useState<
        boolean | null
    >(null);
    const [sosResponderNotice, setSosResponderNotice] = useState<{
        incidentId: string;
        reporterName: string;
        category: string;
        dispatchReference?: string;
        receivedAt?: string;
    } | null>(null);
    const hasHandledColdStartRef = useRef<boolean>(false);
    const previousOnlineRef = useRef<boolean | null>(null);
    const lastAuthenticatedUserIdRef = useRef<number | null>(null);

    // Reset push token cache, selected job, and responder notices across logout or account switches
    useEffect(() => {
        if (status !== 'authenticated') {
            queueMicrotask(() => {
                setSosResponderNotice(null);
                setActiveSosIncident(null);
                setSosResolvedPendingAck(false);
                setSelectedJobId(null);
                setJobs([]);
                setJobsError(null);
                setActiveAppView('main');
                setTimelineHistory([]);
                setDvirStatus('pending');
            });
            clearNotificationTokenCache();
        } else if (
            user?.id &&
            lastAuthenticatedUserIdRef.current !== null &&
            lastAuthenticatedUserIdRef.current !== user.id
        ) {
            // Account switch while remaining authenticated
            queueMicrotask(() => {
                setSosResponderNotice(null);
                setActiveSosIncident(null);
                setSosResolvedPendingAck(false);
                setSelectedJobId(null);
                setJobs([]);
                setJobsError(null);
                setActiveAppView('main');
                setTimelineHistory([]);
                setDvirStatus('pending');
            });
            clearNotificationTokenCache();
        }

        lastAuthenticatedUserIdRef.current = user?.id ?? null;
    }, [status, user?.id]);

    const handleLogout = useCallback(async () => {
        try {
            await revokeDevicePushToken(apiClient);
        } catch {
            // Best effort push token revocation
        }

        // A shared phone must not show this operator's jobs to the next one.
        forgetServerView();
        await logout();
    }, [apiClient, forgetServerView, logout]);
    const { width } = useWindowDimensions();
    const isCompact = width < 600;

    const commandOutbox = useMemo(
        () =>
            new CommandOutboxManager({
                hasher: outboxHasher,
                repository: outboxRepository ?? createDefaultOutboxRepository(),
            }),
        [outboxHasher, outboxRepository],
    );
    const connectivity = useMemo(
        () => networkMonitor ?? defaultNetworkMonitor,
        [networkMonitor],
    );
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
    }, [apiClient, status]);

    useEffect(
        () => commandOutbox.subscribe(setOutboxCommands),
        [commandOutbox],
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
    }, [connectivity]);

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
    }, [commandOutbox, status, user]);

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
    }, [outboxCommands, sosConfiguration, user?.id]);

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
    }, [authError, bootstrap, isOnline, status]);

    const handleRequestFailure = useCallback(
        async (err: unknown, fallback: string) => {
            if (
                err instanceof ApiClientError &&
                (err.status === 401 || isSuspendedAccountError(err))
            ) {
                await handleLogout();

                return;
            }

            // Suppress fetch and offline errors so field workers are not confused
            if (isFetchError(err) || isOnline === false) {
                return;
            }

            setJobsError(err instanceof Error ? err.message : fallback);
        },
        [handleLogout, isOnline],
    );

    const fetchJobs = useCallback(async () => {
        if (status !== 'authenticated' || isOnline !== true) {
            return;
        }

        setIsLoadingJobs(true);
        setJobsError(null);

        try {
            const answer = await apiClient.fetchAssignedJobsIfChanged(
                jobsEtags.etagFor(jobsRef.current),
            );

            if (answer.status === 'not_modified') {
                // The server confirmed what is shown; refresh "last updated".
                rememberJobs(jobsRef.current);
            } else {
                const prevAssetIds = jobsRef.current
                    .flatMap(
                        (job) =>
                            job.asset_assignments?.map(
                                (asset) => asset.operational_asset_id,
                            ) ?? [],
                    )
                    .join(',');
                const nextAssetIds = answer.jobs
                    .flatMap(
                        (job) =>
                            job.asset_assignments?.map(
                                (asset) => asset.operational_asset_id,
                            ) ?? [],
                    )
                    .join(',');

                if (prevAssetIds !== nextAssetIds) {
                    setDvirStatus((prev) =>
                        prev === 'defect' ? 'pending' : prev,
                    );
                }

                jobsRef.current = answer.jobs;
                jobsEtags.remember(answer.jobs, answer.etag);
                setJobs(answer.jobs);
                rememberJobs(answer.jobs);
            }
        } catch (error: unknown) {
            if (
                error instanceof ApiClientError &&
                (error.status === 401 || isSuspendedAccountError(error))
            ) {
                await handleLogout();

                return;
            }

            // Offline or network fetch failure: do not show error banner.
            if (isFetchError(error)) {
                return;
            }

            await handleRequestFailure(
                error,
                'Failed to fetch assigned dispatches.',
            );
        } finally {
            setIsLoadingJobs(false);
            setHasJobsAnswer(true);
        }
    }, [
        apiClient,
        handleLogout,
        handleRequestFailure,
        isOnline,
        jobsEtags,
        rememberJobs,
        status,
    ]);

    // Native mobile push notifications: token lifecycle, foreground data refresh, and authorized notification-tap navigation
    useEffect(() => {
        if (status !== 'authenticated') {
            return;
        }

        configureNotificationHandler();

        // Check permission state and update status
        void checkNotificationPermissions().then((granted) => {
            setPushNotificationsEnabled(granted);
        });

        // Register device push token with backend
        void registerDevicePushToken(
            apiClient,
            clientVersionTag,
            Platform.OS === 'ios' ? 'ios' : 'android',
        ).then((res) => {
            if (res.status === 'registered') {
                setPushNotificationsEnabled(true);
            } else if (res.status === 'permission_denied') {
                setPushNotificationsEnabled(false);
            }
        });

        const handleNotificationNavigation = async (
            data: Record<string, unknown> | undefined,
        ) => {
            if (!data) {
                return;
            }

            if (status !== 'authenticated' || !user?.id) {
                return;
            }

            // Verify recipient isolation if recipient_id is present
            const recipientId =
                typeof data.recipient_id === 'number' ||
                typeof data.recipient_id === 'string'
                    ? Number(data.recipient_id)
                    : null;

            if (recipientId !== null && recipientId !== user.id) {
                setJobsError(
                    'This notification was intended for a different user account.',
                );

                return;
            }

            // Best-effort record push opened with backend for audit and lifecycle tracking
            const ticketId = extractTicketIdFromNotification(data);

            if (ticketId) {
                void apiClient
                    .recordPushOpened(ticketId)
                    .catch(() => undefined);
            }

            const event = extractEventFromNotification(data);

            // Handle Emergency SOS alert tap separately from dispatch navigation
            if (event === 'safety.sos_received') {
                const incidentId =
                    typeof data.incident_id === 'string'
                        ? data.incident_id
                        : typeof data.relevance_id === 'string'
                          ? data.relevance_id
                          : null;

                if (!incidentId) {
                    setJobsError(
                        'Emergency incident reference is missing from notification.',
                    );

                    return;
                }

                try {
                    const incident =
                        await apiClient.fetchSosIncident(incidentId);

                    if (!incident) {
                        setJobsError(
                            'Emergency incident was not found or has been removed.',
                        );

                        return;
                    }

                    if (
                        incident.status === 'resolved' ||
                        incident.status === 'cancelled'
                    ) {
                        setJobsError(
                            `Emergency incident #${incident.id.slice(0, 8)} is already ${incident.status}.`,
                        );

                        return;
                    }

                    // DO NOT open operator EmergencySosSheet (that is for reporting SOS, not responding)
                    // DO NOT automatically acknowledge the incident
                    // Set authorized responder notice directing user to Central Safety Desk
                    setSosResponderNotice({
                        incidentId: incident.id,
                        reporterName:
                            incident.reporter?.name || 'Field Operator',
                        category: incident.category || 'Emergency',
                        dispatchReference: incident.dispatch?.reference,
                        receivedAt: incident.received_at ?? undefined,
                    });
                } catch (err: unknown) {
                    const errorStatus =
                        err instanceof ApiClientError ? err.status : null;

                    if (errorStatus === 403) {
                        setJobsError(
                            'You are not authorized to view this emergency incident.',
                        );
                    } else if (errorStatus === 404) {
                        setJobsError(
                            'Emergency incident was not found or has been removed.',
                        );
                    } else {
                        setJobsError(
                            'Failed to fetch emergency incident state. Verify network connection.',
                        );
                    }
                }

                return;
            }

            // Fuel decisions open the request in Fuel Management, not Dispatch.
            if (
                event === 'fuel.status_changed' ||
                event === 'fuel.po_extended'
            ) {
                const fuelRequestId = Number(data.fuel_request_id);

                setFuelFocusRequestId(
                    Number.isInteger(fuelRequestId) && fuelRequestId > 0
                        ? fuelRequestId
                        : null,
                );
                setActiveAppView('fuel');

                return;
            }

            const targetJobId = extractJobIdFromNotification(data);

            if (targetJobId === null) {
                return;
            }

            const reference =
                typeof data.reference === 'string'
                    ? data.reference
                    : `JOB-${targetJobId}`;
            const jobTitle = typeof data.title === 'string' ? data.title : null;

            // Handle cancellation or release notification taps
            if (
                event === 'dispatch.cancelled' ||
                (event === 'dispatch.reassigned' && data.action === 'released')
            ) {
                if (isOnline === true) {
                    void fetchJobs();
                }

                setActiveAppView('main');
                setTapNotice({
                    kind:
                        event === 'dispatch.cancelled'
                            ? 'cancelled'
                            : 'reassigned',
                    jobId: targetJobId,
                    reference,
                    title: jobTitle,
                });

                return;
            }

            try {
                // Verify server state and authorization
                const assignedJobs = await apiClient.fetchAssignedJobs();
                setJobs(assignedJobs || []);

                const isAssigned = (assignedJobs || []).some(
                    (j) => j.id === targetJobId,
                );

                if (isAssigned) {
                    setTapNotice(null);
                    setSelectedJobId(targetJobId);
                    setActiveAppView('dispatch');
                } else {
                    setActiveAppView('main');
                    setTapNotice({
                        kind: 'reassigned',
                        jobId: targetJobId,
                        reference,
                        title: jobTitle,
                    });
                }
            } catch {
                // Fallback to currently loaded jobs if offline or network failure
                setJobs((currentJobs) => {
                    const localMatch = currentJobs.some(
                        (j) => j.id === targetJobId,
                    );

                    if (localMatch) {
                        setSelectedJobId(targetJobId);
                        setActiveAppView('dispatch');
                    } else {
                        setActiveAppView('main');
                        setTapNotice({
                            kind: 'offline',
                            jobId: targetJobId,
                            reference,
                            title: jobTitle,
                            onRetry: () => {
                                setTapNotice(null);
                                void handleNotificationNavigation(data);
                            },
                        });
                    }

                    return currentJobs;
                });
            }
        };

        // Check if cold started from a notification response tap (guarded to run once per app launch)
        if (!hasHandledColdStartRef.current) {
            hasHandledColdStartRef.current = true;
            void getLastNotificationResponseAsync()
                .then((response) => {
                    if (response?.notification?.request?.content?.data) {
                        void handleNotificationNavigation(
                            response.notification.request.content
                                .data as Record<string, unknown>,
                        );
                    }
                })
                .catch(() => {
                    // Tolerate cold start check failures
                });
        }

        // Listen for foreground pushes and background/lock-screen notification taps
        const unsubscribe = setupNotificationListeners({
            onNotificationReceived: () => {
                // Foreground push received: quietly reconcile assigned jobs data without disruptive alerts
                if (isOnline === true) {
                    void fetchJobs();
                }
            },
            onNotificationResponse: (response) => {
                const data = response?.notification?.request?.content?.data as
                    Record<string, unknown> | undefined;
                void handleNotificationNavigation(data);
            },
            onTokenRefresh: () => {
                void registerDevicePushToken(
                    apiClient,
                    clientVersionTag,
                    Platform.OS === 'ios' ? 'ios' : 'android',
                );
            },
        });

        return () => {
            unsubscribe();
        };
    }, [
        apiClient,
        clientVersionTag,
        fetchJobs,
        isOnline,
        refreshActiveSosIncident,
        status,
        user?.id,
    ]);

    const handleRequestPushPermissions = useCallback(async () => {
        const granted = await requestNotificationPermissions();
        setPushNotificationsEnabled(granted);

        if (granted) {
            void registerDevicePushToken(
                apiClient,
                clientVersionTag,
                Platform.OS === 'ios' ? 'ios' : 'android',
            );
        }
    }, [apiClient, clientVersionTag]);

    const refreshWeather = useCallback(async () => {
        if (!isUnitLinked) {
            return;
        }

        setIsLoadingWeather(true);
        setWeatherError(null);

        try {
            let lat: number;
            let lon: number;

            try {
                const loc = await getCurrentLocation(false);

                if (
                    loc?.latitude === undefined ||
                    loc?.longitude === undefined ||
                    loc?.latitude === null ||
                    loc?.longitude === null
                ) {
                    throw new Error('Device GPS location is unavailable.');
                }

                lat = loc.latitude;
                lon = loc.longitude;
            } catch (geoErr) {
                const raw =
                    geoErr instanceof Error ? geoErr.message.toLowerCase() : '';
                let friendly =
                    'Turn on GPS or step into an open area, then tap retry.';

                if (
                    raw.includes('permission') ||
                    raw.includes('denied') ||
                    raw.includes('settings')
                ) {
                    friendly =
                        'Allow location in your phone settings to see site wind and safety.';
                }

                setWeatherError(friendly);
                setWeather(null);

                return;
            }

            try {
                const [placeResult, weatherResult] = await Promise.allSettled([
                    resolvePlace(lat, lon),
                    apiClient.fetchLocationWeather(lat, lon),
                ]);

                if (weatherResult.status === 'rejected') {
                    throw weatherResult.reason;
                }

                const data = weatherResult.value;
                const nearest =
                    placeResult.status === 'fulfilled'
                        ? placeLabel(placeResult.value)
                        : null;

                // Nearest address only; never coordinates dressed as a name.
                data.location_name =
                    nearest ?? (data.location_name?.trim() || null);

                setWeather(data);
                setWeatherError(null);
            } catch {
                setWeatherError(
                    'Check your Wi-Fi or cellular data, then tap retry.',
                );
                setWeather(null);
            }
        } finally {
            setIsLoadingWeather(false);
        }
    }, [apiClient, getCurrentLocation, isUnitLinked]);

    const refreshHosClocks = useCallback(async () => {
        if (status !== 'authenticated' || isOnline !== true) {
            return;
        }

        try {
            const currentShift = await apiClient.fetchCurrentHosShift();

            try {
                const cycleHistory = await apiClient.fetchHosCycleHistory(8);
                setTimelineHistory(mapHosCycleHistory(cycleHistory));
            } catch {
                // Keep the last server-accepted history when the audit request
                // is temporarily unavailable.
            }

            serverClockOffsetRef.current = serverClockOffsetMs(
                currentShift?.clocks?.server_time,
                Date.now(),
            );

            if (currentShift?.clocks) {
                applyShift(currentShift);
                rememberShift(currentShift);
            }
        } catch {
            // Keep local shift info if offline or fetch fails
        }
    }, [apiClient, applyShift, isOnline, rememberShift, status]);

    const enrichSosLocation = useCallback(
        async (
            incident: SosIncident | null,
            commandId: string,
            locationPromise: ReturnType<typeof captureBoundedEmergencyLocation>,
        ) => {
            if (!incident || incident.location) {
                return;
            }

            const location = await locationPromise;

            if (!location) {
                return;
            }

            try {
                setActiveSosIncident(
                    await apiClient.updateSosLocation(
                        incident.id,
                        location,
                        commandId,
                    ),
                );
            } catch {
                // Delivery remains truthful; an optional location
                // enrichment failure does not undo the alert.
            }
        },
        [apiClient],
    );

    const dvirTargetRef = useRef<{
        assetId: number | null;
        assetCode: string | null;
        shiftStartedAt: string | null;
    }>({
        assetId: null,
        assetCode: null,
        shiftStartedAt: null,
    });

    const refreshDvirStatus = useCallback(async () => {
        if (status !== 'authenticated' || isOnline !== true) {
            return;
        }

        const target = dvirTargetRef.current;

        if (!target.assetId && !target.assetCode) {
            return;
        }

        try {
            const response = await apiClient.fetchDvirInspections(
                2,
                target.assetId ?? undefined,
            );

            if (Array.isArray(response?.inspections)) {
                setDvirStatus(
                    deriveDvirStatusFromInspections(response.inspections, {
                        assetCode: target.assetCode,
                        assetId: target.assetId,
                        shiftStartedAt: target.shiftStartedAt,
                    }),
                );
            }
        } catch {
            // Keep last known DVIR readiness when offline or inspections endpoint is unavailable.
        }
    }, [apiClient, isOnline, status]);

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
        ],
    );

    const handleActivateSos = useCallback(
        async (payload: ActivateSosIncidentPayload) => {
            if (sosConfiguration?.enabled === false) {
                return;
            }

            setSosResolvedPendingAck(false);
            setIsSosActivating(true);

            try {
                const command = await commandOutbox.enqueueActivateSos(payload);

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
            apiClient,
            commandOutbox,
            getSosLocation,
            handleLogout,
            handleRequestFailure,
            isOnline,
            sosConfiguration?.enabled,
        ],
    );

    const handleCancelSos = useSosCancel({
        apiClient,
        commandOutbox,
        activeIncident: activeSosIncident,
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
        [activeSosIncident, apiClient, handleLogout, selectedAssetId],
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
    }, [commandOutbox, status, user]);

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
    }, [fetchJobs, isOnline, refreshHosClocks, refreshWeather, status]);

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
    }, [activeAppView, dvirReturnView, selectedJobId]);

    const handleSelectJob = useCallback(
        (jobId: number) => {
            setSelectedJobId(jobId);
            const foundJob = jobs.find((j) => j.id === jobId);

            if (
                foundJob?.asset_assignments &&
                foundJob.asset_assignments.length === 1
            ) {
                setSelectedAssetId(
                    foundJob.asset_assignments[0].operational_asset_id,
                );
            } else {
                setSelectedAssetId(null);
            }
        },
        [jobs],
    );

    const handleToggleShift = useCallback(() => {
        // Shift status is server-confirmed HOS state. The outbox banner carries
        // pending or failed intent until the accepted clocks are refreshed.
    }, []);

    const captureDutyLocation = useCallback(async () => {
        const snapshot = await nativeLocationAdapter.getDutyLocationSnapshot();
        let locationName: string | null = null;

        if (snapshot.latitude !== null && snapshot.longitude !== null) {
            try {
                const place = await Promise.race([
                    resolvePlace(snapshot.latitude, snapshot.longitude),
                    new Promise<null>((resolve) =>
                        setTimeout(() => resolve(null), 1500),
                    ),
                ]);
                locationName = place ? placeLabel(place) : null;
            } catch {
                locationName = null;
            }
        }

        return {
            ...snapshot,
            locationName,
        };
    }, []);

    // The unit actually linked, which may not be the job home shows first.
    const linkedAssetCode = unitLink?.assetCode ?? null;
    const { linkedJob, linkedAsset } = useMemo(() => {
        if (!linkedAssetCode) {
            return { linkedJob: null, linkedAsset: null };
        }

        const job =
            jobs.find((candidate) =>
                candidate.asset_assignments?.some(
                    (a) => a.asset_code === linkedAssetCode,
                ),
            ) ?? null;

        return {
            linkedJob: job,
            linkedAsset:
                job?.asset_assignments?.find(
                    (a) => a.asset_code === linkedAssetCode,
                ) ?? null,
        };
    }, [jobs, linkedAssetCode]);

    const dutyStatusQueueRef = useRef<Promise<boolean>>(Promise.resolve(true));
    const stopTrackingRef = useRef<() => void>(() => {
        setLocationSharingActive(false);
    });
    const shiftInfoRef = useRef(shiftInfo);

    useEffect(() => {
        shiftInfoRef.current = shiftInfo;
    }, [shiftInfo]);

    const handleChangeDutyStatus = useCallback(
        (
            dutyStatus: DutyStatus,
            standbyReason?: StandbyReason,
            remarks?: string,
        ) => {
            if (dutyStatus === 'off_duty') {
                stopTrackingRef.current();
            }

            const run = async (): Promise<boolean> => {
                try {
                    const { dispatchJobId, operationalAssetId } = dutyTarget({
                        linkedJob,
                        linkedAsset,
                        liveJobs,
                        selectedJobId,
                        selectedAssetId,
                    });
                    const location = await captureDutyLocation();
                    const plan = planDutyCommand({
                        dutyStatus,
                        shift: {
                            status: shiftInfoRef.current.status,
                            dutyStatus: shiftInfoRef.current.dutyStatus,
                        },
                        pending: queuedHosCommands(commandOutbox.getCommands()),
                        phoneNowMs: Date.now(),
                        clockOffsetMs: serverClockOffsetRef.current,
                    });

                    if (plan.kind === null) {
                        return true;
                    }

                    const occurredAt = plan.occurredAt;
                    const locationPayload = {
                        latitude: location.latitude,
                        longitude: location.longitude,
                        accuracy_metres: location.accuracyMetres,
                        location_observed_at: location.observedAt,
                        location_source: location.source,
                        location_name: location.locationName,
                    };

                    if (plan.kind === 'certify') {
                        await commandOutbox.enqueueCertifyHosShift({
                            operational_asset_id: operationalAssetId,
                            dispatch_job_id: dispatchJobId,
                            certification_statement:
                                HOS_CERTIFICATION_STATEMENT,
                            occurred_at: occurredAt,
                            ...locationPayload,
                            remarks,
                        });
                    } else if (plan.kind === 'start') {
                        await commandOutbox.enqueueStartHosShift({
                            operational_asset_id: operationalAssetId,
                            dispatch_job_id: dispatchJobId,
                            duty_status: dutyStatus,
                            standby_reason:
                                dutyStatus === 'standby'
                                    ? standbyReason
                                    : undefined,
                            occurred_at: occurredAt,
                            ...locationPayload,
                            remarks,
                        });
                    } else {
                        await commandOutbox.enqueueChangeHosDutyStatus({
                            operational_asset_id: operationalAssetId,
                            dispatch_job_id: dispatchJobId,
                            duty_status: dutyStatus,
                            standby_reason: standbyReason,
                            occurred_at: occurredAt,
                            ...locationPayload,
                            remarks,
                        });
                    }

                    await syncQueue();

                    return true;
                } catch (error: unknown) {
                    await handleRequestFailure(
                        error,
                        'Duty update could not be saved on this device.',
                    );

                    return false;
                }
            };

            const next = dutyStatusQueueRef.current.then(run, run);
            dutyStatusQueueRef.current = next;

            return next;
        },
        [
            commandOutbox,
            captureDutyLocation,
            handleRequestFailure,
            linkedAsset,
            linkedJob,
            liveJobs,
            selectedAssetId,
            selectedJobId,
            syncQueue,
        ],
    );

    const activeJob = liveJobs.find((job) => job.id === selectedJobId) || null;
    const currentJob = currentJobFor(jobs, selectedJobId);
    // Tracking reports the linked unit's job, not whichever job home shows.
    const activeTrackingJob = linkedJob ?? currentJob;
    const activeTrackingAssetId =
        linkedAsset?.operational_asset_id ??
        activeTrackingJob?.asset_assignments?.find(
            (assignment) => assignment.operational_asset_id === selectedAssetId,
        )?.operational_asset_id ??
        (activeTrackingJob?.asset_assignments?.length === 1
            ? activeTrackingJob.asset_assignments[0].operational_asset_id
            : null);

    const resumeTracking = useCallback(() => {
        setLocationTrackingError(null);
        setLocationSharingActive(true);
    }, []);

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
        [syncQueue],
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
    }, [activeTrackingJob, locationService, syncQueue, user]);

    useEffect(() => {
        stopTrackingRef.current = stopTracking;
    }, [stopTracking]);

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
        [commandOutbox, handleRequestFailure, syncQueue],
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
        [commandOutbox, handleRequestFailure, syncQueue],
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
        [commandOutbox, handleRequestFailure, syncQueue],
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
        [activeJob, commandOutbox, handleRequestFailure, jobs, syncQueue],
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

    const handleRentalCheckout = useCallback(
        async (data: RentalCheckoutData) => {
            const linkedJob =
                (data.jobId ? jobs.find((j) => j.id === data.jobId) : null) ??
                (activeJob?.source?.type === 'rental_reservation'
                    ? activeJob
                    : null);

            const reservationId =
                data.reservationId ??
                (linkedJob?.source?.type === 'rental_reservation'
                    ? linkedJob.source.id
                    : null);

            if (!reservationId) {
                const error = new Error(
                    'Explicit rental reservation must be selected before submitting handover evidence.',
                );
                await handleRequestFailure(
                    error,
                    'Please select an active rental reservation job.',
                );

                throw error;
            }

            const assignments = linkedJob?.asset_assignments ?? [];
            const requestedAssetId = data.assetId ?? selectedAssetId;
            const assetId =
                assignments.length === 0
                    ? (requestedAssetId ?? null)
                    : requestedAssetId !== null &&
                        requestedAssetId !== undefined &&
                        assignments.some(
                            (assignment) =>
                                assignment.operational_asset_id ===
                                requestedAssetId,
                        )
                      ? requestedAssetId
                      : assignments.length === 1
                        ? assignments[0].operational_asset_id
                        : null;

            if (assignments.length > 1 && assetId === null) {
                const error = new Error(
                    'Multiple assets are assigned to this job. Select the asset covered by the rental handover before submitting.',
                );
                await handleRequestFailure(
                    error,
                    'Please select the assigned asset covered by this handover.',
                );

                throw error;
            }

            const photosPayload = (data.photos || [])
                .map((p) => ({
                    base64:
                        p.base64 ||
                        (p.uri?.startsWith('data:') ? p.uri : undefined),
                    file_path:
                        typeof p.uri === 'string' &&
                        (p.uri.startsWith('file://') ||
                            p.uri.includes('/attachments/actor_'))
                            ? p.uri
                            : undefined,
                    label: p.fileName || 'inspection',
                }))
                .filter(
                    (p) => typeof p.base64 === 'string' && p.base64.length > 0,
                );

            let queued = false;

            try {
                await commandOutbox.enqueueSubmitRentalHandover({
                    reservation_id: Number(reservationId),
                    dispatch_job_id: linkedJob?.id ?? data.jobId ?? null,
                    operational_asset_id:
                        assetId !== null ? Number(assetId) : null,
                    handover_type: 'checkout',
                    hour_meter: data.hourMeter,
                    fuel_percent: data.fuelLevelPercent,
                    condition_assessment: data.conditionAssessment,
                    condition_notes: data.conditionNotes,
                    damage_noted: data.damageNoted ?? false,
                    damage_notes: data.damageNotes,
                    photos: photosPayload,
                    signature_base64: data.signatureBase64,
                    signee_name: data.signeeName,
                    signee_role: data.signeeRole,
                });
                queued = true;

                await syncQueue();
            } catch (error: unknown) {
                await handleRequestFailure(
                    error,
                    'Rental checkout evidence queued locally.',
                );

                if (!queued) {
                    throw error;
                }
            }

            if (queued) {
                setActiveAppView('main');
            }
        },
        [
            activeJob,
            commandOutbox,
            handleRequestFailure,
            jobs,
            selectedAssetId,
            syncQueue,
        ],
    );

    const handleRentalReturn = useCallback(
        async (data: RentalReturnData) => {
            const linkedJob =
                (data.jobId ? jobs.find((j) => j.id === data.jobId) : null) ??
                (activeJob?.source?.type === 'rental_reservation'
                    ? activeJob
                    : null);

            const reservationId =
                data.reservationId ??
                (linkedJob?.source?.type === 'rental_reservation'
                    ? linkedJob.source.id
                    : null);

            if (!reservationId) {
                const error = new Error(
                    'Explicit rental reservation must be selected before submitting handover evidence.',
                );
                await handleRequestFailure(
                    error,
                    'Please select an active rental reservation job.',
                );

                throw error;
            }

            const assignments = linkedJob?.asset_assignments ?? [];
            const requestedAssetId = data.assetId ?? selectedAssetId;
            const assetId =
                assignments.length === 0
                    ? (requestedAssetId ?? null)
                    : requestedAssetId !== null &&
                        requestedAssetId !== undefined &&
                        assignments.some(
                            (assignment) =>
                                assignment.operational_asset_id ===
                                requestedAssetId,
                        )
                      ? requestedAssetId
                      : assignments.length === 1
                        ? assignments[0].operational_asset_id
                        : null;

            if (assignments.length > 1 && assetId === null) {
                const error = new Error(
                    'Multiple assets are assigned to this job. Select the asset covered by the rental return before submitting.',
                );
                await handleRequestFailure(
                    error,
                    'Please select the assigned asset covered by this return.',
                );

                throw error;
            }

            const photosPayload = (data.photos || [])
                .map((p) => ({
                    base64:
                        p.base64 ||
                        (p.uri?.startsWith('data:') ? p.uri : undefined),
                    file_path:
                        typeof p.uri === 'string' &&
                        (p.uri.startsWith('file://') ||
                            p.uri.includes('/attachments/actor_'))
                            ? p.uri
                            : undefined,
                    label: p.fileName || 'inspection',
                }))
                .filter(
                    (p) => typeof p.base64 === 'string' && p.base64.length > 0,
                );

            let queued = false;

            try {
                await commandOutbox.enqueueSubmitRentalHandover({
                    reservation_id: Number(reservationId),
                    dispatch_job_id: linkedJob?.id ?? data.jobId ?? null,
                    operational_asset_id:
                        assetId !== null ? Number(assetId) : null,
                    handover_type: 'return',
                    hour_meter: data.hourMeter,
                    fuel_percent: data.fuelLevelPercent,
                    condition_assessment: data.conditionAssessment,
                    condition_notes: data.conditionNotes,
                    damage_noted: data.damageNoted,
                    damage_notes: data.damageNotes,
                    photos: photosPayload,
                    signature_base64: data.signatureBase64,
                    signee_name: data.signeeName,
                    signee_role: data.signeeRole,
                });
                queued = true;

                await syncQueue();
            } catch (error: unknown) {
                await handleRequestFailure(
                    error,
                    'Rental return evidence queued locally.',
                );

                if (!queued) {
                    throw error;
                }
            }

            if (queued) {
                setActiveAppView('main');
            }
        },
        [
            activeJob,
            commandOutbox,
            handleRequestFailure,
            jobs,
            selectedAssetId,
            syncQueue,
        ],
    );

    // The unit comes from the same current job home shows: the opened live
    // job, otherwise the first live one (preferring the linked asset on multi-asset jobs).
    const currentAsset =
        currentJob?.asset_assignments?.find(
            (a) => a.operational_asset_id === selectedAssetId,
        ) ||
        (linkedAsset &&
        (!currentJob ||
            currentJob.asset_assignments?.some(
                (a) =>
                    a.operational_asset_id === linkedAsset.operational_asset_id,
            ))
            ? linkedAsset
            : null) ||
        currentJob?.asset_assignments?.[0] ||
        liveJobs[0]?.asset_assignments?.[0] ||
        null;
    // The real unit code, or empty when no unit is assigned.
    const resolvedAssetCode = currentAsset?.asset_code || '';
    const resolvedAssetName =
        currentAsset?.asset_name ||
        (activeJob?.asset_assignments && activeJob.asset_assignments.length > 1
            ? ''
            : liveJobs.length > 0
              ? 'Heavy Equipment Unit'
              : 'No Equipment Assigned');
    const resolvedOperatorName = user?.name || 'Field Operator';
    const resolvedJobReference = currentJob?.reference || 'NO-DISPATCH';

    const walletAssetCode = resolvedAssetCode;
    const dvirTargetAssetId =
        linkedAsset?.operational_asset_id ??
        unitLink?.assetId ??
        currentAsset?.operational_asset_id ??
        null;
    const dvirTargetAssetCode = linkedAssetCode || resolvedAssetCode || null;

    useEffect(() => {
        dvirTargetRef.current = {
            assetId: dvirTargetAssetId,
            assetCode: dvirTargetAssetCode,
            shiftStartedAt: shiftStartedAtIso,
        };
    }, [dvirTargetAssetCode, dvirTargetAssetId, shiftStartedAtIso]);

    useEffect(() => {
        if (
            status !== 'authenticated' ||
            isOnline !== true ||
            (!dvirTargetAssetId && !dvirTargetAssetCode)
        ) {
            return;
        }

        queueMicrotask(() => void refreshDvirStatus());
    }, [
        dvirTargetAssetCode,
        dvirTargetAssetId,
        isOnline,
        refreshDvirStatus,
        shiftStartedAtIso,
        status,
    ]);

    const serverPostTripDone = useServerPostTrip({
        canFetch:
            activeAppView === 'hos' &&
            status === 'authenticated' &&
            isOnline === true,
        apiClient,
        assetId: linkedAsset?.operational_asset_id ?? unitLink?.assetId,
        assetCode: unitLink?.assetCode,
        shiftStartedAt: shiftStartedAtIso,
        linkedAt: unitLink?.linkedAt,
        outboxCommands,
    });
    const postTripDone =
        unitLink !== null &&
        (postTripDoneFor === unitLink.assetCode || serverPostTripDone);

    // The server needs the unit's id and job, found from the assigned jobs.
    const handleLinkUnit = (assetCode: string) => {
        const job =
            (currentJob?.asset_assignments?.some(
                (a) => a.asset_code === assetCode,
            )
                ? currentJob
                : undefined) ??
            jobs.find((candidate) =>
                candidate.asset_assignments?.some(
                    (a) => a.asset_code === assetCode,
                ),
            );
        const assignment = job?.asset_assignments?.find(
            (a) => a.asset_code === assetCode,
        );

        if (unitLink?.assetCode !== assetCode) {
            setDvirStatus('pending');
        }

        // A new link starts with tracking on.
        clearTrackingPause();
        linkUnit({
            assetCode,
            assetId: assignment?.operational_asset_id ?? null,
            assetName: assignment?.asset_name ?? null,
            jobId: job?.id ?? null,
        });
    };

    // One release for home and Hours of Service: unlink, pause telemetry, and flush immediately.
    const releaseUnit = () => {
        setPostTripDoneFor(null);
        setDvirStatus('pending');
        clearTrackingPause();
        setLocationSharingActive(false);
        setLocationTrackingError(null);
        locationService.stopAutoTracking();
        void stopBackgroundLocationUpdates().catch(() => undefined);

        const pausePromise =
            user && activeTrackingJob
                ? locationService
                      .pauseSharing(user, activeTrackingJob)
                      .catch(() => undefined)
                : Promise.resolve();

        void Promise.all([
            unlinkUnit().catch(() => undefined),
            pausePromise,
        ]).then(() => syncQueue(false));
    };

    // Documents follow the linked unit, not every unit on every job.
    const documentAssets = useMemo(
        () =>
            walletAssets(
                linkedAssetCode
                    ? {
                          assetCode: linkedAssetCode,
                          assetName: linkedAsset?.asset_name ?? undefined,
                      }
                    : null,
                { assetCode: walletAssetCode, assetName: resolvedAssetName },
            ),
        [linkedAssetCode, linkedAsset, walletAssetCode, resolvedAssetName],
    );

    useEffect(() => {
        if (
            !activeTrackingJob ||
            !user ||
            !isUnitLinked ||
            !getTrackingLocation ||
            !locationSharingActive ||
            !locationService.canShareLocation(user, activeTrackingJob)
        ) {
            locationService.stopAutoTracking();
            void stopBackgroundLocationUpdates().catch(() => undefined);

            return;
        }

        let disposed = false;
        const context = {
            actorId: user.id,
            jobId: activeTrackingJob.id,
            operationalAssetId: activeTrackingAssetId,
        };
        const startForegroundTracking = () => {
            if (!disposed) {
                locationService.startAutoTracking(
                    user,
                    activeTrackingJob,
                    getTrackingLocation,
                    activeTrackingAssetId,
                    15_000,
                    handleLocationCaptureIssue,
                );
            }
        };
        const syncBackgroundTracking = (nextState: AppStateStatus) => {
            if (disposed) {
                return;
            }

            if (nextState === 'active') {
                void stopBackgroundLocationUpdates().catch(() => undefined);
                startForegroundTracking();

                return;
            }

            locationService.stopAutoTracking();
            void startBackgroundLocationUpdates(context).catch(() => undefined);
        };

        if (AppState.currentState === 'active') {
            startForegroundTracking();
        } else {
            syncBackgroundTracking(AppState.currentState);
        }

        const subscription = AppState.addEventListener(
            'change',
            syncBackgroundTracking,
        );

        return () => {
            disposed = true;
            subscription.remove();
            locationService.stopAutoTracking();
            void stopBackgroundLocationUpdates().catch(() => undefined);
        };
    }, [
        activeTrackingJob,
        activeTrackingAssetId,
        getTrackingLocation,
        handleLocationCaptureIssue,
        locationService,
        locationSharingActive,
        isUnitLinked,
        user,
    ]);

    const handleGlobalSosHold = useCallback(() => {
        setSosSheetOpen(true);
    }, []);

    // Every tool screen's header shows this sync chip and opens Saved actions.
    const toolSyncStatus = useMemo<SyncStatusValue>(() => {
        const pill = projectOutbox(
            outboxCommands,
            isOnline,
            status === 'authenticated',
            undefined,
            commandOutbox.getLastSuccessfulSyncAt(),
        ).headerPill;

        return {
            label: pill.label,
            message: pill.message,
            tone: pill.tone,
            onOpen: () => setProfileOutboxSheetOpen(true),
        };
    }, [commandOutbox, isOnline, outboxCommands, status]);

    // Ready means Home can show real work: signed out, offline (cached view),
    // or the first jobs answer is in. Until then the launch stays up.
    const isReady =
        !isInitializing &&
        (status !== 'authenticated' || isOnline === false || hasJobsAnswer);

    useEffect(() => {
        if (isReady) {
            onReady?.();
        }
    }, [isReady, onReady]);

    const latestSosCommand = outboxCommands
        .filter((command) => command.type === 'activate_sos')
        .sort((left, right) =>
            right.createdAt.localeCompare(left.createdAt),
        )[0];
    const pendingHosCommands = outboxCommands
        .filter(
            (command) =>
                (command.type === 'start_hos_shift' ||
                    command.type === 'change_hos_duty_status' ||
                    command.type === 'certify_hos_shift') &&
                (command.state === 'queued' ||
                    command.state === 'syncing' ||
                    command.state === 'failed'),
        )
        .sort(
            (left, right) =>
                left.createdAt.localeCompare(right.createdAt) ||
                left.id.localeCompare(right.id),
        );
    const pendingHosCommand = pendingHosCommands[pendingHosCommands.length - 1];
    const pendingHosState =
        pendingHosCommand?.state === 'queued' ||
        pendingHosCommand?.state === 'syncing' ||
        pendingHosCommand?.state === 'failed'
            ? pendingHosCommand.state
            : null;
    const sosDeliveryState: SosDeliveryState = activeSosIncident
        ? activeSosIncident.delivery_state
        : sosResolvedPendingAck
          ? 'resolved'
          : isSosActivating
            ? 'sending'
            : latestSosCommand?.state === 'completed'
              ? sosClearedCommandId === latestSosCommand.id
                  ? 'preparing'
                  : 'delivered'
              : latestSosCommand?.state === 'expired' ||
                  latestSosCommand?.error?.code === 'SOS_EXPIRED'
                ? 'expired'
                : latestSosCommand?.state === 'failed'
                  ? sosClearedCommandId === latestSosCommand.id
                      ? 'preparing'
                      : latestSosCommand.error?.code ===
                          'NETWORK_RETRY_SCHEDULED'
                        ? isOnline === false
                            ? 'not_delivered_offline'
                            : 'retrying'
                        : 'failed'
                  : latestSosCommand?.state === 'queued' ||
                      latestSosCommand?.state === 'syncing'
                    ? isOnline === false
                        ? 'not_delivered_offline'
                        : latestSosCommand?.error?.code ===
                            'NETWORK_RETRY_SCHEDULED'
                          ? 'retrying'
                          : 'sending'
                    : 'preparing';
    const preselectedRentalJob =
        activeJob?.source?.type === 'rental_reservation' ? activeJob : null;
    const emergencyActions =
        activeSosIncident?.available_actions ??
        (Array.isArray(sosConfiguration?.actions)
            ? sosConfiguration.actions
            : []);

    const statusBar = statusBarAppearance(theme);

    return {
        networkMonitor,
        outboxHasher,
        outboxRepository,
        unitLinkStore,
        trackingPauseStore,
        lastServerViewStores,
        onReady,
        user,
        status,
        bootstrap,
        logout,
        isInitializing,
        apiClient,
        authError,
        selectedJobId,
        setSelectedJobId,
        selectedAssetId,
        setSelectedAssetId,
        jobs,
        setJobs,
        liveJobs,
        jobsError,
        setJobsError,
        tapNotice,
        setTapNotice,
        outboxCommands,
        setOutboxCommands,
        isLoadingJobs,
        setIsLoadingJobs,
        hasJobsAnswer,
        setHasJobsAnswer,
        isOnline,
        setIsOnline,
        isOutboxReady,
        setIsOutboxReady,
        profileOutboxSheetOpen,
        setProfileOutboxSheetOpen,
        locationSharingActive,
        setLocationSharingActive,
        locationTrackingError,
        setLocationTrackingError,
        sosSheetOpen,
        setSosSheetOpen,
        activeSosIncident,
        setActiveSosIncident,
        activeSosIncidentRef,
        sosResolvedPendingAck,
        setSosResolvedPendingAck,
        sosClearedCommandId,
        setSosClearedCommandId,
        sosConfiguration,
        setSosConfiguration,
        isSosActivating,
        setIsSosActivating,
        theme,
        activeAppView,
        setActiveAppView,
        dvirInitialMode,
        setDvirInitialMode,
        fuelFocusRequestId,
        setFuelFocusRequestId,
        appUpdateSafetyState,
        appUpdates,
        clientVersionTag,
        serverClockOffsetRef,
        jobsEtags,
        jobsRef,
        shiftInfo,
        setShiftInfo,
        timelineHistory,
        setTimelineHistory,
        postTripDoneFor,
        setPostTripDoneFor,
        shiftStartedAtIso,
        setShiftStartedAtIso,
        applyShift,
        lastServerViewHandlers,
        lastServerViewAt,
        rememberJobs,
        rememberShift,
        forgetServerView,
        dvirReturnView,
        setDvirReturnView,
        dvirStatus,
        setDvirStatus,
        weather,
        setWeather,
        isLoadingWeather,
        setIsLoadingWeather,
        weatherError,
        setWeatherError,
        pushNotificationsEnabled,
        setPushNotificationsEnabled,
        sosResponderNotice,
        setSosResponderNotice,
        hasHandledColdStartRef,
        previousOnlineRef,
        lastAuthenticatedUserIdRef,
        handleLogout,
        width,
        isCompact,
        commandOutbox,
        connectivity,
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
        handleRequestFailure,
        fetchJobs,
        handleRequestPushPermissions,
        refreshWeather,
        refreshHosClocks,
        enrichSosLocation,
        dvirTargetRef,
        refreshDvirStatus,
        syncQueue,
        handleActivateSos,
        handleCancelSos,
        handleClassifySos,
        handleSelectJob,
        handleToggleShift,
        captureDutyLocation,
        linkedAssetCode,
        linkedJob,
        linkedAsset,
        dutyStatusQueueRef,
        stopTrackingRef,
        shiftInfoRef,
        handleChangeDutyStatus,
        activeJob,
        currentJob,
        activeTrackingJob,
        activeTrackingAssetId,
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
        handleRentalCheckout,
        handleRentalReturn,
        currentAsset,
        resolvedAssetCode,
        resolvedAssetName,
        resolvedOperatorName,
        resolvedJobReference,
        walletAssetCode,
        dvirTargetAssetId,
        dvirTargetAssetCode,
        serverPostTripDone,
        postTripDone,
        handleLinkUnit,
        releaseUnit,
        documentAssets,
        handleGlobalSosHold,
        toolSyncStatus,
        isReady,
        latestSosCommand,
        pendingHosCommands,
        pendingHosCommand,
        pendingHosState,
        sosDeliveryState,
        preselectedRentalJob,
        emergencyActions,
        statusBar,
    };
}

export type AppNavigatorState = ReturnType<typeof useAppNavigatorState>;
