import type { DispatchExecutionDelayViewModel } from './workspace-dispatch';
import type { PaginationMeta, StatusViewModel } from './workspace-shell';

export type AssetStatusValue =
    | 'available'
    | 'assigned'
    | 'in_transit'
    | 'on_site'
    | 'maintenance'
    | 'out_of_service'
    | 'working'
    | 'under_inspection'
    | 'under_maintenance'
    | 'awaiting_parts'
    | 'ready_for_service'
    | 'unavailable';

export type InspectionTypeValue =
    | 'pre_operation'
    | 'post_operation'
    | 'maintenance'
    | 'safety'
    | 'post_repair';

export type InspectionResultValue = 'passed' | 'failed' | 'conditional';

/** One checklist answer from the phone API. */
export interface InspectionChecklistItem {
    id?: string | number | null;
    label?: string | null;
    status?: string | null;
}

export interface InspectionViewModel {
    id: number;
    type: InspectionTypeValue;
    result: InspectionResultValue;
    /** Ticks by item from the web form, or a list of answers from the phone. */
    checklist: Record<string, boolean> | InspectionChecklistItem[];
    findings: string | null;
    completed_at: string | null;
    /** Who recorded the inspection, when known. */
    technician_name?: string | null;
}

/** An open blocking order whose repair a post-repair inspection must confirm. */
export interface RepairedOrderViewModel {
    id: number;
    defect: string;
}

export interface MaintenanceWorkOrderViewModel {
    id: number;
    defect: string;
    status: string;
    created_at?: string | null;
    dispatch_blocking: boolean;
    scheduled_at: string | null;
    next_due_at: string | null;
    completed_at?: string | null;
    /** When the server first heard of the repair; the finish time comes from the client. */
    repair_recorded_at?: string | null;
    work_performed: string[];
    parts: string[];
    released_at: string | null;
    remarks: string | null;
    technician_name?: string | null;
    /** Who released the unit back to service. */
    release_verified_by_name?: string | null;
    /** Set only when released by managerial override (BR-AST-005). */
    release_override_reason?: string | null;
}

export type TelemetryFreshnessStatus =
    'fresh' | 'delayed' | 'stale' | 'offline';

export interface OperatorBindingViewModel {
    id: number;
    name: string;
    avatar?: string | null;
    avatar_url?: string | null;
    shift_started_at: string | null;
    shift_duration_minutes?: number;
    hours_elapsed: number;
    telemetry_status: TelemetryFreshnessStatus;
    current_duty_status?: HosDutyStatusValue | null;
    current_duty_status_label?: string | null;
    current_duty_started_at?: string | null;
    last_accepted_duty_at?: string | null;
}

export type HosDutyStatusValue =
    'operating' | 'driving' | 'standby' | 'on_break' | 'off_duty' | string;

export type FatigueStatusValue =
    'normal' | 'warning' | 'critical' | 'violation';

export interface EquipmentHosViewModel {
    operator_id?: number | null;
    duty_status: HosDutyStatusValue;
    duty_status_label: string;
    hours_elapsed: number;
    shift_active?: boolean;
    shift_status?: string | null;
    started_at?: string | null;
    current_duty_started_at?: string | null;
    last_accepted_duty_at?: string | null;
    server_time?: string | null;
    shift_elapsed_minutes?: number | null;
    operating_minutes?: number | null;
    driving_minutes?: number | null;
    standby_minutes?: number | null;
    break_minutes?: number | null;
    daily_operating_hours?: number | null;
    limit_counter_minutes?: number | null;
    limit_counter_label?: string | null;
    limit_warning_minutes?: number;
    limit_cap_minutes?: number;
    fatigue_status: FatigueStatusValue;
    dole_warning: boolean;
    dole_limit_reached?: boolean;
    drive_remaining_minutes?: number;
    shift_window_remaining_minutes?: number;
    break_countdown_minutes?: number;
    active_demurrage?: boolean;
    duty_history?: Array<{
        id: number;
        previous_duty_status?: HosDutyStatusValue | null;
        previous_duty_status_label?: string | null;
        new_duty_status: HosDutyStatusValue;
        new_duty_status_label?: string | null;
        duty_status?: HosDutyStatusValue;
        duty_status_label?: string | null;
        started_at?: string | null;
        ended_at?: string | null;
        occurred_at?: string | null;
        accepted_at?: string | null;
        duration_minutes?: number | null;
        operational_asset_id?: number | null;
        dispatch_job_id?: number | null;
        equipment_code?: string | null;
        equipment_name?: string | null;
        latitude?: number | string | null;
        longitude?: number | string | null;
        accuracy_metres?: number | string | null;
        location_observed_at?: string | null;
        location_source?: string | null;
        location_freshness?: 'fresh' | 'last_known' | 'unavailable' | string;
        location_label?: string | null;
        location_name?: string | null;
        remarks?: string | null;
    }>;
    equipment_usage?: {
        policy_applied: boolean;
        policy_key?: string | null;
        allowed_duty_statuses?: string[];
        estimated_minutes?: number | null;
        estimated_hours?: number | null;
        source?: string | null;
        operating_minutes?: number | null;
        driving_minutes?: number | null;
        standby_minutes?: number | null;
        break_minutes?: number | null;
    } | null;
}

