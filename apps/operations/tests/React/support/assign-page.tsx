import DispatchDetail from '@/pages/dispatch-detail';
import type {
    AssetCandidateViewModel,
    CandidatePageViewModel,
    DispatchDetailPageProps,
    PersonnelCandidateViewModel,
} from '@/types/workspace';
import type { PersonnelPrefillViewModel } from '@/types/workspace-planning';

export const person = (
    id: number,
    name: string,
    overrides: Partial<PersonnelCandidateViewModel> = {},
): PersonnelCandidateViewModel => ({
    id,
    name,
    assignment_type: 'crane_operator',
    assignment_label: 'Crane operator',
    eligible: true,
    reasons: [],
    availability: { value: 'available', label: 'Available' },
    account_status: { value: 'active', label: 'Active' },
    credential: {
        kind: 'operator_certification',
        label: 'Operator certification',
        kind_label: 'Operator certification',
        name: 'TESDA NC II Mobile Crane Operation',
        status: 'valid',
        expires_at: '2099-03-04',
    },
    schedule_conflicts: [],
    already_assigned: false,
    ...overrides,
});

export const unit = (id: number, code: string): AssetCandidateViewModel => ({
    id,
    code,
    name: 'Mobile crane',
    subtype: null,
    capacity: null,
    assignment_type: 'mobile_crane',
    assignment_label: 'Mobile crane',
    eligible: true,
    reasons: [],
    readiness: { value: 'available', label: 'Available' },
    blocking_maintenance_count: 0,
    schedule_conflicts: [],
    already_assigned: false,
});

export function listOf<T>(data: T[], lastPage = 1): CandidatePageViewModel<T> {
    return {
        data,
        job_version: 3,
        schedule_fingerprint: 'test',
        evaluated_at: '2026-12-28T01:00:00Z',
        error: null,
        pagination: {
            current_page: 1,
            last_page: lastPage,
            per_page: 25,
            total: data.length,
            from: 1,
            to: data.length,
        },
    };
}

export function AssignPage({
    people,
    units,
    prefill,
    job,
}: {
    people?: CandidatePageViewModel<PersonnelCandidateViewModel>;
    units?: CandidatePageViewModel<AssetCandidateViewModel>;
    prefill?: PersonnelPrefillViewModel | null;
    job?: Partial<DispatchDetailPageProps['job']>;
}) {
    return (
        <DispatchDetail
            job={{
                id: 42,
                reference: 'DSP-42',
                client: 'Northwind',
                title: 'Girder lift',
                site: 'Pier 14',
                site_notes: null,
                source: null,
                priority: { value: 'routine', label: 'Routine' },
                status: { value: 'draft', label: 'Draft' },
                scheduled_start: '2026-12-28T05:42:00Z',
                scheduled_end: '2026-12-28T09:42:00Z',
                requirements: [],
                resource_requirements: null,
                version: 3,
                updated_at: null,
                personnel_assignments: [],
                asset_assignments: [],
                ...job,
            }}
            personnel_candidates={people}
            asset_candidates={units}
            personnel_prefill={prefill}
            activation={{ ready: false, blockers: [] }}
            execution={null}
            capabilities={{
                assign_resources: true,
                reassign_resources: true,
                view_assignment_candidates: true,
                activate: true,
                reschedule: true,
                cancel: true,
                reopen: false,
                archive: false,
                restore: false,
            }}
        />
    );
}
