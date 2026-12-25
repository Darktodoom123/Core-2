import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWindowDimensions } from 'react-native';
import { useAuth } from '../../auth/AuthContext';
import { activeJobs } from '../../components/cards/job-card/job-lifecycle';
import { defaultNetworkMonitor } from '../../connectivity/networkMonitor';
import { useAppUpdates } from '../../hooks/useAppUpdates';
import { useLastServerView } from '../../hooks/useLastServerView';
import type { TimelineDayHistory } from '../../screens/HosScreen';
import { buildClientVersionTag } from '../../services/appUpdates';
import { rawAppVersion } from '../../services/appVersion';
import { CommandOutboxManager } from '../../services/commandOutbox';
import { JobsEtagTracker } from '../../services/jobsEtag';
import type { TapNotice } from '../../services/notification-tap-notice';
import {
    clearNotificationTokenCache,
    revokeDevicePushToken,
} from '../../services/notificationService';
import { createDefaultOutboxRepository } from '../../storage/outboxRepository';
import { useTheme } from '../../theme';
import type {
    CurrentHosShiftResponse,
    DispatchJob,
    OutboxCommand,
    SosConfiguration,
    SosIncident,
    ShiftInfo,
    WeatherTelemetry,
} from '../../types/index';
import type { AppNavigatorProps } from '../appNavigatorTypes';
import { shiftStateFromServer } from '../shiftFromServer';

export function useNavigatorCore({
    networkMonitor,
    outboxHasher,
    outboxRepository,
    lastServerViewStores,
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

    return {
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
    };
}

export type NavigatorCoreState = ReturnType<typeof useNavigatorCore>;
