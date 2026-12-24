export type DispatchStatusValue =
    | 'draft'
    | 'pending_approval'
    | 'scheduled'
    | 'dispatched'
    | 'accepted'
    | 'en_route'
    | 'arrived'
    | 'working'
    | 'completed'
    | 'cancelled';

export type DispatchPriorityValue = 'routine' | 'priority' | 'emergency';

export type ServiceRequestStatusValue = 'submitted' | 'dispatching';

export type FuelRequestStatusValue =
    | 'submitted'
    | 'forwarded'
    | 'approved'
    | 'rejected'
    | 'verified'
    | 'logged'
    | 'withdrawn'
    | 'cancelled';

export type FuelSourceValue =
    'petron_partner' | 'on_site_bowser' | 'other_retail';

export interface FuelSourceViewModel {
    value: FuelSourceValue;
    label: string;
    short_label: string;
}

export interface FuelStationPresetViewModel {
    code: string;
    name: string;
}

export interface FuelConfigViewModel {
    partner: {
        key: string;
        name: string;
    };
    fuel_sources: FuelSourceViewModel[];
    stations: {
        petron_partner: FuelStationPresetViewModel[];
        on_site_bowser: FuelStationPresetViewModel[];
    };
    po_validity: {
        default_hours: number;
        min_hours: number;
        max_hours: number;
    };
}

export type FuelReceiptStateValue =
    | 'receipt_attached'
    | 'exception_pending_review'
    | 'exception_reviewed'
    | 'receipt_pruned'
    | 'not_required'
    | 'missing';

export type FuelUrgencyValue = 'normal' | 'urgent' | 'critical';

export type FuelNoReceiptReasonValue =
    'on_site_bowser' | 'vendor_no_receipt' | 'receipt_lost' | 'other';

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

export type ApprovalStatusValue = 'pending' | 'approved' | 'rejected';

export type SosIncidentCategoryValue =
    | 'unclassified'
    | 'vehicular_accident'
    | 'site_accident'
    | 'critical_asset_malfunction'
    | 'other_immediate_danger';

export type SosIncidentStatusValue =
    'active' | 'escalated' | 'acknowledged' | 'resolved' | 'cancelled';

export type SosLocationFreshness = 'fresh' | 'delayed' | 'stale' | 'offline';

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

export interface StatusViewModel<TValue extends string> {
    value: TValue;
    label: string;
}

export interface DispatchAssignmentViewModel {
    id: number;
    user_id: number;
    name: string;
    type: string;
    response_status: StatusViewModel<'pending' | 'accepted' | 'rejected'>;
    responded_at: string | null;
    response_reason: string | null;
    credential?: {
        label: string;
        status: string;
        expires_at: string | null;
    } | null;
}

export interface DispatchAssetAssignmentViewModel {
    id: number;
    operational_asset_id: number;
    code: string;
    name: string;
    type: string;
    kind?: string;
    subtype?: string | null;
    capacity?: string | null;
    site_latitude?: number | null;
    site_longitude?: number | null;
    jib_length_meters?: number | null;
}

export interface PlannedCraneSlotViewModel {
    slot_key: string;
    name: string;
    required_type?: string | null;
    jib_radius_meters: number;
    site_latitude?: number | null;
    site_longitude?: number | null;
}

export type DispatchSourceType =
    'direct' | 'service_request' | 'rental_reservation' | 'manual';

export interface RentalItemContext {
    id: number;
    name: string;
    quantity: number;
    condition_notes?: string | null;
    /** "Operator" when the unit goes out with one; null when none. */
    operator?: string | null;
}

export interface DispatchSourceViewModel {
    id?: number;
    type: DispatchSourceType;
    label: string;
    reference: string | null;
    status: StatusViewModel<string> | null;
    fulfillment_mode: string | null;
    location: string | null;
    can_cancel?: boolean;
    can_create_another_dispatch?: boolean;
    dispatch_jobs_count?: number;
    manual_intake?: boolean;
    provenance_indicator?: string | null;
    service_type?: string | null;
    project_name?: string | null;
    site_notes?: string | null;
    technical_requirements?: string[];
    start_date?: string | null;
    end_date?: string | null;
    rental_items?: RentalItemContext[];
    condition_requirements?: string[];
    operator_required?: boolean;
    operator_context?: string | null;
}