export type DvirOverallStatusValue =
    | 'passed'
    | 'defect_flagged'
    | 'critical_defect'
    | 'pending_inspection'
    | string;

export interface DvirPhotoViewModel {
    id: number;
    angle: string;
    url: string;
    file_name: string;
    file_size_bytes?: number;
    is_defect_photo?: boolean;
    defect_notes?: string | null;
    sha256_checksum?: string | null;
    uploaded_at?: string | null;
}

export interface DvirInspectionDefectViewModel {
    id: number;
    category: string;
    label: string;
    status: string;
    notes?: string | null;
}

export interface DvirInspectionViewModel {
    id: number;
    reference: string;
    inspection_type?: 'pre_trip' | 'post_trip' | string;
    type: 'pre_trip' | 'post_trip' | string;
    status: DvirOverallStatusValue;
    has_defects: boolean;
    critical_defects_count: number;
    completed_at: string | null;
    received_at?: string | null;
    inspector_name?: string | null;
    starting_odometer_km?: number | null;
    ending_odometer_km?: number | null;
    engine_hours?: number | null;
    remarks?: string | null;
    signature_captured?: boolean;
    photos: DvirPhotoViewModel[];
    defects?: DvirInspectionDefectViewModel[];
}

export interface DvirInspectionSummaryViewModel {
    id: number;
    inspection_type?: 'pre_trip' | 'post_trip' | string;
    type: 'pre_trip' | 'post_trip' | string;
    status: DvirOverallStatusValue;
    has_defects: boolean;
    critical_defects_count: number;
    completed_at: string | null;
    received_at?: string | null;
    inspector_name?: string | null;
    photos: DvirPhotoViewModel[];
}

export interface AssetLockoutViewModel {
    is_locked_out: boolean;
    is_unavailable?: boolean;
    lockout_reason: string | null;
    critical_defects_count: number;
    can_override: boolean;
    blocking_work_order_id?: number | null;
    locked_at?: string | null;
    latest_critical_dvir_id?: number | null;
}

export interface AssetDispatchabilityBlockerViewModel {
    code: 'status' | 'maintenance' | 'inspection' | string;
    label: string;
    detail: string;
    /** Short wording for the one-line readiness answer. */
    reason?: string;
}

export interface AssetDispatchabilityViewModel {
    is_dispatchable: boolean;
    blockers: AssetDispatchabilityBlockerViewModel[];
}

export interface AssetStatusChangeViewModel {
    from_status: AssetStatusValue | string | null;
    to_status: AssetStatusValue | string | null;
    reason: string | null;
    occurred_at: string | null;
    actor: {
        id: number;
        name: string;
    } | null;
}

export interface AssetDispatchOccupancyViewModel {
    state: 'on_job' | 'dispatched' | 'scheduled' | 'tentative';
    label: string;
    open_jobs_count: number;
    job: {
        id: number;
        reference: string;
        title: string | null;
        status: StatusViewModel<string>;
        scheduled_start: string | null;
        scheduled_end: string | null;
    };
}

