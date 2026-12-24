import { Head, router, usePage, usePoll } from '@inertiajs/react';
import type { ConnectionStatus } from 'laravel-echo';
import {
    AlertTriangle,
    Check,
    Download,
    Info,
    LockKeyhole,
    Plus,
    X,
} from 'lucide-react';
import {
    Suspense,
    lazy,
    useCallback,
    useEffect,
    useReducer,
    useRef,
    useState,
} from 'react';
import type { ReactNode } from 'react';
import { Button, EmptyState, Panel } from '@/components/ui';
import type { DispatchDeskView } from '@/components/workspace/dispatch-desk/types';
import { LiveWorkspaceShell } from '@/components/workspace/live-workspace-shell';
import {
    SuccessToast,
    successToastKey,
} from '@/components/workspace/success-toast';
import { TrackingStrip } from '@/components/workspace/tracking-strip';
import { getEcho, reconnectEcho } from '@/echo';

const OperationsOverviewDashboard = lazy(() =>
    import('@/components/dashboards/operations-overview-dashboard').then(
        (m) => ({ default: m.OperationsOverviewDashboard }),
    ),
);
const SosResponseQueue = lazy(() =>
    import('@/components/sos/sos-response-queue').then((m) => ({
        default: m.SosResponseQueue,
    })),
);
const AssignWorkspace = lazy(() =>
    import('@/components/workspace/assign/assign-workspace').then((m) => ({
        default: m.AssignWorkspace,
    })),
);
const DispatchWorkspaceEntry = lazy(() =>
    import('@/components/workspace/dispatch-workspace-entry').then((m) => ({
        default: m.DispatchWorkspaceEntry,
    })),
);
const FleetSurface = lazy(() =>
    import('@/components/workspace/fleet').then((m) => ({
        default: m.FleetSurface,
    })),
);
const FuelSurface = lazy(() =>
    import('@/components/workspace/fuel').then((m) => ({
        default: m.FuelSurface,
    })),
);
const ApprovalsSurface = lazy(() =>
    import('@/components/approvals').then((m) => ({
        default: m.ApprovalsSurface,
    })),
);
const ReportsSurface = lazy(() =>
    import('@/components/workspace/reports-workspace-section').then((m) => ({
        default: m.ReportsSurface,
    })),
);
const NotificationsSurface = lazy(() =>
    import('@/components/workspace/notifications-workspace-section').then(
        (m) => ({ default: m.NotificationsSurface }),
    ),
);
const ArchiveSurface = lazy(() =>
    import('@/components/workspace/archive-workspace-section').then((m) => ({
        default: m.ArchiveSurface,
    })),
);
const GptRecommendationsSurface = lazy(() =>
    import('@/components/workspace/gpt-workspace-section').then((m) => ({
        default: m.GptRecommendationsSurface,
    })),
);
const UserManagementWorkspaceSection = lazy(() =>
    import('@/components/workspace/personnel/user-management-workspace-section').then(
        (m) => ({ default: m.UserManagementWorkspaceSection }),
    ),
);
const AuditSurface = lazy(() =>
    import('@/components/workspace/audit/audit-surface').then((m) => ({
        default: m.AuditSurface,
    })),
);
import { cn } from '@/lib/utils';
import {
    clearOtherSectionParams,
    clearSectionFilterParams,
    navigationUrl,
} from '@/lib/workspace-navigation';
import { resolveRequestedSection } from '@/lib/workspace-section';
import type {
    RefreshMode,
    RefreshScope,
    ScopeRefreshState,
    WorkspaceFlash,
    WorkspacePageProps,
    WorkspaceFreshness,
    WorkspaceScopeFreshness,
    WorkspaceNavigationItem,
    WorkspaceRefreshState,
    WorkspaceSection,
} from '@/types/workspace';

const FALLBACK_POLL_INTERVAL_MS = 15_000;
const DEFAULT_REFRESH_ERROR =
    'The workspace could not be refreshed. Review the current data before continuing.';

