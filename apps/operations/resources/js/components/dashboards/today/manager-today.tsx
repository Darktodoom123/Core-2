import { useMemo } from 'react';
import {
    localDayBounds,
    partitionTodayJobs,
    summarizeFleet,
    summarizeSchedule,
} from '@/components/dashboards/manager/manager-dashboard-model';
import { useNow } from '@/components/dashboards/manager/use-now';
import { useTodayDispatches } from '@/components/dashboards/manager/use-today-dispatches';
import type {
    ApprovalViewModel,
    AssetViewModel,
    FuelRequestViewModel,
    GptRecommendationViewModel,
    LocationUpdateViewModel,
    ScopeRefreshState,
    SosIncidentViewModel,
    WorkspaceCapabilities,
    WorkspaceSection,
} from '@/types/workspace';
import { DoNowList } from './do-now-list';
import type { DoNowNavigate } from './do-now-list';
import { ReadinessPanel } from './readiness-panel';
import { TodayAgenda } from './today-agenda';
import { buildManagerDoNow } from './today-model';

const CLOCK_INTERVAL_MS = 15_000;
const EMPTY_INCIDENTS: SosIncidentViewModel[] = [];
const EMPTY_RECOMMENDATIONS: GptRecommendationViewModel[] = [];

export interface ManagerTodayProps {
    assets: AssetViewModel[];
    assetsTotal?: number;
    fuelRequests: FuelRequestViewModel[];
    locations: LocationUpdateViewModel[];
    activeSosIncidents?: SosIncidentViewModel[];
    approvals: ApprovalViewModel[];
    gptRecommendations?: GptRecommendationViewModel[];
    capabilities: WorkspaceCapabilities;
    availableSections: WorkspaceSection[];
    workspaceRefresh?: ScopeRefreshState;
    onNavigate: DoNowNavigate;
}

/**
 * Today for the Operations Manager (Penpot M01): "Do now" on the left, today's
 * agenda and readiness on the right. At desktop size it fits one screen and
 * the two columns scroll on their own.
 */
export function ManagerToday({
    assets,
    assetsTotal,
    fuelRequests,
    locations,
    activeSosIncidents = EMPTY_INCIDENTS,
    approvals,
    gptRecommendations = EMPTY_RECOMMENDATIONS,
    capabilities,
    availableSections,
    workspaceRefresh,
    onNavigate,
}: ManagerTodayProps) {
    const now = useNow(CLOCK_INTERVAL_MS);
    const today = useTodayDispatches({
        dayStart: localDayBounds(now).start.getTime(),
        enabled: availableSections.includes('dispatch'),
        refreshKey: workspaceRefresh?.refreshed_at,
    });
    const todayJobs = today.status === 'ready' ? today.jobs : null;

    const doNow = useMemo(
        () =>
            buildManagerDoNow(
                {
                    activeSosIncidents,
                    assets,
                    approvals,
                    fuelRequests,
                    capabilities,
                    todayJobs,
                    gptRecommendations,
                    canDecideAi: Boolean(
                        capabilities.decide_gpt_recommendation,
                    ),
                    availableSections,
                },
                now,
            ),
        [
            activeSosIncidents,
            approvals,
            assets,
            availableSections,
            capabilities,
            fuelRequests,
            gptRecommendations,
            now,
            todayJobs,
        ],
    );
    const fleet = useMemo(
        () => summarizeFleet(assets, assetsTotal, now),
        [assets, assetsTotal, now],
    );
    const schedule = useMemo(
        () =>
            todayJobs
                ? summarizeSchedule(partitionTodayJobs(todayJobs, now).dated)
                : null,
        [todayJobs, now],
    );

    const loadingNote =
        today.status === 'loading'
            ? "Checking today's dispatches for missing crew and overlaps…"
            : today.status === 'error'
              ? "Today's dispatches could not be checked, so missing crew and overlaps may be absent."
              : null;

    return (
        <div className="grid gap-4 p-4 md:p-6 xl:h-[calc(100dvh-4rem)] xl:grid-cols-[minmax(0,1fr)_25rem] xl:overflow-hidden">
            <DoNowList
                items={doNow}
                loadingNote={loadingNote}
                onNavigate={onNavigate}
                className="xl:min-h-0"
            />
            <div className="min-h-0 space-y-4 xl:overflow-y-auto">
                <TodayAgenda
                    today={today}
                    now={now}
                    canOpenDispatch={availableSections.includes('dispatch')}
                    onOpenSchedule={() =>
                        onNavigate('dispatch', { dispatch_view: 'schedule' })
                    }
                />
                <ReadinessPanel
                    fleet={fleet}
                    schedule={schedule}
                    locations={locations}
                    canOpenAssets={availableSections.includes('assets')}
                    onOpenMap={() =>
                        onNavigate('assets', { asset_view: 'map' })
                    }
                />
            </div>
        </div>
    );
}
