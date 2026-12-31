import type {
    ApprovalViewModel,
    AssetViewModel,
    FuelRequestViewModel,
    SosIncidentViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

/* =========================================================================
   Manager action & exception queue
   ========================================================================= */

export type QueueCategory = 'emergency' | 'safety' | 'approvals' | 'fuel';
export type QueueFilter = 'all' | QueueCategory;
export type QueueGroup = 'act_now' | 'decision';

interface QueueItemBase {
    key: string;
    category: QueueCategory;
    group: QueueGroup;
    title: string;
    detail: string;
    subject: string;
    subjectDetail: string | null;
    /** When the wait for this decision started. */
    since: string | null;
    sinceLabel: string;
}

export type ManagerQueueItem =
    | (QueueItemBase & { kind: 'sos'; incident: SosIncidentViewModel })
    | (QueueItemBase & { kind: 'blocked_asset'; asset: AssetViewModel })
    | (QueueItemBase & { kind: 'approval'; approval: ApprovalViewModel })
    | (QueueItemBase & {
          kind: 'fuel_request';
          request: FuelRequestViewModel;
          nextStep: string;
      })
    | (QueueItemBase & { kind: 'fuel_anomalies'; count: number });

export interface ManagerQueueInput {
    activeSosIncidents: SosIncidentViewModel[];
    assets: AssetViewModel[];
    approvals: ApprovalViewModel[];
    fuelRequests: FuelRequestViewModel[];
    /** The server's count of unreviewed flagged refuels, when it was sent. */
    flaggedRefuels?: number;
    capabilities: WorkspaceCapabilities;
}

export interface AuthorizationSummary {
    total: number;
    approvals: number;
    fuelRequests: number;
    oldestWaitingSince: string | null;
}

export interface SafetySummary {
    total: number;
    openSos: number;
    /** Open incidents nobody has acknowledged yet (active or escalated). */
    unacknowledged: number;
    blockedUnits: number;
    /** Soonest escalation among unacknowledged, not-yet-escalated incidents. */
    nextEscalationAt: string | null;
    escalatedCount: number;
}

/* =========================================================================
   Fleet readiness & breakdown
   ========================================================================= */

export type FleetBucket =
    'available' | 'on_job' | 'maintenance' | 'blocked' | 'not_cleared';

export interface FleetCategorySummary {
    value: string;
    label: string;
    total: number;
    inService: number;
    available: number;
}

export interface FleetSummary {
    loaded: number;
    total: number;
    partial: boolean;
    counts: Record<FleetBucket, number>;
    inService: number;
    readinessPercent: number | null;
    categories: FleetCategorySummary[];
    dvirsToday: number;
    hosWarnings: number;
}

/* =========================================================================
   Today's dispatch schedule
   ========================================================================= */

export type ScheduleState =
    'in_progress' | 'scheduled' | 'awaiting_approval' | 'needs_resources';

export type ScheduleSourceFilter = 'all' | 'service' | 'rental' | 'manual';

export interface JobInterval {
    start: Date;
    end: Date;
}

export interface ScheduleSummary {
    total: number;
    counts: Record<ScheduleState, number>;
}

export interface TimelineWindow {
    start: Date;
    end: Date;
    hours: number[];
}

export interface TimelineBar {
    leftPercent: number;
    widthPercent: number;
    startsBeforeWindow: boolean;
    endsAfterWindow: boolean;
}