export interface DispatchJobViewModel {
    id: number;
    reference: string;
    client: string;
    title: string;
    site: string;
    site_notes: string | null;
    source: DispatchSourceViewModel | null;
    priority: StatusViewModel<DispatchPriorityValue>;
    status: StatusViewModel<DispatchStatusValue>;
    scheduled_start: string | null;
    scheduled_end: string | null;
    completed_at?: string | null;
    cancelled_at?: string | null;
    cancellation_reason?: string | null;
    requirements: string[];
    resource_requirements?: DispatchResourceRequirements | null;
    version: number;
    project_coverage_url?: string | null;
    site_latitude?: number | null;
    site_longitude?: number | null;
    planned_crane_slots?: PlannedCraneSlotViewModel[];
    updated_at: string | null;
    personnel_assignments: DispatchAssignmentViewModel[];
    asset_assignments: DispatchAssetAssignmentViewModel[];
    latest_delay?: DispatchExecutionDelayViewModel | null;
}

export interface DispatchResourceRequirements {
    personnel: Partial<Record<'driver' | 'crane_operator', number>>;
    assets: Partial<
        Record<
            | 'truck'
            | 'vehicle'
            | 'crane'
            | 'mobile_crane'
            | 'tower_crane'
            | 'equipment',
            number
        >
    >;
}

export interface ClientViewModel {
    id: number;
    code: string;
    company_name: string;
    address: string | null;
}

export interface ServiceRequestViewModel {
    id: number;
    reference: string;
    client: {
        id: number;
        code: string;
        company_name: string;
    };
    project_name: string;
    service_type: string;
    location: string;
    site_notes: string | null;
    scheduled_date: string | null;
    priority: StatusViewModel<DispatchPriorityValue>;
    status: StatusViewModel<ServiceRequestStatusValue>;
    requirements: string[];
    dispatch_jobs_count: number;
}

export interface CommercialDispatchHandoffViewModel {
    id: number;
    reference: string;
    client: {
        id: number;
        code: string;
        company_name: string;
    };
    status: StatusViewModel<string>;
    fulfillment_mode: 'delivery' | 'pickup';
    location: string | null;
    dispatch_job_id: number | null;
    ready: boolean;
}

export interface RentalDispatchHandoffViewModel extends CommercialDispatchHandoffViewModel {
    start_date: string | null;
    end_date: string | null;
    rental_items?: RentalItemContext[];
    condition_requirements?: string[];
    operator_required?: boolean;
    operator_context?: string | null;
    has_evidence?: boolean;
    evidence_signee?: string | null;
    evidence_submitted_at?: string | null;
    evidence_type?: string | null;
    can_cancel?: boolean;
}

export type InspectionTypeValue =
    | 'pre_operation'
    | 'post_operation'
    | 'maintenance'
    | 'safety'
    | 'post_repair';

export type InspectionResultValue = 'passed' | 'failed' | 'conditional';