export interface AssetOpenUnitLinkViewModel {
    id: number;
    user_id: number;
    operator_name: string | null;
    dispatch_job_id: number | null;
    linked_at: string | null;
}

export interface AssetViewModel {
    id: number;
    code: string;
    name: string;
    kind: string;
    subtype: string | null;
    category?:
        | 'tower_cranes'
        | 'mobile_cranes'
        | 'heavy_equipment'
        | 'transport'
        | 'other'
        | string
        | null;
    category_label?: string | null;
    registration_number: string | null;
    serial_number?: string | null;
    purchase_date?: string | null;
    manufacturer: string | null;
    model: string | null;
    rated_capacity: string | number | null;
    capacity_unit: string | null;
    meter_type: string | null;
    meter_value: string | number | null;
    baseline_burn_rate?: string | number | null;
    burn_rate_unit?: string | null;
    location: string | null;
    specifications: Record<string, unknown>;
    status: StatusViewModel<AssetStatusValue>;
    blocking_work_orders_count: number;
    dispatch_occupancy?: AssetDispatchOccupancyViewModel | null;
    is_dispatchable: boolean;
    dispatchability?: AssetDispatchabilityViewModel;
    inspections_count?: number | null;
    dvir_inspections_count?: number | null;
    maintenance_work_orders_count?: number | null;
    documents_count?: number | null;
    permit_compliance?: AssetPermitComplianceViewModel | null;
    latest_status_change?: AssetStatusChangeViewModel | null;
    active_operator?: OperatorBindingViewModel | null;
    open_unit_link?: AssetOpenUnitLinkViewModel | null;
    hos?: EquipmentHosViewModel | null;
    latest_dvir?: DvirInspectionSummaryViewModel | null;
    /** When the newest defective DVIR was completed, even if it is not loaded. */
    latest_defective_dvir_at?: string | null;
    dvir_inspections?: DvirInspectionViewModel[];
    lockout?: AssetLockoutViewModel | null;
    inspections: InspectionViewModel[];
    maintenance_work_orders: MaintenanceWorkOrderViewModel[];
    /** All of them, not only those in the loaded list. */
    repaired_blocking_orders?: RepairedOrderViewModel[];
    documents?: AssetDocumentViewModel[];
    /** The open preventive-maintenance date that counts, from the server. */
    next_pm_due_at?: string | null;
    next_pm_state?: AssetMaintenanceDueState;
}

export type AssetMaintenanceDueState =
    'ok' | 'due_soon' | 'overdue' | 'not_recorded';

export type AssetSnapshotPart = 'next_job' | 'fuel' | 'utilization';

/** `GET /operations/assets/{id}/snapshot`: one unit's next job and this week's use. */
export interface AssetSnapshotViewModel {
    week: { start: string; end: string; label: string };
    next_job: {
        id: number;
        reference: string;
        title: string;
        site: string | null;
        status: StatusViewModel<string>;
        scheduled_start: string | null;
        scheduled_end: string | null;
    } | null;
    fuel: {
        litres: number;
        logs_count: number;
        requested_litres: number;
        burn_rate: number | null;
        baseline_burn_rate: number | null;
        burn_rate_unit: string | null;
        variance_percent: number | null;
        anomalies_count: number;
    } | null;
    utilization: {
        utilized_minutes: number;
        scheduled_minutes: number;
        utilization_percent: number | null;
        utilization_capped: boolean;
        /** The figure before the 100% cap. */
        actual_percent?: number | null;
        measured_until: string;
    } | null;
    /** Parts this user may not see; those are null, not empty. */
    restricted: AssetSnapshotPart[];
}

export interface DefectCauseViewModel {
    category: string;
    label: string;
    defects_count: number;
    critical_count: number;
    assets_count: number;
}

/** `GET /operations/dvir-defect-causes`: field inspection defects by cause. */
export interface DefectCausesViewModel {
    data: DefectCauseViewModel[];
    meta: {
        days: number;
        from: string;
        defects_count: number;
        inspections_count: number;
    };
}