const SECTION_PROPS: Record<WorkspaceSection, string[]> = {
    overview: [
        'jobs',
        'clients',
        'serviceRequests',
        'assets',
        'assets_total',
        'fuelRequests',
        'locations',
        'approvals',
        'users',
        'gptRecommendations',
        'handledToday',
    ],
    dispatch: [
        'projectPlanning',
        'jobs',
        'clients',
        'serviceRequests',
        'rentalHandoffs',
        'incoming_total',
        'dispatch_desk_counts',
        'assets',
        'assets_total',
        'approvals',
        'dispatchResourceUsers',
        'gptRecommendations',
    ],
    assign: [
        'projectPlanning',
        'jobs',
        'assets',
        'assets_total',
        'dispatchResourceUsers',
    ],
    assets: [
        'assets',
        'assets_total',
        'assets_pagination',
        'selectedAsset',
        'locations',
    ],
    tracking: [
        'assets',
        'assets_total',
        'assets_pagination',
        'selectedAsset',
        'locations',
    ],
    fuel: [
        'fuelRequests',
        'fuelRequests_total',
        'fuelRequests_stats',
        'fuelRequests_pagination',
        'fuel_config',
        'assets',
        'assets_total',
        'reportExports',
    ],
    approvals: ['approvals'],
    reports: [
        'jobReports',
        'jobReports_total',
        'jobReports_pagination',
        'reportExports',
        'jobs',
        'sosHistory',
    ],
    notifications: [
        'notifications',
        'notifications_total',
        'notifications_has_more',
    ],
    archive: ['archivedJobs', 'archivedJobs_total', 'archivedJobs_pagination'],
    'gpt-recommendations': [
        'gptRecommendations',
        'gptRecommendationHistory_pagination',
        'gptSelectedRecommendation',
        'jobs',
    ],
    users: ['users'],
    audit: ['reportExports'],
    sos: ['sosHistory', 'sosEmergencyContacts'],
};

function urlSearchOf(url: string): string {
    const index = url.indexOf('?');

    return index === -1 ? '' : url.slice(index);
}

function hasSectionProps(
    props: WorkspacePageProps,
    section: WorkspaceSection,
): boolean {
    return SECTION_PROPS[section].every((prop) => prop in props);
}

interface WorkspaceCoordinatorState {
    wsState: ConnectionStatus;
    refreshState: WorkspaceRefreshState;
    notificationsLoading: boolean;
}

type WorkspaceCoordinatorAction =
    | { type: 'WS_STATE_CHANGED'; status: ConnectionStatus }
    | { type: 'CHANNEL_ERROR' }
    | {
          type: 'REFRESH_BEGIN';
          scope: RefreshScope;
          mode: RefreshMode;
          attemptedAt: string;
      }
    | {
          type: 'REFRESH_SUCCESS';
          scope: RefreshScope;
          mode: RefreshMode;
          freshness: WorkspaceFreshness;
          now: string;
      }
    | { type: 'REFRESH_FAILURE'; scope: RefreshScope; message: string }
    | { type: 'SERVER_REFRESH_SYNC'; workspace: WorkspaceFreshness }
    | { type: 'NOTIFICATIONS_START' }
    | { type: 'NOTIFICATIONS_END' };

