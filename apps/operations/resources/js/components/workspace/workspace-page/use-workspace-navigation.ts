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
import { useSectionLoad } from './use-section-load';
import type { WorkspacePageLocalState } from './use-workspace-page-state';
import type { WorkspaceRefreshControls } from './use-workspace-refresh';
import { hasSectionProps, urlSearchOf } from './workspace-coordinator';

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

    const loadSection = useSectionLoad({
        hasOpenSos: props.activeSosIncidents.length > 0,
        navigationPendingRef,
        navigationSequenceRef,
        setPendingVisit,
        wsStateRef,
        fallbackPollControlsRef,
    });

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

        setSection(nextSection);
        setSelectedServiceRequestId(serviceRequestId);
        setPendingDispatchView(null);
        setDispatchDetailOpen(url.searchParams.has('dispatch_job'));

        loadSection(
            {
                section: nextSection,
                url: targetUrl,
                previousSection,
                serviceRequestId,
            },
            (options) => router.visit(targetUrl, options),
        );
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
                loadSection(
                    {
                        section: nextSection,
                        url: url.toString(),
                        previousSection: availableSection,
                        serviceRequestId: null,
                    },
                    (options) =>
                        router.reload({ ...options, preserveUrl: true }),
                );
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
        loadSection,
        setPendingVisit,
        setSection,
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
