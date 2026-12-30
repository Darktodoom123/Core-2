import type {
    AssetPaginationMeta,
    AssetStatusValue,
    AssetViewModel,
    LocationUpdateViewModel,
} from './workspace-assets';
import type {
    ArchivedJobViewModel,
    ClientViewModel,
    DispatchJobViewModel,
    DispatchPriorityValue,
    DispatchResourceUserViewModel,
    OperatorRosterViewModel,
    DispatchStatusValue,
    GptRecommendationViewModel,
    JobReportViewModel,
    RentalDispatchHandoffViewModel,
    ServiceRequestStatusValue,
    ServiceRequestViewModel,
} from './workspace-dispatch';
import type {
    FuelConfigViewModel,
    FuelRequestStatsViewModel,
    FuelRequestStatusValue,
    FuelRequestViewModel,
} from './workspace-fuel';
import type { WorkspaceUserViewModel } from './workspace-personnel';
import type {
    CraneTypeKey,
    ProjectPlanningViewModel,
} from './workspace-planning';
import type {
    SosEscalationContactSummary,
    SosIncidentViewModel,
} from './workspace-sos';

export type ApprovalStatusValue = 'pending' | 'approved' | 'rejected';

export type ReportExportStatusValue =
    'queued' | 'processing' | 'completed' | 'failed' | 'expired';

export type CanonicalStatusValue =
    | DispatchStatusValue
    | DispatchPriorityValue
    | ServiceRequestStatusValue
    | FuelRequestStatusValue
    | AssetStatusValue
    | ApprovalStatusValue
    | ReportExportStatusValue;

export interface DispatchNeedsActionBadge {
    total: number;
    incoming: number;
    declined: number;
    delayed: number;
    ready_to_send?: number;
    plan_missing?: number;
}

export interface StatusViewModel<TValue extends string> {
    value: TValue;
    label: string;
}

export interface ApprovalViewModel {
    id: number;
    kind: string;
    status: StatusViewModel<ApprovalStatusValue>;
    subject: {
        id: number;
        reference: string;
        title: string | null;
        site: string | null;
        site_notes: string | null;
        scheduled_start: string | null;
        scheduled_end: string | null;
        priority: StatusViewModel<DispatchPriorityValue> | null;
        status: StatusViewModel<DispatchStatusValue> | null;
        version: number | null;
    };
    requester: {
        id: number;
        name: string;
    };
    requested_changes: {
        personnel: Array<{
            id: number;
            name: string;
            assignment_type: string;
        }>;
        assets: Array<{
            id: number;
            code: string;
            name: string;
            assignment_type: string;
        }>;
        ended_personnel: Array<{
            id: number;
            name: string;
            assignment_type: string;
        }>;
        ended_assets: Array<{
            id: number;
            code: string;
            name: string;
            assignment_type: string;
        }>;
        /** Crane certificate mismatches the requester said they checked. */
        crane_type_confirmations?: Array<{
            user_id: number;
            name: string;
            crane_type: CraneTypeKey;
            certificate_names: string[];
        }>;
    };
    requested_version?: number | null;
    is_version_stale?: boolean;
    can_decide: boolean;
    can_withdraw?: boolean;
    decision_blocker: string | null;
    created_at: string | null;
}

export interface AuditEventViewModel {
    id: number;
    action: string;
    actor: {
        id: number;
        name: string;
    } | null;
    occurred_at: string | null;
    reason: string | null;
    subject_type?: string | null;
    subject_id?: number | string | null;
    /** The dispatch reference when the record is a dispatch. */
    subject_reference?: string | null;
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
    ip_address?: string | null;
    request_id?: string | null;
}

export interface AttachmentViewModel {
    id: number;
    kind: string;
    original_filename: string;
    mime_type: string;
    size_bytes: number;
    checksum_sha256: string;
    download_url: string;
}

export interface NotificationViewModel {
    id: string;
    type: string;
    status: string;
    data: Record<string, unknown>;
    read_at: string | null;
    created_at: string | null;
    dispatch_job: {
        id: number;
        reference: string;
        title: string;
    } | null;
}

