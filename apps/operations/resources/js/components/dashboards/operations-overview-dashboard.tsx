import { usePage } from '@inertiajs/react';
import { SystemAdminDashboard } from '@/components/dashboards/admin/admin-dashboard';
import { OperationsManagerDashboard } from '@/components/dashboards/manager/manager-dashboard';
import type {
    ApprovalViewModel,
    AssetViewModel,
    ClientViewModel,
    DispatchJobViewModel,
    FuelRequestViewModel,
    GptRecommendationViewModel,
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
    locations: LocationUpdateViewModel[];
    activeSosIncidents?: SosIncidentViewModel[];
    approvals: ApprovalViewModel[];
    users?: WorkspaceUserViewModel[];
    gptRecommendations?: GptRecommendationViewModel[];
    capabilities: WorkspaceCapabilities;
    availableSections: WorkspaceSection[];
    /** Full count of visible assets; `assets` may be a bounded sample. */
    assetsTotal?: number;
    refresh?: ScopeRefreshState;
    /** Workspace-level refresh state, used for the data freshness line. */
    workspaceRefresh?: ScopeRefreshState;
    realtimeConnected?: boolean;
    onSectionChange: (
        section: WorkspaceSection,
        options?: { serviceRequestId?: number; tab?: string },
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

    if (canonicalRole === 'system_administrator') {
        return (
            <div className="workspace-width-contained p-4 md:p-6">
                <SystemAdminDashboard {...props} />
            </div>
        );
    }

    // Operations managers and other office roles share the manager view;
    // it renders its own heading, freshness state, and action queue.
    return (
        <div className="workspace-width-contained p-4 md:p-6">
            <OperationsManagerDashboard {...props} />
        </div>
    );
}
