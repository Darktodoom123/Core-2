import { usePage } from '@inertiajs/react';
import type { ConnectionStatus } from 'laravel-echo';
import { useEffect, useReducer, useRef, useState } from 'react';
import { useFlash } from '@/hooks/use-flash';
import { resolveRequestedSection } from '@/lib/workspace-section';
import type {
    RefreshMode,
    RefreshScope,
    WorkspaceSection,
} from '@/types/workspace';
import type { WorkspacePageProps } from '@/types/workspace';
import { workspaceCoordinatorReducer } from './workspace-coordinator';
import type { WorkspaceCoordinatorState } from './workspace-coordinator';
import {
    createInitialRefreshState,
    getInitialWsState,
} from './workspace-freshness';

function sectionInUrl(url: string): WorkspaceSection | null {
    const params = new URLSearchParams(url.split('?')[1] ?? '');

    return (params.get('view') ??
        params.get('section')) as WorkspaceSection | null;
}

export function useWorkspacePageState({
    props,
}: {
    props: WorkspacePageProps;
}) {
    const page = usePage();
    const flash = useFlash();
    // Back rebuilds the page from history, where initial_section still names the
    // first section loaded: the address says which one is meant.
    const [section, setSection] = useState<WorkspaceSection | null>(
        () => sectionInUrl(page.url) ?? props.initial_section,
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

    return {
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
    };
}

export type WorkspacePageLocalState = ReturnType<typeof useWorkspacePageState>;
