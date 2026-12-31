import type { AssetStatusValue } from './workspace-assets';
import type { CredentialLineViewModel } from './workspace-credential-line';
import type { DispatchResourceHosSummaryViewModel } from './workspace-dispatch';
import type { StatusViewModel } from './workspace-shell';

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
        crane_type?: CraneType | null;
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
        crane_certificate?: CraneCertificateViewModel | null;
    }>;
    assets?: Array<{
        id: number;
        code: string;
        name: string;
        crane_type?: CraneType | null;
        status: string;
    }>;
    /** The shift's crane types once its crew is saved. */
    crane_types?: CraneType[];
}

export interface AssignmentScheduleConflictViewModel {
    id: number;
    reference: string;
    scheduled_start: string | null;
    scheduled_end: string | null;
}

/** The type of a crane; a unit with no or an unknown type has null. */
export type CraneType =
    | 'crawler_cranes'
    /** A mobile crane whose kind is not stated; it fits every kind. */
    | 'mobile_cranes'
    | 'rough_terrain_cranes'
    | 'tower_cranes'
    | 'truck_cranes';

/** The job's crane types after the save, sorted and joined with "+". */
export type CraneTypeKey = CraneType | `${CraneType}+${string}`;

/** What a person's valid operator certificates name (BR-ASG-009). Compare `types` as sets; never read `names`. */
export interface CraneCertificateViewModel {
    /** Against the saved job, without what is picked on the page. */
    status: 'match' | 'mismatch' | 'not_stated' | 'not_compared';
    types: (CraneType | 'other_cranes')[];
    names: string[];
}

/** One tick: "I checked that this person may operate this crane". */
export interface CraneTypeConfirmation {
    user_id: number;
    crane_type: CraneTypeKey;
}

export interface PersonnelCandidateWarningViewModel {
    code: string;
    severity: 'warning' | 'danger';
    message: string;
}

/** Another open job of this person on the Manila day(s) of the job being staffed. */
export interface CandidateDayJobViewModel {
    job_id: number;
    reference: string;
    /** Null together with `ends_at` when the job has no full schedule yet. */
    starts_at: string | null;
    ends_at: string | null;
    status: StatusViewModel<string>;
}

export interface PersonnelCandidateViewModel {
    id: number;
    name: string;
    assignment_type: 'driver' | 'crane_operator';
    assignment_label: string;
    eligible: boolean;
    reasons: string[];
    availability: StatusViewModel<
        | 'available'
        | 'assigned'
        | 'on_job_now'
        | 'unavailable'
        | 'on_leave'
        | 'not_recorded'
    >;
    account_status: StatusViewModel<'active' | 'inactive' | 'suspended'>;
    credential: {
        kind: 'driver_license' | 'operator_certification' | null;
        label: string;
        /** The certificate itself, e.g. "TESDA NC II"; null when not recorded. */
        name?: string | null;
        kind_label?: string;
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
    on_job_now?: {
        id: number;
        reference: string;
        title: string;
        status: StatusViewModel<string>;
    } | null;
    /** At most five; `jobs_that_day_total` counts them all. */
    jobs_that_day?: CandidateDayJobViewModel[];
    jobs_that_day_total?: number;
    hos_summary?: DispatchResourceHosSummaryViewModel | null;
    /** False when the job is on another day than the hours in `hos_summary`. */
    hos_applies_to_job?: boolean;
    /** Null for a driver. */
    crane_certificate?: CraneCertificateViewModel | null;
    warnings?: PersonnelCandidateWarningViewModel[];
    schedule_conflicts: AssignmentScheduleConflictViewModel[];
    already_assigned: boolean;
    /** This person's latest decline of this job; informs only, they stay selectable. */
    declined_this_job?: {
        reason: string | null;
        responded_at: string | null;
    } | null;
}

export interface AssetCandidateViewModel {
    id: number;
    code: string;
    name: string;
    subtype: string | null;
    crane_type?: CraneType | null;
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

/** Who "Assign to a job" sends to the picker, or why nobody is ticked. */
export interface PersonnelPrefillViewModel {
    person: PersonnelCandidateViewModel | null;
    notice: string | null;
}

/** The certificate the server adds to each suggested crew member. */
export interface WithCredential {
    credential?: CredentialLineViewModel | null;
}

/** The certificate the server adds to each option for a blocked resource. */
export interface WithCandidateCredential {
    candidate_credential?: CredentialLineViewModel | null;
}
