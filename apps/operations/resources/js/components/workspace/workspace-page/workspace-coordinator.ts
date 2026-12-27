import type { ConnectionStatus } from 'laravel-echo';
import type {
    RefreshMode,
    RefreshScope,
    WorkspacePageProps,
    WorkspaceFreshness,
    WorkspaceRefreshState,
    WorkspaceSection,
} from '@/types/workspace';
import {
    applyFullRefreshFreshness,
    scopeFreshness,
    successfulRefreshState,
} from './workspace-freshness';

export const FALLBACK_POLL_INTERVAL_MS = 15_000;
export const DEFAULT_REFRESH_ERROR =
    'The workspace could not be refreshed. Review the current data before continuing.';

export const SECTION_PROPS: Record<WorkspaceSection, string[]> = {
    overview: [
        'jobs',
        'clients',
        'serviceRequests',
        'assets',
        'assets_total',
        'assets_pagination',
        'fuelRequests',
        'locations',
        'approvals',
        'users',
        'gptRecommendations',
        'handledToday',
        'crewStanding',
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
        'notifications_category_counts',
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

export function urlSearchOf(url: string): string {
    const index = url.indexOf('?');

    return index === -1 ? '' : url.slice(index);
}

export function hasSectionProps(
    props: WorkspacePageProps,
    section: WorkspaceSection,
): boolean {
    return SECTION_PROPS[section].every((prop) => prop in props);
}

export interface WorkspaceCoordinatorState {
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

export function workspaceCoordinatorReducer(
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
