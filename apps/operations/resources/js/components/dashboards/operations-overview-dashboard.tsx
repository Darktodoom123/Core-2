import { usePage } from '@inertiajs/react';
import { AdminToday } from '@/components/dashboards/today/admin-today';
import { ManagerToday } from '@/components/dashboards/today/manager-today';
import type {
    ApprovalViewModel,
    AssetViewModel,
    ClientViewModel,
    DispatchJobViewModel,
    FuelRequestViewModel,
    GptRecommendationViewModel,
    CrewStandingViewModel,
    HandledTodayItemViewModel,
    LocationUpdateViewModel,
    ScopeRefreshState,
    ServiceRequestViewModel,
    SosIncidentViewModel,
    WorkspaceCapabilities,
    WorkspaceSection,
    WorkspaceUserViewModel,
} from '@/types/workspace';

export interface OperationsOverviewDashboardProps {
    jobs: DispatchJobViewModel[];
    clients?: ClientViewModel[];
    serviceRequests?: ServiceRequestViewModel[];
    assets: AssetViewModel[];
    fuelRequests: FuelRequestViewModel[];
    /** Every unreviewed flagged refuel, not only those among `fuelRequests`. */
    flaggedRefuels?: number;
    locations: LocationUpdateViewModel[];
    activeSosIncidents?: SosIncidentViewModel[];
    approvals: ApprovalViewModel[];
    users?: WorkspaceUserViewModel[];
    gptRecommendations?: GptRecommendationViewModel[];
    handledToday?: HandledTodayItemViewModel[];
    crewStanding?: CrewStandingViewModel | null;
    /** Every unit that can't go out, not only the loaded ones. */
    heldUnitTotal?: number;
    capabilities: WorkspaceCapabilities;
    availableSections: WorkspaceSection[];
    /** Full count of visible assets; `assets` may be a bounded sample. */
    assetsTotal?: number;
    refresh?: ScopeRefreshState;
    /** Workspace-level refresh state, used for the data freshness line. */
    workspaceRefresh?: ScopeRefreshState;
    realtimeConnected?: boolean;
    /** Reports how many decisions need the manager, for the header ("4 need you"). */
    onNeedCountChange?: (count: number) => void;
    onSectionChange: (
        section: WorkspaceSection,
        options?: {
            serviceRequestId?: number;
            tab?: string;
            params?: Record<string, string>;
        },
    ) => void;
}

export function OperationsOverviewDashboard(
    props: OperationsOverviewDashboardProps,
) {
    const { auth } = usePage<{
        auth?: {
            user?: { id: number; name: string };
            role?: string;
            role_label?: string;
            prototype_role?: string;
        };
    }>().props;

    const canonicalRole = auth?.role ?? 'operations_manager';
    const onNavigate = (
        section: WorkspaceSection,
        params?: Record<string, string>,
    ) => props.onSectionChange(section, params ? { params } : undefined);

    // Today (Design.md, "Web redesign v2"): administrators get the platform
    // view; operations managers and other office roles the operations view.
    if (canonicalRole === 'system_administrator') {
        return (
            <AdminToday
                users={props.users}
                activeSosIncidents={props.activeSosIncidents}
                availableSections={props.availableSections}
                realtimeConnected={props.realtimeConnected}
                onNavigate={onNavigate}
            />
        );
    }

    return (
        <ManagerToday
            assets={props.assets}
            assetsTotal={props.assetsTotal}
            fuelRequests={props.fuelRequests}
            flaggedRefuels={props.flaggedRefuels}
            locations={props.locations}
            activeSosIncidents={props.activeSosIncidents}
            approvals={props.approvals}
            gptRecommendations={props.gptRecommendations}
            handledToday={props.handledToday}
            crewStanding={props.crewStanding}
            heldUnitTotal={props.heldUnitTotal}
            capabilities={props.capabilities}
            availableSections={props.availableSections}
            workspaceRefresh={props.workspaceRefresh}
            onNavigate={onNavigate}
            onNeedCountChange={props.onNeedCountChange}
        />
    );
}
