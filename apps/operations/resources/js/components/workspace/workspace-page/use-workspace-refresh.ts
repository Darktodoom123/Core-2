import { router, usePoll } from '@inertiajs/react';
import type { ConnectionStatus } from 'laravel-echo';
import { useCallback, useEffect, useRef } from 'react';
import { getEcho } from '@/echo';
import { keepPageOnFailure } from '@/lib/background-check';
import type {
    RefreshMode,
    RefreshScope,
    WorkspacePageProps,
} from '@/types/workspace';
import type { WorkspacePageLocalState } from './use-workspace-page-state';
import {
    DEFAULT_REFRESH_ERROR,
    FALLBACK_POLL_INTERVAL_MS,
    SECTION_PROPS,
} from './workspace-coordinator';
import { getPageWorkspaceFreshness, isStale } from './workspace-freshness';

const FOREIGN_ASSETS_RETRY_MS = 3_000;
const STOPPED_POLL = { polling: false, start: () => {}, stop: () => {} };

export function useWorkspaceRefresh({
    props,
    dispatchCoordinator,
    wsState,
    refreshState,
    activeRefreshesRef,
    navigationPendingRef,
    handledServerRefreshRef,
    observedServerRefreshRef,
    notificationsAbortRef,
    notificationsSequenceRef,
    dismissedRefreshedAt,
    currentTime,
    setCurrentTime,
    availableSection,
}: { props: WorkspacePageProps } & WorkspacePageLocalState) {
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
        [activeRefreshesRef, dispatchCoordinator],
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
        [
            props.workspace,
            activeRefreshesRef,
            dispatchCoordinator,
            handledServerRefreshRef,
        ],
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
        [activeRefreshesRef, dispatchCoordinator],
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
        [markRefreshFailure, activeRefreshesRef],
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
                    ...keepPageOnFailure,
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
                              'notifications_category_counts',
                          ]
                        : []),
                ],
                preserveErrors: true,
                onSuccess: (page) => markRefreshSuccess(scope, page),
                onError: () => markRefreshFailure(scope, DEFAULT_REFRESH_ERROR),
                onHttpException: (response) => {
                    markRefreshFailure(scope, DEFAULT_REFRESH_ERROR);

                    return keepPageOnFailure.onHttpException(response);
                },
                onNetworkError: () => {
                    markRefreshFailure(
                        scope,
                        'The network is unavailable. Current data is still shown.',
                    );

                    return keepPageOnFailure.onNetworkError();
                },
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
            navigationPendingRef,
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
                    category_counts?: WorkspacePageProps['notifications_category_counts'];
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

                if (payload.category_counts) {
                    router.replaceProp(
                        'notifications_category_counts',
                        payload.category_counts,
                    );
                }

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
    }, [dispatchCoordinator, notificationsAbortRef, notificationsSequenceRef]);

    useEffect(
        () => () => {
            notificationsAbortRef.current?.abort();
        },
        [notificationsAbortRef],
    );
    const hasForeignAssets =
        availableSection === 'overview' &&
        props.assets_pagination?.filtered === true;
    const refreshRef = useRef(refresh);

    useEffect(() => {
        refreshRef.current = refresh;
    }, [refresh]);

    useEffect(() => {
        if (!hasForeignAssets) {
            return;
        }

        // A refresh is refused while a visit is still finishing, so keep asking.
        const ask = () => refreshRef.current('workspace', 'manual');
        const timer = window.setInterval(ask, FOREIGN_ASSETS_RETRY_MS);
        ask();

        return () => window.clearInterval(timer);
    }, [hasForeignAssets]);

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
            onHttpException: (response) => {
                markRefreshFailure('workspace', DEFAULT_REFRESH_ERROR);

                return keepPageOnFailure.onHttpException(response);
            },
            onNetworkError: () => {
                markRefreshFailure(
                    'workspace',
                    'The network is unavailable. Current data is still shown.',
                );

                return keepPageOnFailure.onNetworkError();
            },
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

        // Browser Back replaces this page while its own reload is still running.
        // That reload must not start the poll again once the page is gone, or it
        // keeps asking for this section with the next section's address.
        return () => {
            fallbackPollControlsRef.current = STOPPED_POLL;
        };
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
    }, [setCurrentTime]);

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
    }, [dispatchCoordinator]);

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
    }, [
        props.workspace,
        dispatchCoordinator,
        handledServerRefreshRef,
        observedServerRefreshRef,
    ]);

    return {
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
    };
}

export type WorkspaceRefreshControls = ReturnType<typeof useWorkspaceRefresh>;