export interface InspectionViewModel {
    id: number;
    type: InspectionTypeValue;
    result: InspectionResultValue;
    checklist: Record<string, boolean>;
    findings: string | null;
    completed_at: string | null;
    /** Who recorded the inspection, when known. */
    technician_name?: string | null;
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
    dvir_inspections?: DvirInspectionViewModel[];
    lockout?: AssetLockoutViewModel | null;
    inspections: InspectionViewModel[];
    maintenance_work_orders: MaintenanceWorkOrderViewModel[];
    documents?: AssetDocumentViewModel[];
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

export interface FuelLogViewModel {
    id: number;
    quantity_litres: string;
    odometer_km: number | null;
    hour_meter: string | null;
    price_per_litre: string | null;
    total_cost: string | null;
    fuel_station: string | null;
    remarks: string | null;
    variance_litres?: string | null;
    variance_percentage?: string | null;
    effective_burn_rate?: string | null;
    burn_rate_unit?: string | null;
    display_burn_rate?: string | null;
    display_burn_rate_unit?: string | null;
    is_anomaly?: boolean;
    anomaly_reason?: string | null;
    requires_anomaly_review?: boolean;
    anomaly_reviewed_at?: string | null;
    anomaly_review_note?: string | null;
    anomaly_reviewed_by?: {
        id: number;
        name: string;
    } | null;
    receipt_path: string | null;
    receipt_url?: string | null;
    receipt_mime_type?: string | null;
    receipt_number?: string | null;
    receipt_state?: {
        value: FuelReceiptStateValue | string;
        label: string;
    } | null;
    no_receipt_reason?: {
        value: FuelNoReceiptReasonValue;
        label: string;
    } | null;
    no_receipt_note?: string | null;
    requires_receipt_review?: boolean;
    receipt_reviewed_at?: string | null;
    receipt_review_note?: string | null;
    recorded_by: {
        id: number;
        name: string;
    } | null;
    is_proxy_recorded?: boolean;
    proxy_reason?: string | null;
    recorded_at: string | null;
    dispensed_at?: string | null;
}

export interface FuelRequestViewModel {
    id: number;
    reference: string;
    /** `field_app` when the request arrived through the mobile API. */
    submitted_via?: 'field_app' | 'web';
    requester: {
        id: number;
        name: string;
    };
    submitted_by_id?: number | null;
    job: {
        id: number;
        reference: string;
        title: string;
    } | null;
    shift?: {
        id: number;
        operator_name?: string | null;
    } | null;
    asset: {
        id: number;
        code: string;
        name?: string;
        kind?: string | null;
        subtype?: string | null;
        registration_number?: string | null;
        manufacturer?: string | null;
        model?: string | null;
        meter_type?: string | null;
        meter_value?: string | null;
        baseline_burn_rate?: string | null;
        burn_rate_unit?: string | null;
    } | null;
    quantity_litres: string;
    fuel_type: string;
    purpose: string;
    urgency?: {
        value: FuelUrgencyValue;
        label: string;
    };
    needed_by?: string | null;
    current_fuel_level_percent?: number | null;
    withdrawn_at?: string | null;
    withdrawal_reason?: string | null;
    status: StatusViewModel<FuelRequestStatusValue>;
    decision_reason?: string | null;
    fuel_source?: FuelSourceViewModel | null;
    authorized_station_code?: string | null;
    authorized_station_name?: string | null;
    po_number?: string | null;
    external_po_number?: string | null;
    po_issued_at?: string | null;
    po_expires_at?: string | null;
    po_validity_hours?: number | null;
    is_po_expired?: boolean;
    approved_by_name?: string | null;
    verified_by_name?: string | null;
    po_issued_by_name?: string | null;
    cancelled_at?: string | null;
    cancellation_reason?: string | null;
    superseded_from_request_id?: number | null;
    superseded_from_po_number?: string | null;
    superseded_by_request_id?: number | null;
    superseded_by_reference?: string | null;
    superseded_by_po_number?: string | null;
    smart_default_fuel_source?: FuelSourceValue;
    created_at?: string | null;
    submitted_at?: string | null;
    reviewed_at?: string | null;
    approved_at?: string | null;
    verified_at?: string | null;
    logs?: FuelLogViewModel[];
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
    };
    requested_version?: number | null;
    is_version_stale?: boolean;
    can_decide: boolean;
    can_withdraw?: boolean;
    decision_blocker: string | null;
    created_at: string | null;
}