export interface TowerCraneShiftLogViewModel {
    id: number;
    shift_date: string;
    shift_type: string;
    pre_climb_passed: boolean;
    pre_climb_harness_inspected: boolean;
    pre_climb_ladder_cleared: boolean;
    anemometer_verified: boolean;
    operating_hours: number | string | null;
    lift_count: number | null;
    free_slew_engaged: boolean;
    notes: string | null;
    operator: { id: number; name: string } | null;
    dispatch_job: { id: number; reference: string } | null;
}

export interface TowerCraneShiftLogPage {
    data: TowerCraneShiftLogViewModel[];
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
}

export type AssetPermitState = 'valid' | 'expired' | 'revoked' | 'missing';

export interface AssetPermitItemViewModel {
    category: string;
    label: string;
    state: AssetPermitState;
    document_id: number | null;
    expires_at: string | null;
    days_left: number | null;
    blocks_dispatch: boolean;
}

export interface AssetPermitComplianceViewModel {
    state: 'not_required' | 'valid' | 'expiring' | 'missing' | 'expired';
    blocks_dispatch: boolean;
    items: AssetPermitItemViewModel[];
}

export interface AssetDocumentViewModel {
    id: number;
    category: string;
    category_label: string;
    document_type?: string | null;
    title: string;
    document_number?: string | null;
    issuing_authority?: string | null;
    issued_at?: string | null;
    expires_at?: string | null;
    status: string;
    validity_status:
        | 'valid'
        | 'expiring_soon'
        | 'expired'
        | 'revoked'
        | 'superseded'
        | 'permanent'
        | 'no_expiration';
    is_expired: boolean;
    expires_soon: boolean;
    notes?: string | null;
    attachment?: {
        id: number;
        original_filename: string;
        mime_type: string;
        size_bytes: number;
        download_url: string;
    } | null;
}

/**
 * Nearest mapped address for a coordinate, resolved server-side (Stadia,
 * then Photon, then BigDataCloud). `pending` while the lookup runs;
 * `unavailable` when no provider could name the point. Never invented.
 */
export interface PlaceViewModel {
    status: 'resolved' | 'pending' | 'unavailable';
    primary: string | null;
    secondary: string | null;
    provider: string | null;
}

export interface LocationUpdateViewModel {
    id: number;
    user: {
        id: number;
        name: string;
    };
    asset: {
        id: number;
        code: string;
        name: string;
        kind:
            | 'truck'
            | 'vehicle'
            | 'crane'
            | 'mobile_crane'
            | 'tower_crane'
            | 'equipment'
            | string;
        subtype?: string | null;
        category?:
            | 'tower_cranes'
            | 'mobile_cranes'
            | 'heavy_equipment'
            | 'transport'
            | 'other'
            | string
            | null;
        location?: string | null;
        status?: string | null;
        status_label?: string | null;
        cannot_be_dispatched?: boolean;
        /** What an open unit is committed to, in the words the fleet list uses. */
        commitment_label?: string | null;
    } | null;
    job: {
        id: number;
        reference: string;
        title: string;
        site?: string | null;
        /** The unit is at the site: the work there has begun (FR-FLT-006). Not sent with a position. */
        at_site?: boolean;
        latest_delay?: DispatchExecutionDelayViewModel | null;
    } | null;
    latitude: number | null;
    longitude: number | null;
    accuracy_metres: number | null;
    place?: PlaceViewModel | null;
    speed: number | null;
    remarks: string | null;
    source: string;
    sharing_enabled: boolean;
    captured_at: string | null;
    received_at: string | null;
    freshness_status: TelemetryFreshnessStatus;
    freshness_label?: string;
    is_assigned?: boolean;
    assignment_status?: 'assigned' | 'unassigned';
    recorded_location?: string | null;
    has_gps_report?: boolean;
    reported_via_phone?: boolean;
}

/** Whole-list counts from the server, never one page of it. */
export interface AssetCounts {
    listed: number;
    total: number;
    needs_attention: number;
    register_total: number;
    register_needs_attention: number;
    scopes: Record<'all' | 'fleet' | 'equipment', number>;
    by_category: Record<string, number>;
    exceptions: Record<string, number>;
}

export interface AssetPaginationMeta extends PaginationMeta {
    counts?: AssetCounts | null;
    /** True when the loaded list is a filtered or later page of the register. */
    filtered?: boolean;
}
