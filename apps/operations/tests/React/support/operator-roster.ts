import type {
    OperatorRosterRowViewModel,
    OperatorRosterViewModel,
} from '@/types/workspace-dispatch';

export const TODAY = '2026-12-29';

export function operatorRow(
    id: number,
    name: string,
    values: Partial<OperatorRosterRowViewModel> = {},
): OperatorRosterRowViewModel {
    return {
        id,
        name,
        role: 'crane_operator',
        role_label: 'Operator',
        is_active: true,
        suspended_at: null,
        availability_status: 'available',
        availability: { value: 'available', label: 'Available' },
        on_job_now: null,
        has_credentials: true,
        credential_summaries: [
            {
                kind: 'operator_certification',
                label: 'TESDA NC II Mobile Crane Operation',
                validity_status: 'valid',
                verified: true,
                name: 'TESDA NC II Mobile Crane Operation',
                kind_label: 'Operator certification',
                status: 'valid',
                expires_at: '2027-03-04',
                expires_soon: false,
            },
        ],
        hos_summary: null,
        readiness: {
            state: 'ready',
            reason: null,
            roles: [
                {
                    type: 'crane_operator',
                    label: 'Crane operator',
                    eligible: true,
                    reason: null,
                },
            ],
        },
        commitments: [],
        has_overlap: false,
        ...values,
    };
}

export function rosterPage(
    data: OperatorRosterRowViewModel[],
    meta: Partial<OperatorRosterViewModel['meta']> = {},
    counts: Partial<OperatorRosterViewModel['counts']> = {},
): OperatorRosterViewModel {
    return {
        data,
        meta: {
            current_page: 1,
            last_page: 1,
            per_page: 25,
            total: data.length,
            from: data.length ? 1 : null,
            to: data.length || null,
            date: TODAY,
            is_today: true,
            search: null,
            state: null,
            roster_total: data.length,
            ...meta,
        },
        counts: {
            all: data.length,
            blocked: 0,
            ready: data.length,
            check: 0,
            unavailable: 0,
            ...counts,
        },
    };
}

export const hours = (
    elapsed: number,
    values: Record<string, unknown> = {},
) => ({
    shift_active: true,
    current_duty_status: 'Operating',
    hours_elapsed: elapsed,
    limit_warning_hours: 9,
    limit_cap_hours: 10,
    dole_warning: elapsed >= 9,
    dole_limit_reached: elapsed >= 10,
    is_stale: false,
    fatigue_status: 'normal',
    ...values,
});

export const commitment = (
    jobId: number,
    reference: string,
    values: Record<string, unknown> = {},
) => ({
    job_id: jobId,
    reference,
    title: `Lift ${reference}`,
    site: 'Pasig',
    starts_at: '2026-12-29T08:00:00+08:00',
    ends_at: '2026-12-29T12:00:00+08:00',
    status: { value: 'scheduled', label: 'Scheduled' },
    assignment_type: 'crane_operator',
    assignment_label: 'Crane operator',
    response: { value: 'accepted', label: 'Accepted' },
    ...values,
});
