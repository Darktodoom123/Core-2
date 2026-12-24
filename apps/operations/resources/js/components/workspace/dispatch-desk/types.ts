import type { ReactNode } from 'react';
import type {
    ApprovalViewModel,
    AssetViewModel,
    ClientViewModel,
    DispatchJobViewModel,
    DispatchResourceUserViewModel,
    GptRecommendationViewModel,
    RentalDispatchHandoffViewModel,
    ServiceRequestViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

export type DispatchDeskView =
    'incoming' | 'schedule' | 'in-progress' | 'history';

export type DispatchDeskMode = 'list' | 'calendar' | 'resources';

export type DispatchDeskPeriod = 'day' | 'week' | 'month';

export type DispatchSourceFilter =
    'all' | 'service_request' | 'rental_reservation' | 'manual';

export type DispatchProgressStage =
    'dispatched' | 'en_route' | 'arrived' | 'working';

export type DispatchHistoryOutcome = 'all' | 'completed' | 'cancelled';

export interface DispatchDeskProps {
    jobs: DispatchJobViewModel[];
    clients: ClientViewModel[];
    serviceRequests: ServiceRequestViewModel[];
    rentalHandoffs: RentalDispatchHandoffViewModel[];
    incomingTotal?: number;
    deskCounts?: {
        in_progress: number;
        needs_attention: number;
    };
    assets?: AssetViewModel[];
    approvals?: ApprovalViewModel[];
    users?: DispatchResourceUserViewModel[];
    gptRecommendations?: GptRecommendationViewModel[];
    capabilities: WorkspaceCapabilities;
    canCreate: boolean;
    headerCreateHandled?: boolean;
    refreshing: boolean;
    initialServiceRequestId?: number | null;
    pendingViewSwitch?: DispatchDeskView | null;
    onConsumePendingViewSwitch?: () => void;
    onDetailOpenChange?: (open: boolean) => void;
    resourceCoverage?: ReactNode;
}

export interface DispatchDeskUrlState {
    page: number;
    view: DispatchDeskView;
    mode: DispatchDeskMode;
    period: DispatchDeskPeriod;
    date: string;
    query: string;
    source: DispatchSourceFilter;
    attentionOnly: boolean;
    delayedOnly: boolean;
    stage: DispatchProgressStage | null;
    outcome: DispatchHistoryOutcome;
    needsAssignmentOnly: boolean;
    selectedJobId: number | null;
    showIntake: boolean;
    intakeMode: 'service' | 'rental' | 'manual' | null;
}