export interface ReportExportViewModel {
    id: string;
    export_type: StatusViewModel<string>;
    format: string;
    status: StatusViewModel<
        'queued' | 'processing' | 'completed' | 'failed' | 'expired'
    >;
    filters: Record<string, unknown> | null;
    /** The days the file covers, in words. */
    period_label?: string;
    file_size_bytes: number | null;
    row_count: number | null;
    error_message: string | null;
    expires_at: string | null;
    created_at: string | null;
    completed_at: string | null;
    is_downloadable: boolean;
    can_download: boolean;
    is_expired: boolean;
    download_url: string | null;
    can_retry?: boolean;
    retry_url: string | null;
}

export type WorkspaceSection =
    | 'overview'
    | 'dispatch'
    | 'assign'
    | 'assets'
    | 'fuel'
    | 'tracking'
    | 'approvals'
    | 'reports'
    | 'notifications'
    | 'archive'
    | 'gpt-recommendations'
    | 'users'
    | 'audit'
    | 'sos';

export type WorkspaceNavigationGroup =
    'operations' | 'records' | 'administration';

export interface WorkspaceNavigationItem {
    /** The workspace section this item opens. Several items can share one. */
    id: WorkspaceSection;
    /** Unique per item, e.g. `fleet` and `equipment` both open `assets`. */
    key?: string;
    label: string;
    /** Sidebar group; null or absent is the ungrouped top block. */
    group?: WorkspaceNavigationGroup | null;
    /** Query parameters that pick the item's view within its section. */
    params?: Record<string, string>;
}

export interface WorkspaceCapabilities {
    create_dispatch: boolean;
    convert_service_request: boolean;
    create_rental_dispatch: boolean;
    view_tracking: boolean;
    forward_fuel: boolean;
    approve_fuel: boolean;
    verify_fuel: boolean;
    record_proxy_fuel?: boolean;
    decide_approval: boolean;
    update_asset_status: boolean;
    safety_lockdown_asset: boolean;
    release_unit_link?: boolean;
    cancel_rental?: boolean;
    inspect_asset: boolean;
    maintain_asset: boolean;
    request_gpt_assistance: boolean;
    view_gpt_governance?: boolean;
    proactive_gpt_assistance?: boolean;
    blocker_resolution_enabled?: boolean;
    edit_project_plan?: boolean;
    decide_gpt_recommendation: boolean;
    retry_gpt_recommendation: boolean;
    attachment_policy: {
        owner_type: 'job_report';
        max_bytes: number;
        max_count: number;
        accepted_mime_types: string[];
    };
    view_asset_reports: boolean;
    view_fuel_summary?: boolean;
    view_dispatch_report?: boolean;
    view_operator_report?: boolean;
    export_reports: boolean;
    manage_notifications: boolean;
    view_archive: boolean;
    restore_dispatch: boolean;
    view_sos: boolean;
    respond_sos: boolean;
    configure_sos?: boolean;
    manage_users?: boolean;
    view_audit?: boolean;
}

export interface WorkspaceFreshness {
    refreshed_at: string;
    stale_after_seconds: number;
    tracking?: WorkspaceTrackingFreshness;
}

export type RefreshScope = 'workspace' | 'tracking';

export type RefreshMode = 'initial' | 'realtime' | 'polling' | 'manual';

export type RefreshStatus = 'idle' | 'refreshing' | 'succeeded' | 'failed';

export interface WorkspaceScopeFreshness {
    refreshed_at: string;
    stale_after_seconds: number;
}

export interface WorkspaceTrackingFreshness extends WorkspaceScopeFreshness {
    /** False when the Tracking service could not answer; positions are withheld, not stale. */
    service_available?: boolean;
    latest_received_at: string | null;
    current_user: {
        sharing_enabled: boolean | null;
        captured_at: string | null;
        received_at: string | null;
    } | null;
}

export interface ScopeRefreshState extends WorkspaceScopeFreshness {
    status: RefreshStatus;
    mode: RefreshMode;
    last_attempt_at: string | null;
    last_success_at: string | null;
    error: string | null;
}

export interface WorkspaceRefreshState {
    workspace: ScopeRefreshState;
    tracking: ScopeRefreshState;
}

export interface NotificationCategoryCounts {
    safety: number;
    dispatch: number;
    fuel: number;
    system: number;
}