export interface PersonnelCredentialViewModel {
    id: number;
    kind:
        'driver_license' | 'operator_certification' | 'qualification' | string;
    credential_number: string;
    credential_type: string;
    issuing_authority?: string | null;
    issued_at: string | null;
    expires_at: string | null;
    status:
        'active' | 'expired' | 'suspended' | 'revoked' | 'superseded' | string;
    validity_status?:
        | 'valid'
        | 'expiring_soon'
        | 'expired'
        | 'revoked'
        | 'superseded'
        | 'permanent'
        | 'no_expiration'
        | string;
    is_expired?: boolean;
    expires_soon?: boolean;
    notes?: string | null;
    verified_at?: string | null;
    attachment?: {
        id: number;
        original_filename: string;
        mime_type: string;
        size_bytes: number;
        download_url: string;
    } | null;
}

export interface PersonnelProfileViewModel {
    employee_number: string | null;
    availability_status: string;
    emergency_contact_name: string | null;
    emergency_contact_phone: string | null;
}

export interface WorkspaceUserViewModel {
    id: number;
    name: string;
    username?: string;
    email: string;
    phone?: string | null;
    is_active: boolean;
    suspended_at?: string | null;
    role: string | null;
    role_label: string | null;
    profile?: PersonnelProfileViewModel | null;
    credentials?: PersonnelCredentialViewModel[];
}

export interface DispatchResourceCredentialSummaryViewModel {
    kind: string;
    label: string;
    validity_status:
        | 'valid'
        | 'expiring_soon'
        | 'expired'
        | 'revoked'
        | 'superseded'
        | 'no_expiration'
        | string;
    expires_at: string | null;
    verified: boolean;
}

export interface DispatchResourceHosSummaryViewModel {
    shift_active: boolean;
    hours_elapsed: number;
    limit_cap_hours: number;
    limit_warning_hours: number;
    dole_warning: boolean;
    dole_limit_reached: boolean;
    fatigue_status: 'normal' | 'warning' | 'critical' | 'violation' | string;
    current_duty_status: string;
    is_stale?: boolean;
}

