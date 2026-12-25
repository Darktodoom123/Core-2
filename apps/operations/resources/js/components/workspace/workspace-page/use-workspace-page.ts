import { router, usePage, usePoll } from '@inertiajs/react';
import type { ConnectionStatus } from 'laravel-echo';
import { Download, Plus } from 'lucide-react';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { DispatchDeskView } from '@/components/workspace/dispatch-desk/types';
import { getEcho, reconnectEcho } from '@/echo';
import {
    clearOtherSectionParams,
    clearSectionFilterParams,
    navigationUrl,
} from '@/lib/workspace-navigation';
import { resolveRequestedSection } from '@/lib/workspace-section';
import type {
    RefreshMode,
    RefreshScope,
    WorkspacePageProps,
    WorkspaceNavigationItem,
    WorkspaceSection,
} from '@/types/workspace';
import {
    DEFAULT_REFRESH_ERROR,
    FALLBACK_POLL_INTERVAL_MS,
    SECTION_PROPS,
    hasSectionProps,
    urlSearchOf,
    workspaceCoordinatorReducer,
} from './workspace-coordinator';
import type { WorkspaceCoordinatorState } from './workspace-coordinator';
import {
    createInitialRefreshState,
    getInitialWsState,
    getPageWorkspaceFreshness,
    isStale,
} from './workspace-freshness';