function workspaceCoordinatorReducer(
    state: WorkspaceCoordinatorState,
    action: WorkspaceCoordinatorAction,
): WorkspaceCoordinatorState {
    switch (action.type) {
        case 'WS_STATE_CHANGED':
            return state.wsState === action.status
                ? state
                : { ...state, wsState: action.status };
        case 'CHANNEL_ERROR':
            return state.wsState === 'failed'
                ? state
                : { ...state, wsState: 'failed' };
        case 'REFRESH_BEGIN':
            return {
                ...state,
                refreshState: {
                    ...state.refreshState,
                    [action.scope]: {
                        ...state.refreshState[action.scope],
                        status: 'refreshing',
                        mode: action.mode,
                        last_attempt_at: action.attemptedAt,
                        error: null,
                    },
                },
            };
        case 'REFRESH_SUCCESS': {
            const refreshedScope = scopeFreshness(
                action.freshness,
                action.scope,
            );
            const updatedScope = successfulRefreshState(
                state.refreshState[action.scope],
                refreshedScope,
                action.mode,
                action.now,
            );

            if (action.scope === 'workspace') {
                return {
                    ...state,
                    refreshState: {
                        workspace: updatedScope,
                        tracking: successfulRefreshState(
                            state.refreshState.tracking,
                            scopeFreshness(action.freshness, 'tracking'),
                            action.mode,
                            action.now,
                        ),
                    },
                };
            }

            return {
                ...state,
                refreshState: {
                    ...state.refreshState,
                    tracking: updatedScope,
                },
            };
        }
        case 'REFRESH_FAILURE':
            return {
                ...state,
                refreshState: {
                    ...state.refreshState,
                    [action.scope]: {
                        ...state.refreshState[action.scope],
                        status: 'failed',
                        error: action.message,
                    },
                },
            };
        case 'SERVER_REFRESH_SYNC':
            return {
                ...state,
                refreshState: applyFullRefreshFreshness(
                    state.refreshState,
                    action.workspace,
                ),
            };
        case 'NOTIFICATIONS_START':
            return state.notificationsLoading
                ? state
                : { ...state, notificationsLoading: true };
        case 'NOTIFICATIONS_END':
            return !state.notificationsLoading
                ? state
                : { ...state, notificationsLoading: false };
    }
}

