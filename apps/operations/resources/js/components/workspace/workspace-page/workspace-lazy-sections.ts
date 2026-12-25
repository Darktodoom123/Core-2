import { lazy } from 'react';

export const OperationsOverviewDashboard = lazy(() =>
    import('@/components/dashboards/operations-overview-dashboard').then(
        (m) => ({ default: m.OperationsOverviewDashboard }),
    ),
);
export const SosResponseQueue = lazy(() =>
    import('@/components/sos/sos-response-queue').then((m) => ({
        default: m.SosResponseQueue,
    })),
);
export const AssignWorkspace = lazy(() =>
    import('@/components/workspace/assign/assign-workspace').then((m) => ({
        default: m.AssignWorkspace,
    })),
);
export const DispatchWorkspaceEntry = lazy(() =>
    import('@/components/workspace/dispatch-workspace-entry').then((m) => ({
        default: m.DispatchWorkspaceEntry,
    })),
);
export const FleetSurface = lazy(() =>
    import('@/components/workspace/fleet').then((m) => ({
        default: m.FleetSurface,
    })),
);
export const FuelSurface = lazy(() =>
    import('@/components/workspace/fuel').then((m) => ({
        default: m.FuelSurface,
    })),
);
export const ApprovalsSurface = lazy(() =>
    import('@/components/approvals').then((m) => ({
        default: m.ApprovalsSurface,
    })),
);
export const ReportsSurface = lazy(() =>
    import('@/components/workspace/reports-workspace-section').then((m) => ({
        default: m.ReportsSurface,
    })),
);
export const NotificationsSurface = lazy(() =>
    import('@/components/workspace/notifications-workspace-section').then(
        (m) => ({ default: m.NotificationsSurface }),
    ),
);
export const ArchiveSurface = lazy(() =>
    import('@/components/workspace/archive-workspace-section').then((m) => ({
        default: m.ArchiveSurface,
    })),
);
export const GptRecommendationsSurface = lazy(() =>
    import('@/components/workspace/gpt-workspace-section').then((m) => ({
        default: m.GptRecommendationsSurface,
    })),
);
export const UserManagementWorkspaceSection = lazy(() =>
    import('@/components/workspace/personnel/user-management-workspace-section').then(
        (m) => ({ default: m.UserManagementWorkspaceSection }),
    ),
);
export const AuditSurface = lazy(() =>
    import('@/components/workspace/audit/audit-surface').then((m) => ({
        default: m.AuditSurface,
    })),
);