export function useWorkspacePage(props: WorkspacePageProps) {
    const page = usePage();
    const { flash } = page.props;
    const [section, setSection] = useState<WorkspaceSection | null>(
        props.initial_section,
    );
    const [coordinator, dispatchCoordinator] = useReducer(
        workspaceCoordinatorReducer,
        props.workspace,
        (workspace): WorkspaceCoordinatorState => ({
            wsState: getInitialWsState(),
            refreshState: createInitialRefreshState(workspace),
            notificationsLoading: false,
        }),
    );
    const { wsState, refreshState, notificationsLoading } = coordinator;
    const wsStateRef = useRef<ConnectionStatus>(wsState);
    useEffect(() => {
        wsStateRef.current = wsState;
    }, [wsState]);
    const activeRefreshesRef = useRef(
        new Map<RefreshScope, { mode: RefreshMode; completed: boolean }>(),
    );
    const navigationPendingRef = useRef(false);
    const navigationSequenceRef = useRef(0);
    const handledServerRefreshRef = useRef<string | null>(null);
    const observedServerRefreshRef = useRef(props.workspace.refreshed_at);
    const notificationsAbortRef = useRef<AbortController | null>(null);
    const notificationsSequenceRef = useRef(0);
    const [dismissedRefreshedAt, setDismissedRefreshedAt] = useState<
        string | null
    >(null);
    const [currentTime, setCurrentTime] = useState(() => Date.now());
    const [todayNeedCount, setTodayNeedCount] = useState(0);
    const [fleetDetailOwnsPrimaryCta, setFleetDetailOwnsPrimaryCta] =
        useState(false);
    const [pendingVisit, setPendingVisit] = useState<{
        section: WorkspaceSection;
        url: string;
        previousSection: WorkspaceSection | null;
        serviceRequestId: number | null;
        error: string | null;
    } | null>(null);
    const canViewSos =
        props.capabilities.view_sos ||
        props.capabilities.respond_sos ||
        props.activeSosIncidents.length > 0;
    const canViewTracking =
        props.capabilities.view_tracking ||
        props.initial_section === 'tracking';
    const canViewApprovals =
        props.capabilities.decide_approval ||
        props.initial_section === 'approvals' ||
        (props.approvals?.length ?? 0) > 0;
    const canViewNotifications =
        props.navigation.length > 0 ||
        props.initial_section === 'notifications';
    const availableSection = resolveRequestedSection(
        section,
        props.navigation,
        {
            canViewSos,
            canViewTracking,
            canViewApprovals,
            canViewNotifications,
        },
    ) as WorkspaceSection | null;
    const availableSections: WorkspaceSection[] = [
        ...props.navigation.map((item) => item.id),
        ...(canViewApprovals &&
        !props.navigation.some((item) => item.id === 'approvals')
            ? (['approvals'] as const)
            : []),
        ...(canViewTracking &&
        !props.navigation.some((item) => item.id === 'tracking')
            ? (['tracking'] as const)
            : []),
        ...(canViewSos && !props.navigation.some((item) => item.id === 'sos')
            ? (['sos'] as const)
            : []),
    ];

    const beginRefresh = useCallback(
        (scope: RefreshScope, mode: RefreshMode) => {
            if (activeRefreshesRef.current.size > 0) {
                return false;
            }

            const attemptedAt = new Date().toISOString();
            activeRefreshesRef.current.set(scope, {
                mode,
                completed: false,
            });
            dispatchCoordinator({
                type: 'REFRESH_BEGIN',
                scope,
                mode,
                attemptedAt,
            });

            return true;
        },
        [],
    );

    const markRefreshSuccess = useCallback(
        (scope: RefreshScope, page?: unknown) => {
            const active = activeRefreshesRef.current.get(scope);

            if (!active) {
                return;
            }

            active.completed = true;
            const freshness = getPageWorkspaceFreshness(page, props.workspace);
            const now = new Date().toISOString();
            handledServerRefreshRef.current = freshness.refreshed_at;

            dispatchCoordinator({
                type: 'REFRESH_SUCCESS',
                scope,
                mode: active.mode,
                freshness,
                now,
            });
        },
        [props.workspace],
    );

    const markRefreshFailure = useCallback(
        (scope: RefreshScope, message: string) => {
            const active = activeRefreshesRef.current.get(scope);

            if (!active) {
                return;
            }

            active.completed = true;
            dispatchCoordinator({
                type: 'REFRESH_FAILURE',
                scope,
                message,
            });
        },
        [],
    );

    const finishRefresh = useCallback(
        (scope: RefreshScope) => {
            const active = activeRefreshesRef.current.get(scope);

            if (!active) {
                return;
            }

            if (!active.completed) {
                markRefreshFailure(scope, 'The refresh was cancelled.');
            }

            activeRefreshesRef.current.delete(scope);
        },
        [markRefreshFailure],
    );

    const refresh = useCallback(
        (
            scope: RefreshScope = 'workspace',
            mode: RefreshMode = 'manual',
            includeNotifications = false,
            gptOnly = false,
        ) => {
            if (navigationPendingRef.current) {
                return;
            }

            if (gptOnly) {
                const gptProps =
                    availableSection === 'gpt-recommendations'
                        ? [
                              'gptRecommendations',
                              'gptSelectedRecommendation',
                              'gptRecommendationHistory_pagination',
                          ]
                        : availableSection === 'dispatch' ||
                            availableSection === 'overview'
                          ? ['gptRecommendations']
                          : [];

                if (gptProps.length === 0) {
                    return;
                }

                router.reload({
                    preserveUrl: true,
                    only: gptProps,
                    preserveErrors: true,
                });

                return;
            }

            if (!beginRefresh(scope, mode)) {
                return;
            }

            router.reload({
                preserveUrl: true,
                only: [
                    'workspace',
                    'badges',
                    'activeSosIncidents',
                    ...(scope === 'tracking'
                        ? ['locations']
                        : availableSection
                          ? SECTION_PROPS[availableSection]
                          : []),
                    ...(includeNotifications
                        ? [
                              'notifications',
                              'notifications_total',
                              'notifications_has_more',
                          ]
                        : []),
                ],
                preserveErrors: true,
                onSuccess: (page) => markRefreshSuccess(scope, page),
                onError: () => markRefreshFailure(scope, DEFAULT_REFRESH_ERROR),
                onHttpException: () =>
                    markRefreshFailure(scope, DEFAULT_REFRESH_ERROR),
                onNetworkError: () =>
                    markRefreshFailure(
                        scope,
                        'The network is unavailable. Current data is still shown.',
                    ),
                onCancel: () =>
                    markRefreshFailure(scope, 'The refresh was cancelled.'),
                onFinish: () => finishRefresh(scope),
            });
        },
        [
            availableSection,
            beginRefresh,
            finishRefresh,
            markRefreshFailure,
            markRefreshSuccess,
        ],
    );
    const refreshWorkspace = useCallback(() => refresh('workspace'), [refresh]);
    const refreshNotifications = useCallback(() => {
        notificationsAbortRef.current?.abort();
        const controller = new AbortController();
        notificationsAbortRef.current = controller;
        const sequence = ++notificationsSequenceRef.current;
        dispatchCoordinator({ type: 'NOTIFICATIONS_START' });

        return fetch('/operations/notifications?per_page=100', {
            credentials: 'same-origin',
            headers: {
                Accept: 'application/json',
                'X-Requested-With': 'XMLHttpRequest',
            },
            signal: controller.signal,
        })
            .then((response) => {
                if (!response.ok) {
                    return null;
                }

                return response.json() as Promise<{
                    data: WorkspacePageProps['notifications'];
                    unread_count: number;
                    has_more: boolean;
                    total: number;
                }>;
            })
            .then((payload) => {
                if (
                    !payload ||
                    controller.signal.aborted ||
                    sequence !== notificationsSequenceRef.current
                ) {
                    return;
                }

                router.replaceProp('notifications', payload.data ?? []);
                router.replaceProp('notifications_total', payload.total);
                router.replaceProp('notifications_has_more', payload.has_more);
                router.replaceProp(
                    'badges.unread_notifications',
                    payload.unread_count,
                );
            })
            .catch(() => undefined)
            .finally(() => {
                if (sequence === notificationsSequenceRef.current) {
                    dispatchCoordinator({ type: 'NOTIFICATIONS_END' });
                }
            });
    }, []);

    useEffect(
        () => () => {
            notificationsAbortRef.current?.abort();
        },
        [],
    );
    const refreshRef = useRef(refresh);

    useEffect(() => {
        refreshRef.current = refresh;
    }, [refresh]);

    const fallbackPoll = usePoll(
        FALLBACK_POLL_INTERVAL_MS,
        () => ({
            preserveUrl: true,
            only: [
                'workspace',
                'badges',
                'activeSosIncidents',
                ...(availableSection ? SECTION_PROPS[availableSection] : []),
                'notifications',
            ],
            onStart: () => beginRefresh('workspace', 'polling'),
            onSuccess: (page) => markRefreshSuccess('workspace', page),
            onError: () =>
                markRefreshFailure('workspace', DEFAULT_REFRESH_ERROR),
            onHttpException: () =>
                markRefreshFailure('workspace', DEFAULT_REFRESH_ERROR),
            onNetworkError: () =>
                markRefreshFailure(
                    'workspace',
                    'The network is unavailable. Current data is still shown.',
                ),
            onFinish: () => finishRefresh('workspace'),
        }),
        {
            autoStart: false,
            background: 'throttle',
            mode: 'rest',
        },
    );
    const fallbackPollControlsRef = useRef(fallbackPoll);

    useEffect(() => {
        fallbackPollControlsRef.current = fallbackPoll;
    }, [fallbackPoll]);
    const refreshing = refreshState.workspace.status === 'refreshing';
    const usingPollingFallback = wsState !== 'connected';
    const timeStale = isStale(
        refreshState.workspace.refreshed_at,
        refreshState.workspace.stale_after_seconds,
        currentTime,
    );
    const staleDismissed =
        dismissedRefreshedAt === refreshState.workspace.refreshed_at;
    const showStaleNotice = timeStale && !staleDismissed;

    useEffect(() => {
        const timer = window.setInterval(
            () => setCurrentTime(Date.now()),
            15_000,
        );

        return () => window.clearInterval(timer);
    }, []);

    useEffect(() => {
        const poll = fallbackPollControlsRef.current;

        if (usingPollingFallback) {
            poll.start();
        } else {
            poll.stop();
        }

        return () => poll.stop();
    }, [usingPollingFallback]);

    useEffect(() => {
        const echo = getEcho();

        if (!echo) {
            return;
        }

        let previousState = echo.connectionStatus();
        const initialStateSync = window.setTimeout(
            () =>
                dispatchCoordinator({
                    type: 'WS_STATE_CHANGED',
                    status: echo.connectionStatus(),
                }),
            0,
        );
        const handleStateChange = (current: ConnectionStatus) => {
            dispatchCoordinator({
                type: 'WS_STATE_CHANGED',
                status: current,
            });

            if (previousState !== 'connected' && current === 'connected') {
                refreshRef.current('workspace', 'realtime');
            }

            previousState = current;
        };
        const unsubscribeConnection =
            echo.connector.onConnectionChange(handleStateChange);

        echo.private('operations.workspace')
            .subscribed(() =>
                dispatchCoordinator({
                    type: 'WS_STATE_CHANGED',
                    status: echo.connectionStatus(),
                }),
            )
            .error(() => dispatchCoordinator({ type: 'CHANNEL_ERROR' }))
            .listen(
                '.WorkspaceUpdated',
                (event: { resource_type?: string }) => {
                    refreshRef.current(
                        'workspace',
                        'realtime',
                        event.resource_type === 'notification',
                        event.resource_type === 'gpt',
                    );
                },
            );

        echo.private('operations.sos')
            .subscribed(() =>
                dispatchCoordinator({
                    type: 'WS_STATE_CHANGED',
                    status: echo.connectionStatus(),
                }),
            )
            .error(() => dispatchCoordinator({ type: 'CHANNEL_ERROR' }))
            .listen('.SosIncidentChanged', () => {
                refreshRef.current('workspace', 'realtime');
            });

        return () => {
            window.clearTimeout(initialStateSync);
            unsubscribeConnection();
            echo.leave('operations.workspace');
            echo.leave('operations.sos');
        };
    }, []);

    useEffect(() => {
        const handleFocus = () => {
            if (
                isStale(
                    refreshState.workspace.refreshed_at,
                    refreshState.workspace.stale_after_seconds,
                    Date.now(),
                )
            ) {
                refreshRef.current('workspace', 'manual');
            }
        };
        window.addEventListener('focus', handleFocus);

        return () => window.removeEventListener('focus', handleFocus);
    }, [refreshState.workspace]);

    useEffect(() => {
        if (observedServerRefreshRef.current === props.workspace.refreshed_at) {
            return;
        }

        observedServerRefreshRef.current = props.workspace.refreshed_at;

        if (handledServerRefreshRef.current === props.workspace.refreshed_at) {
            handledServerRefreshRef.current = null;

            return;
        }

        dispatchCoordinator({
            type: 'SERVER_REFRESH_SYNC',
            workspace: props.workspace,
        });
    }, [props.workspace]);

    const [selectedServiceRequestId, setSelectedServiceRequestId] = useState<
        number | null
    >(null);
    const [pendingDispatchView, setPendingDispatchView] =
        useState<DispatchDeskView | null>(null);
    const [dispatchDetailOpen, setDispatchDetailOpen] = useState(() =>
        new URLSearchParams(urlSearchOf(page.url)).has('dispatch_job'),
    );
    const consumePendingDispatchView = useCallback(
        () => setPendingDispatchView(null),
        [],
    );

    const changeSection = (
        nextSection: WorkspaceSection,
        options?: {
            serviceRequestId?: number;
            tab?: string;
            /** View params for the section, e.g. `asset_scope` or `asset_view`. */
            params?: Record<string, string>;
        },
    ) => {
        const url = new URL(
            page.url || window.location.href,
            window.location.origin,
        );
        clearOtherSectionParams(props.navigation, nextSection, url);

        if (options?.params && Object.keys(options.params).length > 0) {
            clearSectionFilterParams(nextSection, url);
        }

        url.searchParams.set('view', nextSection);

        // A tab only applies to the section it was opened with.
        if (options?.tab) {
            url.searchParams.set('tab', options.tab);
        } else {
            url.searchParams.delete('tab');
        }

        Object.entries(options?.params ?? {}).forEach(([name, value]) =>
            url.searchParams.set(name, value),
        );

        visitSection(nextSection, url, options?.serviceRequestId ?? null);
    };

    /** Opens a sidebar item: its section plus the params that pick its view. */
    const openNavigationItem = (item: WorkspaceNavigationItem) => {
        const baseHref = new URL(
            page.url || window.location.href,
            window.location.origin,
        ).toString();
        visitSection(item.id, navigationUrl(props.navigation, item, baseHref));
    };

    const visitSection = (
        nextSection: WorkspaceSection,
        url: URL,
        serviceRequestId: number | null = null,
    ) => {
        const previousSection =
            pendingVisit?.previousSection ?? availableSection;
        const targetUrl = url.toString();

        setPendingVisit({
            section: nextSection,
            url: targetUrl,
            previousSection,
            serviceRequestId,
            error: null,
        });
        setSection(nextSection);
        setSelectedServiceRequestId(serviceRequestId);
        setPendingDispatchView(null);
        setDispatchDetailOpen(url.searchParams.has('dispatch_job'));

        const navigationId = ++navigationSequenceRef.current;
        navigationPendingRef.current = true;
        fallbackPollControlsRef.current.stop();
        router.cancelAll?.({ async: true, prefetch: false, sync: false });
        router.visit(targetUrl, {
            only: [
                'workspace',
                'badges',
                'activeSosIncidents',
                ...SECTION_PROPS[nextSection],
            ],
            preserveState: true,
            preserveScroll: true,
            preserveErrors: true,
            onSuccess: () => {
                if (navigationId !== navigationSequenceRef.current) {
                    return;
                }

                setPendingVisit(null);
            },
            onError: () => {
                if (navigationId !== navigationSequenceRef.current) {
                    return;
                }

                setPendingVisit((current) =>
                    current
                        ? {
                              ...current,
                              error: 'This section could not be loaded. Try again or return to the previous section.',
                          }
                        : null,
                );
            },
            onHttpException: () => {
                if (navigationId !== navigationSequenceRef.current) {
                    return;
                }

                setPendingVisit((current) =>
                    current
                        ? {
                              ...current,
                              error: 'The server could not load this section right now. Try again or return to the previous section.',
                          }
                        : null,
                );
            },
            onNetworkError: () => {
                if (navigationId !== navigationSequenceRef.current) {
                    return;
                }

                setPendingVisit((current) =>
                    current
                        ? {
                              ...current,
                              error: 'Network connection lost while loading this section. Check your connection and try again.',
                          }
                        : null,
                );
            },
            onCancel: () => {
                if (navigationId !== navigationSequenceRef.current) {
                    return;
                }

                setPendingVisit((current) =>
                    current
                        ? {
                              ...current,
                              error: 'Navigation was interrupted before this section finished loading.',
                          }
                        : null,
                );
            },
            onFinish: () => {
                if (navigationId !== navigationSequenceRef.current) {
                    return;
                }

                navigationPendingRef.current = false;

                if (wsStateRef.current !== 'connected') {
                    fallbackPollControlsRef.current.start();
                }
            },
        });
    };

    const retrySectionVisit = () => {
        if (!pendingVisit) {
            return;
        }

        visitSection(
            pendingVisit.section,
            new URL(pendingVisit.url, window.location.origin),
            pendingVisit.serviceRequestId,
        );
    };

    const goBackFromSectionError = () => {
        const fallbackSection =
            (pendingVisit?.previousSection &&
            pendingVisit.previousSection !== pendingVisit.section
                ? pendingVisit.previousSection
                : null) ??
            props.navigation[0]?.id ??
            null;

        if (fallbackSection === null) {
            setPendingVisit(null);
            setSection(null);

            return;
        }

        if (!hasSectionProps(props, fallbackSection)) {
            changeSection(fallbackSection);

            return;
        }

        setPendingVisit(null);
        setSection(fallbackSection);

        const currentSearch =
            typeof window !== 'undefined' && window.location.search
                ? window.location.search
                : urlSearchOf(page.url);
        const currentParams = new URLSearchParams(currentSearch);
        const resolvedCurrent = resolveRequestedSection(
            currentParams.get('view') || currentParams.get('section'),
            props.navigation,
            {
                canViewSos,
                canViewTracking,
                canViewApprovals,
                canViewNotifications,
            },
        );

        if (resolvedCurrent !== fallbackSection) {
            router.replace({
                url: `/?view=${fallbackSection}`,
                preserveState: true,
                preserveScroll: true,
            });
        }
    };

    useEffect(() => {
        const handlePopState = () => {
            const url = new URL(window.location.href);
            const nextSection = resolveRequestedSection(
                url.searchParams.get('view') || url.searchParams.get('section'),
                props.navigation,
                {
                    canViewSos,
                    canViewTracking,
                    canViewApprovals,
                    canViewNotifications,
                },
            ) as WorkspaceSection | null;

            setSection(nextSection);

            if (nextSection) {
                const navigationId = ++navigationSequenceRef.current;
                navigationPendingRef.current = true;
                fallbackPollControlsRef.current.stop();
                router.cancelAll?.({
                    async: true,
                    prefetch: false,
                    sync: false,
                });
                setPendingVisit({
                    section: nextSection,
                    url: url.toString(),
                    previousSection: availableSection,
                    serviceRequestId: null,
                    error: null,
                });

                router.reload({
                    preserveUrl: true,
                    only: [
                        'workspace',
                        'badges',
                        'activeSosIncidents',
                        ...SECTION_PROPS[nextSection],
                    ],
                    preserveErrors: true,
                    onSuccess: () => {
                        if (navigationId !== navigationSequenceRef.current) {
                            return;
                        }

                        setPendingVisit(null);
                    },
                    onError: () => {
                        if (navigationId !== navigationSequenceRef.current) {
                            return;
                        }

                        setPendingVisit((current) =>
                            current
                                ? {
                                      ...current,
                                      error: 'This section could not be loaded. Try again or return to the previous section.',
                                  }
                                : null,
                        );
                    },
                    onHttpException: () => {
                        if (navigationId !== navigationSequenceRef.current) {
                            return;
                        }

                        setPendingVisit((current) =>
                            current
                                ? {
                                      ...current,
                                      error: 'The server could not load this section right now. Try again or return to the previous section.',
                                  }
                                : null,
                        );
                    },
                    onNetworkError: () => {
                        if (navigationId !== navigationSequenceRef.current) {
                            return;
                        }

                        setPendingVisit((current) =>
                            current
                                ? {
                                      ...current,
                                      error: 'Network connection lost while loading this section. Check your connection and try again.',
                                  }
                                : null,
                        );
                    },
                    onCancel: () => {
                        if (navigationId !== navigationSequenceRef.current) {
                            return;
                        }

                        setPendingVisit((current) =>
                            current
                                ? {
                                      ...current,
                                      error: 'Navigation was interrupted before this section finished loading.',
                                  }
                                : null,
                        );
                    },
                    onFinish: () => {
                        if (navigationId !== navigationSequenceRef.current) {
                            return;
                        }

                        navigationPendingRef.current = false;

                        if (wsStateRef.current !== 'connected') {
                            fallbackPollControlsRef.current.start();
                        }
                    },
                });
            } else {
                setPendingVisit(null);
            }
        };

        window.addEventListener('popstate', handlePopState);

        return () => window.removeEventListener('popstate', handlePopState);
    }, [
        availableSection,
        canViewApprovals,
        canViewNotifications,
        canViewSos,
        canViewTracking,
        props.navigation,
    ]);

    const reconnectAndRefresh = () => {
        reconnectEcho(wsStateRef.current === 'failed');
        refreshWorkspace();
    };

    const unreadNotificationCount =
        props.badges?.unread_notifications ??
        (props.notifications ?? []).filter(
            (n) => n.status !== 'read' && !n.read_at,
        ).length;
    const pendingApprovalCount =
        props.badges?.pending_approvals ??
        (props.approvals ?? []).filter(
            (approval) => approval.status.value === 'pending',
        ).length;
    const pendingFuelCount =
        props.badges?.pending_fuel ??
        (props.fuelRequests ?? []).filter(
            (r) =>
                r.status.value === 'forwarded' ||
                r.status.value === 'submitted',
        ).length;
    const activeUrl =
        pendingVisit && pendingVisit.error === null
            ? pendingVisit.url
            : page.url;
    const pageParams = new URLSearchParams(urlSearchOf(activeUrl));
    const sectionViewKey = availableSection ?? 'none';
    const dispatchClassic = pageParams.get('dispatch_workspace') === 'classic';
    const dispatchIncoming =
        pendingDispatchView === 'incoming' ||
        (pendingDispatchView === null &&
            pageParams.get('dispatch_view') === 'incoming');
    // v3 F01: the direct dispatch form is its own page in the header.
    const dispatchDirect =
        availableSection === 'dispatch' &&
        dispatchIncoming &&
        pageParams.get('dispatch_intake_mode') === 'manual';
    const requestDirectExit = () =>
        window.dispatchEvent(new CustomEvent('core2:direct-dispatch-exit'));
    const sectionVisitInFlight =
        pendingVisit !== null && pendingVisit.error === null;
    const sectionVisitError = pendingVisit?.error ?? null;
    const sectionReady =
        availableSection !== null &&
        sectionVisitError === null &&
        (availableSection === 'sos' && props.activeSosIncidents.length > 0
            ? true
            : !sectionVisitInFlight &&
              hasSectionProps(props, availableSection));
    const fleetView = pageParams.get('asset_view');
    const isFleetListView =
        availableSection === 'assets' &&
        (fleetView === null || fleetView === 'list');
    const isLiveTrackingView =
        availableSection === 'tracking' ||
        (availableSection === 'assets' && fleetView === 'map');
    const liveTrackingTitle = isLiveTrackingView ? 'Live tracking' : undefined;
    // Header action per v3 boards: Today's "+ New dispatch" is white because the
    // Next-decision hero owns the one gold action (M01).
    const primaryAction =
        availableSection === 'overview' &&
        props.capabilities.create_dispatch &&
        props.navigation.some((item) => item.id === 'dispatch')
            ? {
                  label: 'New dispatch',
                  icon: Plus,
                  variant: 'secondary' as const,
                  onClick: () => {
                      const url = new URL(window.location.href);
                      clearOtherSectionParams(
                          props.navigation,
                          'dispatch',
                          url,
                      );
                      url.searchParams.set('view', 'dispatch');
                      url.searchParams.set('dispatch_view', 'incoming');
                      url.searchParams.delete('tab');
                      visitSection('dispatch', url);
                  },
              }
            : dispatchDirect
              ? null
              : availableSection === 'dispatch' &&
                  sectionReady &&
                  !dispatchClassic &&
                  props.capabilities.create_dispatch
                ? {
                      // v3 M03: on Incoming the header offers a direct
                      // dispatch for work that did not come through Core 1.
                      id: 'new-dispatch-trigger',
                      label: dispatchIncoming
                          ? 'New direct dispatch'
                          : 'New dispatch',
                      icon: Plus,
                      variant: dispatchIncoming
                          ? ('secondary' as const)
                          : undefined,
                      onClick: () => {
                          if (dispatchIncoming) {
                              window.dispatchEvent(
                                  new CustomEvent(
                                      'core2:dispatch-create-direct',
                                  ),
                              );

                              return;
                          }

                          const event = new CustomEvent(
                              'core2:toggle-dispatch-intake',
                              { cancelable: true },
                          );

                          if (window.dispatchEvent(event)) {
                              setPendingDispatchView(
                                  dispatchIncoming ? 'schedule' : 'incoming',
                              );
                          }
                      },
                  }
                : isFleetListView &&
                    sectionReady &&
                    props.capabilities.inspect_asset
                  ? {
                        id: 'fleet-record-inspection-trigger',
                        label: 'Record inspection',
                        icon: Plus,
                        onClick: () => {
                            window.dispatchEvent(
                                new CustomEvent(
                                    'core2:fleet-record-inspection',
                                ),
                            );
                        },
                    }
                  : availableSection === 'assign' &&
                      sectionReady &&
                      props.projectPlanning?.can_edit
                    ? {
                          id: 'assign-new-coverage-trigger',
                          label: 'New coverage plan',
                          icon: Plus,
                          variant: 'secondary' as const,
                          onClick: () => {
                              window.dispatchEvent(
                                  new CustomEvent('core2:assign-new-coverage'),
                              );
                          },
                      }
                    : availableSection === 'fuel' &&
                        sectionReady &&
                        props.capabilities.export_reports
                      ? {
                            id: 'fuel-export-trigger',
                            label: 'Export fuel',
                            icon: Download,
                            variant: 'secondary' as const,
                            onClick: () => {
                                window.dispatchEvent(
                                    new CustomEvent('core2:fuel-export'),
                                );
                            },
                        }
                      : availableSection === 'notifications' &&
                          sectionReady &&
                          unreadNotificationCount > 0
                        ? {
                              id: 'notifications-mark-all-trigger',
                              label: 'Mark all as read',
                              variant: 'secondary' as const,
                              onClick: () => {
                                  const event = new CustomEvent(
                                      'core2:notifications-mark-all',
                                      { cancelable: true },
                                  );

                                  window.dispatchEvent(event);

                                  if (!event.defaultPrevented) {
                                      router.post(
                                          '/operations/notifications/read-all',
                                          {},
                                          {
                                              preserveScroll: true,
                                              preserveState: true,
                                          },
                                      );
                                  }
                              },
                          }
                        : availableSection === 'reports' &&
                            sectionReady &&
                            pageParams.get('report') !== 'exports' &&
                            props.capabilities.export_reports
                          ? {
                                id: 'reports-export-trigger',
                                label: 'Export list',
                                icon: Download,
                                variant: 'secondary' as const,
                                onClick: () => {
                                    window.dispatchEvent(
                                        new CustomEvent('core2:reports-export'),
                                    );
                                },
                            }
                          : null;
    const inlineFlash = flash?.tone === 'success' ? null : flash;
    const suppressStaleUnderTrackingStrip =
        isLiveTrackingView &&
        props.workspace.tracking?.service_available === false;
    const effectiveShowStaleNotice =
        showStaleNotice && !suppressStaleUnderTrackingStrip;
    const hasInlineNotices = Boolean(inlineFlash || effectiveShowStaleNotice);
    // v3 Today has no connection pill; staleness shows under the title when it matters.
    const headerBadge = undefined;
    const workspaceSubtitle = (() => {
        if (isLiveTrackingView) {
            const totalUnits =
                props.assets_total ?? (props.assets ?? []).length;
            const trackingState =
                props.workspace.tracking?.service_available === false
                    ? 'tracking service offline'
                    : 'tracking service online';

            return `${totalUnits} units · ${trackingState}`;
        }

        switch (availableSection) {
            case 'overview': {
                const nowDate = new Date(currentTime);
                const datePart = new Intl.DateTimeFormat('en-GB', {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                }).format(nowDate);
                const timePart = new Intl.DateTimeFormat('en-US', {
                    hour: 'numeric',
                    minute: '2-digit',
                }).format(nowDate);

                return todayNeedCount > 0
                    ? `${datePart} · ${timePart} · ${todayNeedCount} need you`
                    : `${datePart} · ${timePart}`;
            }
            case 'dispatch': {
                if (dispatchIncoming) {
                    return 'Core 1 handoff queue';
                }

                // v3 M02: "{N} running · {M} need attention" from unpaginated server counts.
                const jobs = props.jobs ?? [];
                const running =
                    props.dispatch_desk_counts?.in_progress ??
                    jobs.filter((job) =>
                        [
                            'dispatched',
                            'accepted',
                            'en_route',
                            'arrived',
                            'working',
                        ].includes(job.status.value),
                    ).length;
                const needAttention =
                    props.dispatch_desk_counts?.needs_attention ??
                    jobs.filter(
                        (job) =>
                            ['draft', 'scheduled', 'pending_approval'].includes(
                                job.status.value,
                            ) &&
                            (job.personnel_assignments.length === 0 ||
                                job.asset_assignments.length === 0),
                    ).length;

                return `${running} running · ${needAttention} need attention`;
            }
            case 'assign':
                return 'Operators & coverage plans';
            case 'assets': {
                const total = props.assets_total ?? (props.assets ?? []).length;
                const blocked = props.badges?.blocking_assets ?? 0;

                return `${total} assets · ${blocked} blocked · register from Core 3`;
            }
            case 'fuel':
                return 'Requests, logs & variance review';
            case 'reports':
                return 'All operational reports & exports';
            case 'notifications':
                return `${unreadNotificationCount} unread`;
            case 'sos':
                return 'Active triage & 30-day incident history';
            case 'users':
                return pageParams.get('tab') === 'credentials'
                    ? 'Operator licenses & safety cards'
                    : 'Workspace accounts & role assignments';
            default:
                return undefined;
        }
    })();

    return {
        props,
        page,
        flash,
        section,
        setSection,
        coordinator,
        dispatchCoordinator,
        wsState,
        refreshState,
        notificationsLoading,
        wsStateRef,
        activeRefreshesRef,
        navigationPendingRef,
        navigationSequenceRef,
        handledServerRefreshRef,
        observedServerRefreshRef,
        notificationsAbortRef,
        notificationsSequenceRef,
        dismissedRefreshedAt,
        setDismissedRefreshedAt,
        currentTime,
        setCurrentTime,
        todayNeedCount,
        setTodayNeedCount,
        fleetDetailOwnsPrimaryCta,
        setFleetDetailOwnsPrimaryCta,
        pendingVisit,
        setPendingVisit,
        canViewSos,
        canViewTracking,
        canViewApprovals,
        canViewNotifications,
        availableSection,
        availableSections,
        beginRefresh,
        markRefreshSuccess,
        markRefreshFailure,
        finishRefresh,
        refresh,
        refreshWorkspace,
        refreshNotifications,
        refreshRef,
        fallbackPoll,
        fallbackPollControlsRef,
        refreshing,
        usingPollingFallback,
        timeStale,
        staleDismissed,
        showStaleNotice,
        selectedServiceRequestId,
        setSelectedServiceRequestId,
        pendingDispatchView,
        setPendingDispatchView,
        dispatchDetailOpen,
        setDispatchDetailOpen,
        consumePendingDispatchView,
        changeSection,
        openNavigationItem,
        visitSection,
        retrySectionVisit,
        goBackFromSectionError,
        reconnectAndRefresh,
        unreadNotificationCount,
        pendingApprovalCount,
        pendingFuelCount,
        activeUrl,
        pageParams,
        sectionViewKey,
        dispatchClassic,
        dispatchIncoming,
        dispatchDirect,
        requestDirectExit,
        sectionVisitInFlight,
        sectionVisitError,
        sectionReady,
        fleetView,
        isFleetListView,
        isLiveTrackingView,
        liveTrackingTitle,
        primaryAction,
        inlineFlash,
        suppressStaleUnderTrackingStrip,
        effectiveShowStaleNotice,
        hasInlineNotices,
        headerBadge,
        workspaceSubtitle,
    };
}

export type WorkspacePageState = ReturnType<typeof useWorkspacePage>;