export default function Workspace(props: WorkspacePageProps) {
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
    const activeRefreshes = useRef(
        new Map<RefreshScope, { mode: RefreshMode; completed: boolean }>(),
    );
    const navigationPending = useRef(false);
    const navigationSequence = useRef(0);
    const handledServerRefresh = useRef<string | null>(null);
    const observedServerRefresh = useRef(props.workspace.refreshed_at);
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
            if (activeRefreshes.current.size > 0) {
                return false;
            }

            const attemptedAt = new Date().toISOString();
            activeRefreshes.current.set(scope, {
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
            const active = activeRefreshes.current.get(scope);

            if (!active) {
                return;
            }

            active.completed = true;
            const freshness = getPageWorkspaceFreshness(page, props.workspace);
            const now = new Date().toISOString();
            handledServerRefresh.current = freshness.refreshed_at;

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
            const active = activeRefreshes.current.get(scope);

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
            const active = activeRefreshes.current.get(scope);

            if (!active) {
                return;
            }

            if (!active.completed) {
                markRefreshFailure(scope, 'The refresh was cancelled.');
            }

            activeRefreshes.current.delete(scope);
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
            if (navigationPending.current) {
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
    const fallbackPollControls = useRef(fallbackPoll);

    useEffect(() => {
        fallbackPollControls.current = fallbackPoll;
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
        const poll = fallbackPollControls.current;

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
        if (observedServerRefresh.current === props.workspace.refreshed_at) {
            return;
        }

        observedServerRefresh.current = props.workspace.refreshed_at;

        if (handledServerRefresh.current === props.workspace.refreshed_at) {
            handledServerRefresh.current = null;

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

        const navigationId = ++navigationSequence.current;
        navigationPending.current = true;
        fallbackPollControls.current.stop();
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
                if (navigationId !== navigationSequence.current) {
                    return;
                }

                setPendingVisit(null);
            },
            onError: () => {
                if (navigationId !== navigationSequence.current) {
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
                if (navigationId !== navigationSequence.current) {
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
                if (navigationId !== navigationSequence.current) {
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
                if (navigationId !== navigationSequence.current) {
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
                if (navigationId !== navigationSequence.current) {
                    return;
                }

                navigationPending.current = false;

                if (wsStateRef.current !== 'connected') {
                    fallbackPollControls.current.start();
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
                const navigationId = ++navigationSequence.current;
                navigationPending.current = true;
                fallbackPollControls.current.stop();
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
                        if (navigationId !== navigationSequence.current) {
                            return;
                        }

                        setPendingVisit(null);
                    },
                    onError: () => {
                        if (navigationId !== navigationSequence.current) {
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
                        if (navigationId !== navigationSequence.current) {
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
                        if (navigationId !== navigationSequence.current) {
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
                        if (navigationId !== navigationSequence.current) {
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
                        if (navigationId !== navigationSequence.current) {
                            return;
                        }

                        navigationPending.current = false;

                        if (wsStateRef.current !== 'connected') {
                            fallbackPollControls.current.start();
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

    return (
        <>
            <Head title="Operations workspace" />
            <LiveWorkspaceShell
                navigation={props.navigation}
                section={availableSection}
                title={dispatchDirect ? 'New dispatch' : liveTrackingTitle}
                subtitle={dispatchDirect ? undefined : workspaceSubtitle}
                breadcrumb={
                    dispatchDirect ? 'Dispatch / New dispatch' : undefined
                }
                back={
                    dispatchDirect
                        ? {
                              href: '/?view=dispatch&dispatch_view=incoming',
                              label: 'Back to Incoming',
                              onClick: (event) => {
                                  event.preventDefault();
                                  requestDirectExit();
                              },
                          }
                        : undefined
                }
                headerBadge={headerBadge}
                allowTracking={props.capabilities.view_tracking}
                stale={showStaleNotice}
                refreshing={refreshing}
                updatedAt={refreshState.workspace.refreshed_at}
                pendingApprovalCount={pendingApprovalCount}
                pendingFuelCount={pendingFuelCount}
                blockingAssetCount={props.badges?.blocking_assets ?? 0}
                blockingAssetsByScope={props.badges?.blocking_assets_by_scope}
                notifications={props.notifications ?? []}
                unreadNotificationCount={unreadNotificationCount}
                notificationsLoading={notificationsLoading}
                sosIncidents={
                    props.capabilities.view_sos ? props.activeSosIncidents : []
                }
                primaryAction={primaryAction}
                detailOpen={
                    (availableSection === 'dispatch' &&
                        !dispatchClassic &&
                        (dispatchDetailOpen ||
                            pageParams.has('dispatch_job'))) ||
                    (availableSection === 'assets' &&
                        !isLiveTrackingView &&
                        fleetDetailOwnsPrimaryCta)
                }
                onNavigate={openNavigationItem}
                onSectionChange={changeSection}
                onRefresh={refreshWorkspace}
                onRefreshNotifications={refreshNotifications}
            >
                {isLiveTrackingView && (
                    <TrackingStrip
                        tracking={props.workspace.tracking}
                        refreshing={refreshing}
                        onRetry={refreshWorkspace}
                    />
                )}
                {flash?.tone === 'success' && <FlashNotice flash={flash} />}
                {hasInlineNotices && (
                    <div className="space-y-2 border-b border-line bg-surface px-4 py-3 md:px-6">
                        {inlineFlash && <FlashNotice flash={inlineFlash} />}
                        {effectiveShowStaleNotice && (
                            <StateNotice
                                tone="warning"
                                message={
                                    usingPollingFallback
                                        ? 'Automatic refresh could not keep this workspace current. Review current data or retry the live connection.'
                                        : 'This workspace has not refreshed recently. Review current data before making an operational decision.'
                                }
                                onDismiss={() =>
                                    setDismissedRefreshedAt(
                                        refreshState.workspace.refreshed_at,
                                    )
                                }
                                action={
                                    <Button
                                        size="sm"
                                        variant="secondary"
                                        onClick={
                                            usingPollingFallback
                                                ? reconnectAndRefresh
                                                : refreshWorkspace
                                        }
                                        disabled={refreshing}
                                    >
                                        {refreshing
                                            ? 'Refreshing…'
                                            : usingPollingFallback
                                              ? 'Retry live & refresh'
                                              : 'Refresh now'}
                                    </Button>
                                }
                            />
                        )}
                    </div>
                )}

                {availableSection === null ? (
                    <div className="p-4 md:p-6">
                        <Panel>
                            <EmptyState
                                icon={LockKeyhole}
                                title="No workspace modules available"
                                message="Your account is active, but it has no operational capabilities. Ask an administrator to review the assigned role."
                            />
                        </Panel>
                    </div>
                ) : sectionVisitError !== null ? (
                    <div className="p-4 md:p-6">
                        <Panel>
                            <StateNotice
                                tone="error"
                                message={sectionVisitError}
                                action={
                                    <div className="flex shrink-0 items-center gap-2">
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="secondary"
                                            onClick={retrySectionVisit}
                                        >
                                            Retry
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="quiet"
                                            onClick={goBackFromSectionError}
                                        >
                                            Go back
                                        </Button>
                                    </div>
                                }
                            />
                        </Panel>
                    </div>
                ) : !sectionReady ? (
                    <WorkspaceSectionLoading section={availableSection} />
                ) : (
                    <Suspense
                        fallback={
                            <WorkspaceSectionLoading
                                section={availableSection}
                            />
                        }
                    >
                        {availableSection === 'sos' ? (
                            <SosResponseQueue
                                key={
                                    pageParams.get('sos_tab') === 'history'
                                        ? 'sos-history'
                                        : 'sos-active'
                                }
                                incidents={props.activeSosIncidents}
                                history={props.sosHistory ?? []}
                                escalationContacts={
                                    props.sosEmergencyContacts ?? []
                                }
                                historyLoading={!('sosHistory' in props)}
                                initialTab={
                                    pageParams.get('sos_tab') === 'history'
                                        ? 'history'
                                        : undefined
                                }
                                refreshing={refreshing}
                                onRefresh={refreshWorkspace}
                            />
                        ) : availableSection === 'overview' ? (
                            <OperationsOverviewDashboard
                                onNeedCountChange={setTodayNeedCount}
                                jobs={props.jobs ?? []}
                                clients={props.clients ?? []}
                                serviceRequests={props.serviceRequests ?? []}
                                assets={props.assets ?? []}
                                assetsTotal={props.assets_total}
                                fuelRequests={props.fuelRequests ?? []}
                                locations={props.locations ?? []}
                                activeSosIncidents={props.activeSosIncidents}
                                approvals={props.approvals ?? []}
                                users={props.users ?? []}
                                gptRecommendations={
                                    props.gptRecommendations ?? []
                                }
                                handledToday={props.handledToday}
                                capabilities={props.capabilities}
                                availableSections={availableSections}
                                refresh={refreshState.tracking}
                                workspaceRefresh={refreshState.workspace}
                                realtimeConnected={wsState === 'connected'}
                                onSectionChange={changeSection}
                            />
                        ) : availableSection === 'assign' ? (
                            <AssignWorkspace
                                users={props.dispatchResourceUsers ?? []}
                                assets={props.assets ?? []}
                                jobs={props.jobs ?? []}
                                planning={props.projectPlanning}
                                refreshing={refreshing}
                            />
                        ) : availableSection === 'dispatch' ? (
                            <DispatchWorkspaceEntry
                                planning={props.projectPlanning}
                                jobs={props.jobs ?? []}
                                clients={props.clients ?? []}
                                serviceRequests={props.serviceRequests ?? []}
                                rentalHandoffs={props.rentalHandoffs ?? []}
                                incomingTotal={props.incoming_total ?? 0}
                                deskCounts={props.dispatch_desk_counts}
                                assets={props.assets ?? []}
                                approvals={props.approvals ?? []}
                                users={props.dispatchResourceUsers ?? []}
                                gptRecommendations={
                                    props.gptRecommendations ?? []
                                }
                                capabilities={props.capabilities}
                                canCreate={props.capabilities.create_dispatch}
                                refreshing={refreshing}
                                initialServiceRequestId={
                                    selectedServiceRequestId
                                }
                                pendingViewSwitch={pendingDispatchView}
                                onConsumePendingViewSwitch={
                                    consumePendingDispatchView
                                }
                                onDetailOpenChange={setDispatchDetailOpen}
                            />
                        ) : availableSection === 'assets' ||
                          availableSection === 'tracking' ? (
                            <FleetSurface
                                key={sectionViewKey}
                                assets={props.assets ?? []}
                                assetsTotal={props.assets_total}
                                locations={props.locations ?? []}
                                activeSosIncidents={props.activeSosIncidents}
                                capabilities={props.capabilities}
                                onSectionChange={changeSection}
                                onPrimaryBlockerChange={
                                    setFleetDetailOwnsPrimaryCta
                                }
                                initialViewMode={
                                    availableSection === 'tracking'
                                        ? 'map'
                                        : undefined
                                }
                                pagination={
                                    props.assets_pagination ?? undefined
                                }
                                selectedAsset={props.selectedAsset ?? null}
                            />
                        ) : availableSection === 'fuel' ? (
                            <FuelSurface
                                key={sectionViewKey}
                                requests={props.fuelRequests ?? []}
                                exports={props.reportExports ?? []}
                                capabilities={props.capabilities}
                                total={props.fuelRequests_total}
                                stats={props.fuelRequests_stats}
                                pagination={props.fuelRequests_pagination}
                                fuelConfig={props.fuel_config}
                                hasReportsNav={props.navigation.some(
                                    (item) => item.id === 'reports',
                                )}
                            />
                        ) : availableSection === 'approvals' ? (
                            <ApprovalsSurface
                                key={sectionViewKey}
                                approvals={props.approvals ?? []}
                                canDecide={props.capabilities.decide_approval}
                            />
                        ) : availableSection === 'reports' ? (
                            <ReportsSurface
                                key={sectionViewKey}
                                reports={props.jobReports ?? []}
                                exports={props.reportExports ?? []}
                                activeSosIncidents={props.activeSosIncidents}
                                sosHistory={props.sosHistory ?? []}
                                capabilities={props.capabilities}
                                total={props.jobReports_total}
                                pagination={props.jobReports_pagination}
                            />
                        ) : availableSection === 'notifications' ? (
                            <NotificationsSurface
                                key={sectionViewKey}
                                notifications={props.notifications ?? []}
                                total={props.notifications_total}
                                hasMore={props.notifications_has_more ?? false}
                                unreadCount={unreadNotificationCount}
                                availableSections={availableSections}
                                onNavigate={changeSection}
                            />
                        ) : availableSection === 'archive' ? (
                            <ArchiveSurface
                                key={sectionViewKey}
                                jobs={props.archivedJobs ?? []}
                                total={props.archivedJobs_total}
                                pagination={
                                    props.archivedJobs_pagination ?? undefined
                                }
                                capabilities={props.capabilities}
                            />
                        ) : availableSection === 'gpt-recommendations' ? (
                            <GptRecommendationsSurface
                                key={sectionViewKey}
                                recommendations={props.gptRecommendations ?? []}
                                historyPagination={
                                    props.gptRecommendationHistory_pagination
                                }
                                selectedRecommendation={
                                    props.gptSelectedRecommendation
                                }
                                capabilities={props.capabilities}
                                onSectionChange={changeSection}
                            />
                        ) : availableSection === 'users' ? (
                            <UserManagementWorkspaceSection
                                key={sectionViewKey}
                                users={props.users ?? []}
                                capabilities={props.capabilities}
                            />
                        ) : (
                            <AuditSurface
                                key={sectionViewKey}
                                exports={props.reportExports ?? []}
                            />
                        )}
                    </Suspense>
                )}
            </LiveWorkspaceShell>
        </>
    );
}

function WorkspaceSectionLoading({ section }: { section: WorkspaceSection }) {
    return (
        <section
            className="space-y-4 p-4 md:p-6"
            aria-busy="true"
            aria-live="polite"
            aria-label={`${section} section loading`}
        >
            <div className="h-8 w-56 animate-pulse rounded-lg bg-surface-subtle" />
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {[1, 2, 3].map((item) => (
                    <div
                        key={item}
                        className="h-32 animate-pulse rounded-xl border border-line bg-surface"
                    />
                ))}
            </div>
            <p className="sr-only">Loading {section} data.</p>
        </section>
    );
}

function FlashNotice({ flash }: { flash: WorkspaceFlash }) {
    if (flash.tone === 'success') {
        return <SuccessToast key={successToastKey(flash)} flash={flash} />;
    }

    return <StateNotice tone={flash.tone} message={flash.message} />;
}

function StateNotice({
    tone,
    message,
    onDismiss,
    action,
}: {
    tone: WorkspaceFlash['tone'];
    message: string;
    onDismiss?: () => void;
    action?: ReactNode;
}) {
    const Icon =
        tone === 'success'
            ? Check
            : tone === 'warning'
              ? AlertTriangle
              : tone === 'error'
                ? X
                : Info;

    return (
        <div
            className={cn(
                'flex items-start gap-3 rounded-lg px-3 py-2.5 text-sm',
                tone === 'success' && 'bg-success-soft text-success-strong',
                tone === 'warning' && 'bg-warning-soft text-warning-strong',
                tone === 'error' && 'bg-danger-soft text-danger',
                tone === 'info' && 'bg-info-soft text-info-strong',
            )}
            role={tone === 'error' ? 'alert' : 'status'}
        >
            <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p className="min-w-0 flex-1 leading-5">{message}</p>
            {action}
            {onDismiss && (
                <button
                    type="button"
                    onClick={onDismiss}
                    className="-m-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg hover:bg-black/5"
                    aria-label="Dismiss message"
                >
                    <X className="h-4 w-4" aria-hidden="true" />
                </button>
            )}
        </div>
    );
}

function isStale(
    refreshedAt: string,
    staleAfterSeconds: number,
    currentTime: number,
) {
    return (
        currentTime - new Date(refreshedAt).getTime() > staleAfterSeconds * 1000
    );
}

function getInitialWsState(): ConnectionStatus {
    // Keep the server render and the first client render deterministic. The
    // realtime connection state is synchronized after hydration in the effect
    // above, so reading Echo during initial render can cause a mismatch.
    return 'disconnected';
}

function createInitialRefreshState(
    freshness: WorkspaceFreshness,
): WorkspaceRefreshState {
    return {
        workspace: createInitialScopeRefreshState(freshness, 'workspace'),
        tracking: createInitialScopeRefreshState(freshness, 'tracking'),
    };
}

function createInitialScopeRefreshState(
    freshness: WorkspaceFreshness,
    scope: RefreshScope,
): ScopeRefreshState {
    const scopedFreshness = scopeFreshness(freshness, scope);

    return {
        ...scopedFreshness,
        status: 'idle',
        mode: 'initial',
        last_attempt_at: null,
        last_success_at: null,
        error: null,
    };
}

function getPageWorkspaceFreshness(
    page: unknown,
    fallback: WorkspaceFreshness,
): WorkspaceFreshness {
    if (
        typeof page === 'object' &&
        page !== null &&
        'props' in page &&
        typeof page.props === 'object' &&
        page.props !== null &&
        'workspace' in page.props &&
        typeof page.props.workspace === 'object' &&
        page.props.workspace !== null
    ) {
        return page.props.workspace as WorkspaceFreshness;
    }

    return fallback;
}

function scopeFreshness(
    freshness: WorkspaceFreshness,
    scope: RefreshScope,
): WorkspaceScopeFreshness {
    if (scope === 'tracking' && freshness.tracking) {
        return freshness.tracking;
    }

    return {
        refreshed_at: freshness.refreshed_at,
        stale_after_seconds: freshness.stale_after_seconds,
    };
}

function successfulRefreshState(
    current: ScopeRefreshState,
    freshness: WorkspaceScopeFreshness,
    mode: RefreshMode,
    completedAt: string,
): ScopeRefreshState {
    return {
        ...current,
        ...freshness,
        status: 'succeeded',
        mode,
        last_success_at: completedAt,
        error: null,
    };
}

function applyFullRefreshFreshness(
    current: WorkspaceRefreshState,
    freshness: WorkspaceFreshness,
): WorkspaceRefreshState {
    return {
        workspace: {
            ...current.workspace,
            ...scopeFreshness(freshness, 'workspace'),
        },
        tracking: {
            ...current.tracking,
            ...scopeFreshness(freshness, 'tracking'),
        },
    };
}
