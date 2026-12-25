import { router } from '@inertiajs/react';
import { useCallback, useEffect, useState } from 'react';
import type { DispatchDeskView } from '@/components/workspace/dispatch-desk/types';
import { reconnectEcho } from '@/echo';
import {
    clearOtherSectionParams,
    clearSectionFilterParams,
    navigationUrl,
} from '@/lib/workspace-navigation';
import { resolveRequestedSection } from '@/lib/workspace-section';
import type {
    WorkspaceNavigationItem,
    WorkspaceSection,
} from '@/types/workspace';
import type { WorkspacePageProps } from '@/types/workspace';
import type { WorkspacePageLocalState } from './use-workspace-page-state';
import type { WorkspaceRefreshControls } from './use-workspace-refresh';
import {
    SECTION_PROPS,
    hasSectionProps,
    urlSearchOf,
} from './workspace-coordinator';

export function useWorkspaceNavigation({
    props,
    page,
    setSection,
    wsStateRef,
    navigationPendingRef,
    navigationSequenceRef,
    pendingVisit,
    setPendingVisit,
    canViewSos,
    canViewTracking,
    canViewApprovals,
    canViewNotifications,
    availableSection,
    refreshWorkspace,
    fallbackPollControlsRef,
}: { props: WorkspacePageProps } & WorkspacePageLocalState &
    WorkspaceRefreshControls) {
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
        fallbackPollControlsRef,
        navigationPendingRef,
        navigationSequenceRef,
        setPendingVisit,
        setSection,
        wsStateRef,
    ]);

    const reconnectAndRefresh = () => {
        reconnectEcho(wsStateRef.current === 'failed');
        refreshWorkspace();
    };

    return {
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
    };
}

export type WorkspaceNavigationControls = ReturnType<
    typeof useWorkspaceNavigation
>;
