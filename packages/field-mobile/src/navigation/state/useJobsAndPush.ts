import { useCallback, useEffect } from 'react';
import { Platform } from 'react-native';
import { isSuspendedAccountError } from '../../auth/AuthContext';
import { isFetchError } from '../../connectivity/networkMonitor';
import { ApiClientError } from '../../services/apiClient';
import {
    checkNotificationPermissions,
    configureNotificationHandler,
    extractEventFromNotification,
    extractJobIdFromNotification,
    extractTicketIdFromNotification,
    getLastNotificationResponseAsync,
    registerDevicePushToken,
    setupNotificationListeners,
} from '../../services/notificationService';
import type { NavigatorCoreState } from './useNavigatorCore';
import type { UnitLocationAndSosState } from './useUnitLocationAndSos';

export function useJobsAndPush({
    user,
    status,
    apiClient,
    setSelectedJobId,
    setJobs,
    setJobsError,
    setTapNotice,
    setIsLoadingJobs,
    setHasJobsAnswer,
    isOnline,
    setActiveAppView,
    setFuelFocusRequestId,
    clientVersionTag,
    jobsEtags,
    jobsRef,
    rememberJobs,
    setDvirStatus,
    setPushNotificationsEnabled,
    setSosResponderNotice,
    hasHandledColdStartRef,
    handleLogout,
    refreshActiveSosIncident,
}: NavigatorCoreState & UnitLocationAndSosState) {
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
        [handleLogout, isOnline, setJobsError],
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
        jobsRef,
        setDvirStatus,
        setHasJobsAnswer,
        setIsLoadingJobs,
        setJobs,
        setJobsError,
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
        hasHandledColdStartRef,
        setActiveAppView,
        setFuelFocusRequestId,
        setJobs,
        setJobsError,
        setPushNotificationsEnabled,
        setSelectedJobId,
        setSosResponderNotice,
        setTapNotice,
    ]);

    return {
        handleRequestFailure,
        fetchJobs,
    };
}

export type JobsAndPushState = ReturnType<typeof useJobsAndPush>;