/** A person just taken off a job whose shift still runs (BR-HOS-007). */
export interface OpenShiftNotice {
    user_id: number;
    name: string;
    /** Their hours in Reports; null for someone without that report. */
    hours_url: string | null;
    /** Whether this user may close the shift there. */
    can_close: boolean;
}

export interface WorkspaceFlash {
    tone: 'success' | 'error' | 'warning' | 'info';
    message: string;
    /** Set by the server on every delivery. */
    id?: string;
    /** Only after a replacement, and only when a shift is really open. */
    open_shifts?: OpenShiftNotice[];
    /** The file just asked for, new or already being made. */
    report_export_id?: string;
}

export interface PaginationMeta {
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
    /** A row shown because it is open, though the filtered total does not count it. */
    kept_open_id?: number;
    from?: number | null;
    to?: number | null;
}

export interface HandledTodayItemViewModel {
    id: number;
    action: string;
    label: string;
    subject_type: string | null;
    subject_id: number | string | null;
    summary: string;
    occurred_at: string | null;
}

/** Operators nobody can put on a job, by the server's Assign rule. */
export interface CrewStandingViewModel {
    total: number;
    held: Array<{
        id: number;
        name: string;
        state: 'blocked' | 'unavailable';
        reason: string | null;
    }>;
}

export interface WorkspacePageProps {
    jobs?: DispatchJobViewModel[];
    clients?: ClientViewModel[];
    serviceRequests?: ServiceRequestViewModel[];
    rentalHandoffs?: RentalDispatchHandoffViewModel[];
    incoming_total?: number;
    dispatch_desk_counts?: {
        in_progress: number;
        needs_attention: number;
        /** Every date: drafts and scheduled work without crew or equipment. */
        needs_assignment?: number;
    };
    assets?: AssetViewModel[];
    assets_total?: number;
    assets_pagination?: AssetPaginationMeta | null;
    selectedAsset?: AssetViewModel | null;
    fuelRequests?: FuelRequestViewModel[];
    fuelRequests_total?: number;
    fuelRequests_stats?: FuelRequestStatsViewModel;
    fuelRequests_pagination?: PaginationMeta;
    fuel_config?: FuelConfigViewModel;
    locations?: LocationUpdateViewModel[];
    approvals?: ApprovalViewModel[];
    users?: WorkspaceUserViewModel[];
    dispatchResourceUsers?: DispatchResourceUserViewModel[];
    /** Assign's Operator roster; null without permission to see it. */
    operators?: OperatorRosterViewModel | null;
    auditEvents?: AuditEventViewModel[];
    gptRecommendations?: GptRecommendationViewModel[];
    gptRecommendationHistory_pagination?: PaginationMeta;
    gptSelectedRecommendation?: GptRecommendationViewModel | null;
    handledToday?: HandledTodayItemViewModel[];
    crewStanding?: CrewStandingViewModel | null;
    jobReports?: JobReportViewModel[];
    jobReports_total?: number;
    jobReports_pagination?: PaginationMeta;
    reportExports?: ReportExportViewModel[];
    notifications?: NotificationViewModel[];
    notifications_total?: number;
    notifications_has_more?: boolean;
    notifications_category_counts?: NotificationCategoryCounts;
    archivedJobs?: ArchivedJobViewModel[];
    archivedJobs_total?: number;
    archivedJobs_pagination?: PaginationMeta;
    navigation: WorkspaceNavigationItem[];
    initial_section: WorkspaceSection | null;
    projectPlanning?: ProjectPlanningViewModel | null;
    capabilities: WorkspaceCapabilities;
    workspace: WorkspaceFreshness;
    badges?: {
        jobs: number;
        pending_approvals: number;
        /** Work waiting on the Dispatch page; `total` counts each job once. */
        dispatch_needs_action?: DispatchNeedsActionBadge;
        unread_notifications: number;
        blocking_assets: number;
        blocking_assets_by_scope?: Record<string, number>;
        pending_fuel?: number;
        active_sos?: number;
    };
    activeSosIncidents: SosIncidentViewModel[];
    sosHistory?: SosIncidentViewModel[];
    sosEmergencyContacts?: SosEscalationContactSummary[];
}