export interface DispatchResourceUserViewModel {
    id: number;
    name: string;
    is_active: boolean;
    suspended_at: string | null;
    role: string | null;
    role_label: string | null;
    availability_status: string | null;
    has_credentials: boolean;
    credential_summaries?: DispatchResourceCredentialSummaryViewModel[];
    hos_summary?: DispatchResourceHosSummaryViewModel | null;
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
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
    ip_address?: string | null;
    request_id?: string | null;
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
    } | null;
    job: {
        id: number;
        reference: string;
        title: string;
        site?: string | null;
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

export interface AttachmentViewModel {
    id: number;
    kind: string;
    original_filename: string;
    mime_type: string;
    size_bytes: number;
    checksum_sha256: string;
    download_url: string;
}

export interface JobReportMeterFlagViewModel {
    asset_id: number;
    asset_code: string;
    asset_name: string;
    reported_meter_value: number;
    current_meter_value: number;
    meter_type: string | null;
    flagged_at: string | null;
}

/** A job's one completion record, saved by the crew when they complete it. */
export interface JobReportViewModel {
    id: number;
    dispatch_job_id: number;
    job: {
        id: number;
        reference: string;
        title: string;
    } | null;
    author: {
        id: number;
        name: string;
    } | null;
    work_summary: string;
    remarks: string | null;
    ending_meter_value?: number | null;
    meter_type?: string | null;
    meter_flag?: JobReportMeterFlagViewModel | null;
    latitude?: number | null;
    longitude?: number | null;
    place?: PlaceViewModel | null;
    started_at: string | null;
    ended_at: string | null;
    submitted_at: string | null;
    signer_name?: string | null;
    signer_role?: string | null;
    signed_at?: string | null;
    delay_logs?: Array<{
        id: number;
        duty_status: string;
        standby_reason: string;
        is_demurrage_billable: boolean;
        started_at: string;
        ended_at: string | null;
        duration_minutes?: number | null;
    }>;
    cross_references?: {
        associated_dvirs?: Array<{
            id: number;
            reference: string;
            has_defects: boolean;
            critical_defects_count?: number;
        }>;
        associated_fuel_requests?: Array<{
            id: number;
            reference: string;
            quantity_litres: string;
        }>;
    };
    attachments: AttachmentViewModel[];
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

export interface ArchivedJobViewModel {
    id: number;
    reference: string;
    client: string;
    title: string;
    site: string;
    priority: StatusViewModel<DispatchPriorityValue>;
    status: StatusViewModel<DispatchStatusValue>;
    cancellation_reason: string | null;
    version: number;
    deleted_at: string | null;
}

export interface ReportExportViewModel {
    id: string;
    export_type: StatusViewModel<string>;
    format: string;
    status: StatusViewModel<
        'queued' | 'processing' | 'completed' | 'failed' | 'expired'
    >;
    filters: Record<string, unknown> | null;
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

export interface SosPersonViewModel {
    id: number;
    name: string;
    phone: string | null;
}

export interface SosIncidentLocationViewModel {
    latitude: number | null;
    longitude: number | null;
    accuracy_metres: number | null;
    captured_at: string | null;
    freshness_status: SosLocationFreshness;
    context: string | null;
    place?: PlaceViewModel | null;
}

export interface SosDeliveryAttemptViewModel {
    channel: 'database' | 'realtime' | 'email' | 'sms' | string;
    target: string;
    status: 'pending' | 'sent' | 'delivered' | 'failed' | string;
    attempted_at: string | null;
    delivered_at: string | null;
    failure_code: string | null;
}

export interface SosIncidentViewModel {
    id: string;
    reference?: string | null;
    category: StatusViewModel<SosIncidentCategoryValue>;
    status: StatusViewModel<SosIncidentStatusValue>;
    note: string | null;
    worker: SosPersonViewModel;
    received_at: string;
    device_activated_at: string | null;
    escalation_due_at: string | null;
    escalated_at: string | null;
    acknowledged_at: string | null;
    acknowledged_by: SosPersonViewModel | null;
    resolved_at: string | null;
    resolved_by: SosPersonViewModel | null;
    resolution_code: string | null;
    resolution_code_label?: string | null;
    resolution_notes: string | null;
    cancelled_at: string | null;
    cancelled_by?: SosPersonViewModel | null;
    cancellation_reason: string | null;
    location_pruned_at?: string | null;
    dispatch: {
        id: number;
        reference: string;
        title: string;
        site: string | null;
    } | null;
    asset: {
        id: number;
        code: string;
        name: string;
    } | null;
    location: SosIncidentLocationViewModel | null;
    delivery_attempts: SosDeliveryAttemptViewModel[];
    can_acknowledge: boolean;
    can_resolve: boolean;
    can_cancel: boolean;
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

export interface WorkspaceFlash {
    tone: 'success' | 'error' | 'warning' | 'info';
    message: string;
}

export interface GptRecommendationViewModel {
    id: number;
    subject_type: string;
    subject_id: number;
    purpose: string;
    context_hash: string;
    status: string;
    is_stale?: boolean;
    prompt_summary: string | null;
    response_summary: string | null;
    recommendation: Record<string, unknown>;
    blocker_options?: Array<{
        id: number;
        candidate_id: number;
        candidate_name?: string | null;
        candidate_code?: string | null;
        resource_kind: 'personnel' | 'asset';
        assignment_type: string;
        explanation: string;
        evidence?: {
            availability?: string;
            credential?: string;
            readiness?: string;
            schedule_conflicts?: number;
            activation_constraints?: string[];
        };
    }> | null;
    proposed_personnel?: Array<{
        user_id: number;
        name?: string;
        role?: string;
        assignment_type: string;
        optional?: boolean;
    }>;
    proposed_assets?: Array<{
        operational_asset_id: number;
        asset_code?: string;
        name?: string;
        assignment_type: string;
        capacity?: string | null;
        kind?: string | null;
        optional?: boolean;
    }>;
    conflicts: Array<string | Record<string, unknown>>;
    eligibility_checked_at?: string | null;
    model: string;
    cost_usd: number | null;
    usage: {
        prompt_tokens: number;
        completion_tokens: number;
        total_tokens: number;
    } | null;
    generated_at: string | null;
    latency_ms: number | null;
    purge_at: string | null;
    expires_at: string | null;
    expires_in_seconds?: number;
    is_expired: boolean;
    is_retryable: boolean;
    error_message: string | null;
    retry_url: string;
    requested_by: {
        id: number;
        name: string;
    };
    decided_by: {
        id: number;
        name: string;
    } | null;
    decided_by_name?: string | null;
    decided_at: string | null;
    created_at: string | null;
    is_advisory: boolean;
}

export interface PaginationMeta {
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
    from?: number | null;
    to?: number | null;
}

export interface FuelRequestStatsViewModel {
    total: number;
    pending: number;
    approved: number;
    verified: number;
    logged: number;
    cancelled?: number;
    anomalies: number;
    receipt_review?: number;
    active_po?: number;
    expired_po?: number;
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

export interface OperatorCurrentShiftResponseViewModel {
    operator: {
        id: number;
        name: string;
    };
    shift: EquipmentHosViewModel | null;
    dole_thresholds?: {
        warning_minutes: number;
        cap_minutes: number;
    };
}

export interface SosEscalationContactSummary {
    id: number;
    name: string;
    role_label: string;
    escalation_order: number;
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
    };
    assets?: AssetViewModel[];
    assets_total?: number;
    assets_pagination?: PaginationMeta | null;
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
    auditEvents?: AuditEventViewModel[];
    gptRecommendations?: GptRecommendationViewModel[];
    gptRecommendationHistory_pagination?: PaginationMeta;
    gptSelectedRecommendation?: GptRecommendationViewModel | null;
    handledToday?: HandledTodayItemViewModel[];
    jobReports?: JobReportViewModel[];
    jobReports_total?: number;
    jobReports_pagination?: PaginationMeta;
    reportExports?: ReportExportViewModel[];
    notifications?: NotificationViewModel[];
    notifications_total?: number;
    notifications_has_more?: boolean;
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

export interface ProjectPlanningViewModel {
    projects: ProjectPlanViewModel[];
    page: number;
    last_page: number;
    total: number;
    can_edit: boolean;
    can_confirm: boolean;
    as_of: string;
}

export interface ProjectPlanViewModel {
    id: number;
    name: string;
    source_reference: string;
    client: string;
    site: string;
    status: 'draft' | 'pending' | 'approved' | 'rejected';
    version: number;
    approved_version: number | null;
    approved_at: string | null;
    phases: ProjectPhaseViewModel[];
}

export interface ProjectPhaseViewModel {
    id: number;
    name: string;
    kind: string;
    starts_at: string;
    ends_at: string;
    coverage: Record<'driver' | 'crane_operator', number>;
    allocations: Array<{
        id: number;
        operational_asset_id: number;
        code: string;
        name: string;
        status: string;
        kind: 'reservation' | 'maintenance';
        starts_at: string;
        ends_at: string;
        notes: string | null;
    }>;
    shifts: ProjectShiftViewModel[];
}

export interface ProjectShiftViewModel {
    archived?: boolean;
    id: number;
    job_id: number;
    reference: string;
    status: string;
    starts_at: string;
    ends_at: string;
    version: number;
    locked: boolean;
    confirmed_plan_version: number | null;
    personnel: Array<{
        user_id: number;
        name: string;
        assignment_type: 'driver' | 'crane_operator';
        response: string;
    }>;
    assets?: Array<{
        id: number;
        code: string;
        name: string;
        status: string;
    }>;
}

export interface AssignmentScheduleConflictViewModel {
    id: number;
    reference: string;
    scheduled_start: string | null;
    scheduled_end: string | null;
}

export interface PersonnelCandidateWarningViewModel {
    code: string;
    severity: 'warning' | 'danger';
    message: string;
}

export interface PersonnelCandidateViewModel {
    id: number;
    name: string;
    assignment_type: 'driver' | 'crane_operator';
    assignment_label: string;
    eligible: boolean;
    reasons: string[];
    availability: StatusViewModel<
        'available' | 'assigned' | 'unavailable' | 'on_leave' | 'not_recorded'
    >;
    account_status: StatusViewModel<'active' | 'inactive' | 'suspended'>;
    credential: {
        kind: 'driver_license' | 'operator_certification' | null;
        label: string;
        status:
            | 'valid'
            | 'missing'
            | 'expired'
            | 'inactive'
            | 'not_yet_valid'
            | 'not_required';
        expires_at: string | null;
        expires_soon?: boolean;
    };
    hos_summary?: DispatchResourceHosSummaryViewModel | null;
    warnings?: PersonnelCandidateWarningViewModel[];
    schedule_conflicts: AssignmentScheduleConflictViewModel[];
    already_assigned: boolean;
}

export interface AssetCandidateViewModel {
    id: number;
    code: string;
    name: string;
    subtype: string | null;
    capacity: string | null;
    assignment_type:
        | 'truck'
        | 'vehicle'
        | 'crane'
        | 'mobile_crane'
        | 'tower_crane'
        | 'equipment';
    assignment_label: string;
    eligible: boolean;
    reasons: string[];
    activation_constraints?: string[];
    readiness: StatusViewModel<AssetStatusValue>;
    blocking_maintenance_count: number;
    schedule_conflicts: AssignmentScheduleConflictViewModel[];
    already_assigned: boolean;
}

export interface CandidatePageViewModel<T> {
    data: T[];
    pagination: {
        current_page: number;
        last_page: number;
        per_page: number;
        total: number;
        from: number | null;
        to: number | null;
    };
    evaluated_at: string;
    job_version: number;
    schedule_fingerprint: string;
    error: string | null;
}

export interface DispatchExecutionMilestoneViewModel {
    id: number;
    status: StatusViewModel<DispatchStatusValue>;
    recorded_at: string | null;
}

export interface DispatchExecutionLocationViewModel {
    id: number;
    latitude: number;
    longitude: number;
    accuracy_metres: number | null;
    place?: PlaceViewModel | null;
    source: string;
    user: { id: number; name: string } | null;
    asset: { id: number; code: string; name: string } | null;
    captured_at: string | null;
    received_at: string | null;
}

/** The crew's completion record for a job, as shown on the dispatch page. */
export interface DispatchCompletionRecordViewModel {
    id: number;
    author: { id: number; name: string } | null;
    submitted_at: string | null;
    work_summary: string;
    remarks: string | null;
    ending_meter_value: number | null;
    meter_type: string | null;
    meter_flag?: JobReportMeterFlagViewModel | null;
    signer_name: string | null;
    signer_role: string | null;
    signed_at: string | null;
    attachments_count: number;
}

export interface DispatchHandoffEvidenceViewModel {
    type: 'rental';
    source_id: number;
    source_reference: string;
    handover_type?: 'checkout' | 'return' | null;
    submitted_at: string | null;
    received_at?: string | null;
    asset?: {
        code: string;
        name: string;
    } | null;
    submitted_by: {
        id: number;
        name: string;
    } | null;
    signee_name: string;
    signee_role: string;
    hour_meter?: number;
    fuel_percent?: number;
    condition_assessment?: 'excellent' | 'good' | 'fair' | 'poor' | null;
    condition_notes?: string | null;
    damage_noted?: boolean;
    damage_notes?: string | null;
    photos: Array<{
        path: string;
        url?: string;
        label?: string;
    }>;
    signature_path?: string | null;
    signature_url?: string | null;
    managerial_status: string;
    managerial_status_label: string;
    can_checkout?: boolean;
    can_return?: boolean;
    can_cancel?: boolean;
}

export interface DispatchRentalControlViewModel {
    reservation_id: number;
    reference: string;
    fulfillment_mode: string;
    status: string;
    status_label: string;
    has_checkout_evidence: boolean;
    has_return_evidence: boolean;
    can_checkout: boolean;
    can_return: boolean;
    can_cancel: boolean;
    asset: {
        id: number;
        code: string;
        name: string;
    } | null;
}

export interface DispatchExecutionDelayViewModel {
    id: number;
    context: {
        value: 'transit' | 'on_site';
        label: string;
    };
    reason: string;
    reason_label: string;
    estimated_minutes: number | null;
    notes: string | null;
    reported_at: string | null;
    created_at?: string | null;
    operational_asset_id?: number | null;
    reporter?: {
        id: number;
        name: string;
    } | null;
    asset?: {
        id: number;
        code: string;
        name: string;
    } | null;
}

export interface DispatchExecutionViewModel {
    status: StatusViewModel<DispatchStatusValue>;
    updated_at: string | null;
    milestones: DispatchExecutionMilestoneViewModel[];
    issues: Array<{ kind: string; title: string; detail: string }>;
    site: {
        name: string;
        notes: string | null;
        planned_coordinates: {
            latitude: number;
            longitude: number;
            place?: PlaceViewModel | null;
        } | null;
        latest_location: DispatchExecutionLocationViewModel | null;
    };
    completion_record: DispatchCompletionRecordViewModel | null;
    delays?: DispatchExecutionDelayViewModel[];
    activity: Array<{
        id: string;
        kind: 'status' | 'report' | 'location' | 'delay';
        title: string;
        detail: string;
        recorded_at: string | null;
    }>;
    handoff_evidence?: DispatchHandoffEvidenceViewModel | null;
    rental_control?: DispatchRentalControlViewModel | null;
}

/** One recorded event on the v3 M14 "Timeline & audit" card. */
export interface DispatchTimelineEntry {
    id: number;
    label: string;
    occurred_at: string | null;
    actor: string;
}

export interface SuggestionPrefillViewModel {
    advice_id: number;
    expected_version: number;
    personnel: PersonnelCandidateViewModel[];
    assets: AssetCandidateViewModel[];
}

export interface DispatchDetailPageProps {
    timeline?: DispatchTimelineEntry[];
    advice_prefill?: {
        advice_id: number;
        option_id: number;
        action: 'assign' | 'reassign';
        resource_kind: 'personnel' | 'asset';
        replace_assignment_id: number | null;
        candidate: PersonnelCandidateViewModel | AssetCandidateViewModel;
    } | null;
    suggestion_prefill?: SuggestionPrefillViewModel | null;
    advice_notice?: string | null;
    pending_approval?: {
        id: number;
        kind: string;
        can_decide: boolean;
        review_url: string;
    } | null;
    latest_gpt_recommendation?: GptRecommendationViewModel | null;
    project_context?: {
        name: string;
        phase: string;
        return_url: string | null;
    } | null;
    job: DispatchJobViewModel;
    personnel_candidates?:
        | CandidatePageViewModel<PersonnelCandidateViewModel>
        | PersonnelCandidateViewModel[];
    asset_candidates?:
        | CandidatePageViewModel<AssetCandidateViewModel>
        | AssetCandidateViewModel[];
    activation: {
        ready: boolean;
        blockers: string[];
    };
    execution?: DispatchExecutionViewModel | null;
    capabilities: {
        assign_resources: boolean;
        reassign_resources: boolean;
        view_assignment_candidates: boolean;
        activate: boolean;
        update_dispatch?: boolean;
        reschedule?: boolean;
        update_requirements?: boolean;
        cancel: boolean;
        reopen: boolean;
        archive: boolean;
        restore: boolean;
        emergency_abort?: boolean;
        request_gpt_assistance?: boolean;
        decide_gpt_recommendation?: boolean;
        retry_gpt_recommendation?: boolean;
        view_gpt_governance?: boolean;
        view_reports?: boolean;
        blocker_resolution_enabled?: boolean;
    };
    navigation?: WorkspaceNavigationItem[];
    badges?: WorkspacePageProps['badges'];
}
