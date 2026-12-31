import type { PlaceViewModel } from './workspace-assets';
import type { CredentialLineViewModel } from './workspace-credential-line';
import type {
    AssetCandidateViewModel,
    CandidatePageViewModel,
    CraneCertificateViewModel,
    CraneType,
    CraneTypeKey,
    PersonnelCandidateViewModel,
} from './workspace-planning';
import type {
    AttachmentViewModel,
    StatusViewModel,
    WorkspaceNavigationItem,
    WorkspacePageProps,
} from './workspace-shell';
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
        /** The certificate itself, e.g. "TESDA NC II"; null when not recorded. */
        name?: string | null;
        /** `valid`, `expired`, `missing`, … judged at the scheduled start. */
        status: string;
        expires_at: string | null;
    } | null;
    /** Null for a driver, and where the page did not load certificates. */
    crane_certificate?: CraneCertificateViewModel | null;
}

/** A person who declined and has not been replaced; not part of the current crew. */
export interface DeclinedAssignmentViewModel {
    assignment_id: number;
    user_id: number;
    name: string;
    type: 'driver' | 'crane_operator';
    type_label: string;
    reason: string | null;
    responded_at: string | null;
}

/** Why a job needs attention, decided by the server (same rule as the desk filter). */
export type DispatchAttentionCause =
    | 'crew_declined'
    | 'delayed'
    | 'not_started'
    | 'past_end'
    | 'schedule_overlap'
    | 'unit_problem'
    | 'crew_missing'
    | 'equipment_missing'
    | 'ready_to_send'
    | 'plan_missing'
    | 'approval_pending'
    | 'advice_conflict';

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
    crane_type?: CraneType | null;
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
    /** Of the saved cranes, and of typed plan cranes no unit fills yet; null in job lists. */
    crane_types?: CraneType[] | null;
    version: number;
    project_coverage_url?: string | null;
    site_latitude?: number | null;
    site_longitude?: number | null;
    planned_crane_slots?: PlannedCraneSlotViewModel[];
    updated_at: string | null;
    personnel_assignments: DispatchAssignmentViewModel[];
    asset_assignments: DispatchAssetAssignmentViewModel[];
    latest_delay?: DispatchExecutionDelayViewModel | null;
    /** Unreplaced declines, newest first. */
    declined_assignments?: DeclinedAssignmentViewModel[];
    /** Sent by the dispatch desk jobs endpoint only; empty when nothing needs attention. */
    attention_causes?: DispatchAttentionCause[];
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

export interface DispatchAvailabilityCount {
    free: number;
    total: number;
}

/** GET /operations/dispatch-availability: informs only, reserves nothing. */
export interface DispatchAvailabilityViewModel {
    starts_at: string;
    ends_at: string;
    personnel: Record<'driver' | 'crane_operator', DispatchAvailabilityCount>;
    assets: Partial<
        Record<
            keyof DispatchResourceRequirements['assets'],
            DispatchAvailabilityCount & {
                label: string;
                /** Free by booking, but not ready to be dispatched yet. */
                not_ready: number;
            }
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

/** Decided by the server with the assignment picker's rules. */
export interface DispatchResourceReadinessViewModel {
    state: 'ready' | 'check' | 'unavailable' | 'blocked';
    reason: string | null;
    roles: {
        type: 'driver' | 'crane_operator';
        label: string;
        eligible: boolean;
        reason: string | null;
    }[];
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
    readiness: DispatchResourceReadinessViewModel;
}

/** One open assignment touching the chosen day; times are null until scheduled. */
export interface OperatorCommitmentViewModel {
    job_id: number;
    reference: string;
    title: string;
    site: string | null;
    starts_at: string | null;
    ends_at: string | null;
    status: { value: string; label: string };
    assignment_type: string;
    assignment_label: string;
    response: { value: string; label: string };
}

export type OperatorAvailabilityValue =
    | 'available'
    | 'assigned'
    | 'on_job_now'
    | 'unavailable'
    | 'on_leave'
    | 'not_recorded'
    | (string & {});

export interface OperatorRosterRowViewModel extends DispatchResourceUserViewModel {
    availability: { value: OperatorAvailabilityValue; label: string };
    on_job_now: {
        id: number;
        reference: string;
        title: string;
        status: { value: string; label: string };
    } | null;
    credential_summaries: (DispatchResourceCredentialSummaryViewModel &
        CredentialLineViewModel)[];
    commitments: OperatorCommitmentViewModel[];
    has_overlap: boolean;
}

export type OperatorStateFilter =
    'all' | DispatchResourceReadinessViewModel['state'];

/** GET /operations/dispatch-resources/operators, and the `operators` page prop. */
export interface OperatorRosterViewModel {
    data: OperatorRosterRowViewModel[];
    meta: {
        current_page: number;
        last_page: number;
        per_page: number;
        total: number;
        from: number | null;
        to: number | null;
        date: string;
        is_today: boolean;
        search: string | null;
        state: DispatchResourceReadinessViewModel['state'] | null;
        /** Every operator, whatever the search and filter. */
        roster_total: number;
    };
    /** Follow the search, ignore the state filter. */
    counts: Record<OperatorStateFilter, number>;
}

/** GET /operations/dispatch-resources/operators/{user}/open-jobs. */
export interface OperatorOpenJobsViewModel {
    data: {
        id: number;
        reference: string;
        title: string;
        client: string | null;
        site: string | null;
        starts_at: string;
        ends_at: string;
        needs: string;
        eligible: boolean;
        reason: string | null;
        assignment_type: string;
    }[];
    total: number;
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
    activity: DispatchActivityEntry[];
    handoff_evidence?: DispatchHandoffEvidenceViewModel | null;
    rental_control?: DispatchRentalControlViewModel | null;
}

/** One line of the job's activity log, newest first. */
export interface DispatchActivityEntry {
    id: string;
    kind: 'status' | 'report' | 'location' | 'delay' | 'crew' | 'unit';
    title: string;
    detail: string | null;
    recorded_at: string | null;
}

/** Something about the saved crew or units to know before activating; it never blocks. */
export interface DispatchCrewCaution {
    /** Null when it is about the whole crew or equipment. */
    user_id: number | null;
    name: string;
    code:
        | 'hos_warning_9h'
        | 'hos_would_pass_10h'
        | 'hos_cap_reached_10h'
        | 'open_sos'
        | 'extra_crew'
        | 'extra_equipment'
        | 'crane_type_mismatch'
        | 'crane_type_not_covered';
    severity: 'warning' | 'danger';
    /** The picker's own words for this person. */
    message: string;
    /** One clause that names the person: "Arturo Domingo has 9.6 of 10 h today". */
    summary: string;
    /** With the two crane codes only: what the activation sends to confirm it. */
    crane_type?: CraneTypeKey;
    certificate_names?: string[];
    /** Null until a manager confirmed it; then activation does not ask again. */
    confirmed_by?: { name: string; at: string | null } | null;
    /** `crane_type_not_covered` only: a tick for any one of them is enough. */
    people?: { user_id: number; name: string }[];
}

/** One recorded event on the v3 M14 "Timeline & audit" card. */
export interface DispatchTimelineEntry {
    id: number;
    label: string;
    occurred_at: string | null;
    actor: string;
    reason?: string | null;
    /** The old and new start of a rescheduled job. */
    moved?: {
        from: string;
        to: string;
        from_end?: string | null;
        to_end?: string | null;
    } | null;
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
        warnings?: DispatchCrewCaution[];
    };
    /** Crew and unit changes before the job has a field record. */
    assignment_activity?: DispatchActivityEntry[];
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
