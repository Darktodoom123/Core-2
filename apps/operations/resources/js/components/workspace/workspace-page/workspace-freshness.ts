import type { ConnectionStatus } from 'laravel-echo';
import type {
    RefreshMode,
    RefreshScope,
    ScopeRefreshState,
    WorkspaceFreshness,
    WorkspaceScopeFreshness,
    WorkspaceRefreshState,
} from '@/types/workspace';

export function isStale(
    refreshedAt: string,
    staleAfterSeconds: number,
    currentTime: number,
) {
    return (
        currentTime - new Date(refreshedAt).getTime() > staleAfterSeconds * 1000
    );
}

export function getInitialWsState(): ConnectionStatus {
    // Keep the server render and the first client render deterministic. The
    // realtime connection state is synchronized after hydration in the effect
    // above, so reading Echo during initial render can cause a mismatch.
    return 'disconnected';
}

export function createInitialRefreshState(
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

export function getPageWorkspaceFreshness(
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

export function scopeFreshness(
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

export function successfulRefreshState(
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

export function applyFullRefreshFreshness(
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
