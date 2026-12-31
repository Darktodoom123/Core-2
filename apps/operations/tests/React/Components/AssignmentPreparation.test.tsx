import { fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
    AssetCandidate,
    AssetCandidates,
} from '@/components/dispatch-detail/asset-candidates';
import { AssignmentSummary } from '@/components/dispatch-detail/assignment-summary';
import { summarizeReasons } from '@/components/dispatch-detail/candidate-list';
import type {
    NextAction,
    ReadinessCheck,
} from '@/components/dispatch-detail/next-action';
import { PersonnelCandidateRow as PersonnelCandidate } from '@/components/dispatch-detail/personnel-candidate-row';
import { PersonnelCandidates } from '@/components/dispatch-detail/personnel-candidates';
import { ReadinessChecks } from '@/components/dispatch-detail/readiness-checks';
import type {
    AssetCandidateViewModel,
    DispatchDetailPageProps,
    PersonnelCandidateViewModel,
} from '@/types/workspace';

vi.mock('@inertiajs/react', () => ({
    router: { post: vi.fn(), reload: vi.fn() },
    usePage: () => ({ props: {} }),
    Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
        <a href={href} {...props}>
            {children}
        </a>
    ),
}));

function person(
    overrides: Partial<PersonnelCandidateViewModel> = {},
): PersonnelCandidateViewModel {
    return {
        id: 2,
        name: 'Alex Reyes',
        assignment_type: 'crane_operator',
        assignment_label: 'Crane operator',
        eligible: true,
        reasons: [],
        availability: { value: 'available', label: 'Available' },
        account_status: { value: 'active', label: 'Active' },
        credential: {
            kind: 'operator_certification',
            label: 'Operator certificate',
            status: 'valid',
            expires_at: '2027-10-07',
        },
        schedule_conflicts: [],
        already_assigned: false,
        ...overrides,
    };
}

function asset(
    overrides: Partial<AssetCandidateViewModel> = {},
): AssetCandidateViewModel {
    return {
        id: 5,
        code: 'CRN-01',
        name: '50T Mobile Crane',
        subtype: null,
        capacity: null,
        assignment_type: 'crane',
        assignment_label: 'Crane',
        eligible: true,
        reasons: [],
        readiness: { value: 'available', label: 'Available' },
        blocking_maintenance_count: 0,
        schedule_conflicts: [],
        already_assigned: false,
        ...overrides,
    };
}

const job = {
    id: 1,
    reference: 'R6-BROWSER-001',
    client: 'Client',
    title: 'Lift',
    site: 'Site',
    site_notes: null,
    source: null,
    priority: { value: 'routine', label: 'Routine' },
    status: { value: 'draft', label: 'Draft' },
    scheduled_start: null,
    scheduled_end: null,
    requirements: [],
    resource_requirements: {
        personnel: { crane_operator: 1 },
        assets: { crane: 1 },
    },
    version: 3,
    updated_at: null,
    personnel_assignments: [
        {
            id: 11,
            user_id: 9,
            name: 'Sam Cruz',
            type: 'crane_operator',
            response_status: { value: 'pending', label: 'Pending' },
            responded_at: null,
            response_reason: null,
        },
    ],
    asset_assignments: [],
} as DispatchDetailPageProps['job'];

const capabilities: DispatchDetailPageProps['capabilities'] = {
    assign_resources: true,
    reassign_resources: true,
    view_assignment_candidates: true,
    activate: true,
    cancel: true,
    reopen: false,
    archive: false,
    restore: false,
};

const activation = {
    activate: vi.fn(),
    refresh: vi.fn(),
    processing: false,
    error: null,
    stale: false,
};

const doneChecks: ReadinessCheck[] = [
    { id: 'crew', title: 'Crew', state: 'done', detail: 'Sam Cruz' },
    { id: 'equipment', title: 'Equipment', state: 'done', detail: 'CRN-01' },
    {
        id: 'before',
        title: 'Before activation',
        state: 'done',
        detail: 'Every check has passed',
    },
];

describe('readiness checks', () => {
    it('names each check, its state in text and the fix for a blocked asset', () => {
        render(
            <ReadinessChecks
                checks={[
                    {
                        id: 'crew',
                        title: 'Crew',
                        state: 'done',
                        detail: 'Alex Reyes',
                    },
                    {
                        id: 'equipment',
                        title: 'Equipment',
                        state: 'blocked',
                        detail: 'TRK-01 is not currently safe for dispatch: Inspection required.',
                        fix: {
                            label: 'Open TRK-01 in Fleet & Equipment',
                            href: '/?view=assets&asset_search=TRK-01',
                        },
                    },
                    {
                        id: 'before',
                        title: 'Before activation',
                        state: 'missing',
                        detail: 'Checked once crew and equipment are saved',
                    },
                ]}
            />,
        );
        const region = screen.getByRole('region', { name: 'Readiness checks' });

        expect(within(region).getAllByRole('listitem')).toHaveLength(3);
        expect(
            within(region).getByRole('link', { name: 'Crew: Done' }),
        ).toHaveAttribute('href', '#crew-candidates');
        expect(
            within(region).getByRole('link', { name: 'Equipment: Blocked' }),
        ).toBeInTheDocument();
        expect(
            within(region).getByRole('link', {
                name: 'Open TRK-01 in Fleet & Equipment',
            }),
        ).toHaveAttribute('href', '/?view=assets&asset_search=TRK-01');
    });
});

describe('assignment summary', () => {
    const save: NextAction = {
        kind: 'save',
        label: 'Save assignment',
        enabled: true,
        reason: 'Saving checks availability again. You can activate straight after.',
    };

    it('labels selected items differently from saved ones and offers one primary action', () => {
        render(
            <AssignmentSummary
                job={job}
                capabilities={capabilities}
                checks={doneChecks}
                action={save}
                activation={activation}
                formId="assignment-selection-form"
                saving={false}
                selectedPersonnel={[]}
                selectedAssets={[asset()]}
                onRemovePersonnel={vi.fn()}
                onRemoveAsset={vi.fn()}
                personnelCandidates={[]}
                assetCandidates={[]}
            />,
        );
        const summary = screen.getByRole('region', {
            name: 'Assignment summary',
        });
        const saved = summary.querySelector('[data-assignment-state="saved"]');
        const selected = summary.querySelector(
            '[data-assignment-state="selected"]',
        );

        expect(saved).toHaveTextContent('Sam Cruz');
        expect(saved).toHaveTextContent('Saved');
        expect(selected).toHaveTextContent('CRN-01');
        expect(selected).toHaveTextContent('Selected');
        expect(
            within(summary).getAllByRole('button', { name: 'Save assignment' }),
        ).toHaveLength(1);
        expect(
            within(summary).getByRole('button', { name: 'Save assignment' }),
        ).toHaveAttribute('form', 'assignment-selection-form');
        expect(summary).toHaveTextContent(save.reason);
        expect(summary).not.toHaveTextContent(/approv/i);
    });

    it('removes a selected item without touching saved ones', () => {
        const onRemoveAsset = vi.fn();
        render(
            <AssignmentSummary
                job={job}
                capabilities={capabilities}
                checks={doneChecks}
                action={save}
                activation={activation}
                formId="assignment-selection-form"
                saving={false}
                selectedPersonnel={[]}
                selectedAssets={[asset()]}
                onRemovePersonnel={vi.fn()}
                onRemoveAsset={onRemoveAsset}
                personnelCandidates={[]}
                assetCandidates={[]}
            />,
        );

        fireEvent.click(
            screen.getByRole('button', {
                name: 'Remove CRN-01 from the selection',
            }),
        );
        expect(onRemoveAsset).toHaveBeenCalledWith(
            expect.objectContaining({ code: 'CRN-01' }),
        );
    });

    it('keeps activation disabled with the constraint named and a fix link', () => {
        render(
            <AssignmentSummary
                job={job}
                capabilities={capabilities}
                checks={[
                    doneChecks[0],
                    {
                        id: 'equipment',
                        title: 'Equipment',
                        state: 'blocked',
                        detail: 'TRK-01 is not currently safe for dispatch: Inspection required.',
                        more: ['CRN-01 needs a current permit.'],
                        fix: {
                            label: 'Open TRK-01 in Fleet & Equipment',
                            href: '/?view=assets&asset_search=TRK-01',
                        },
                    },
                    {
                        id: 'before',
                        title: 'Before activation',
                        state: 'missing',
                        detail: 'Checked once crew and equipment are saved',
                    },
                ]}
                action={{
                    kind: 'activate',
                    label: 'Activate dispatch',
                    enabled: false,
                    reason: 'TRK-01 is not currently safe for dispatch: Inspection required.',
                }}
                activation={activation}
                formId="assignment-selection-form"
                saving={false}
                selectedPersonnel={[]}
                selectedAssets={[]}
                onRemovePersonnel={vi.fn()}
                onRemoveAsset={vi.fn()}
                personnelCandidates={[]}
                assetCandidates={[]}
            />,
        );

        const activate = screen.getByRole('button', {
            name: 'Activate dispatch',
        });
        expect(activate).toHaveAttribute('aria-disabled', 'true');
        expect(activate).toHaveAccessibleDescription(
            /TRK-01 is not currently safe for dispatch: Inspection required\./,
        );
        fireEvent.click(activate);
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(activation.activate).not.toHaveBeenCalled();
        // getByText fails on a second copy: the reason is written once.
        expect(
            screen.getByText(
                'TRK-01 is not currently safe for dispatch: Inspection required.',
            ),
        ).toBeInTheDocument();
        expect(
            screen.getByText('CRN-01 needs a current permit.'),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('link', {
                name: 'Open TRK-01 in Fleet & Equipment',
            }),
        ).toHaveAttribute('href', '/?view=assets&asset_search=TRK-01');
    });

    it('opens F34 Activate dispatch confirmation modal when enabled and invokes activation on confirm', () => {
        const activateSpy = vi.fn();
        render(
            <AssignmentSummary
                job={job}
                capabilities={capabilities}
                checks={doneChecks}
                action={{
                    kind: 'activate',
                    label: 'Activate dispatch',
                    enabled: true,
                    reason: 'Ready to dispatch.',
                }}
                activation={{ ...activation, activate: activateSpy }}
                formId="assignment-selection-form"
                saving={false}
                selectedPersonnel={[]}
                selectedAssets={[]}
                onRemovePersonnel={vi.fn()}
                onRemoveAsset={vi.fn()}
                personnelCandidates={[]}
                assetCandidates={[]}
            />,
        );

        fireEvent.click(
            screen.getByRole('button', { name: 'Activate dispatch' }),
        );
        const confirmDialog = screen.getByRole('dialog', {
            name: new RegExp(`Activate ${job.reference}\\?`, 'i'),
        });
        // Names what is sent instead of how activation works.
        expect(confirmDialog).toHaveTextContent(job.site);
        job.personnel_assignments.forEach(({ name }) =>
            expect(confirmDialog).toHaveTextContent(name),
        );
        job.asset_assignments.forEach(({ code }) =>
            expect(confirmDialog).toHaveTextContent(code),
        );
        expect(activateSpy).not.toHaveBeenCalled();

        fireEvent.click(
            within(confirmDialog).getByRole('button', { name: 'Activate' }),
        );
        expect(activateSpy).toHaveBeenCalledTimes(1);
    });
});

describe('candidate grouping', () => {
    it('gathers blocked candidates into one disclosure per category with counted reasons', () => {
        render(
            <PersonnelCandidates
                candidates={[
                    person(),
                    person({
                        id: 3,
                        name: 'Jordan Santos',
                        eligible: false,
                        reasons: ['Operator certificate missing.'],
                    }),
                    person({
                        id: 4,
                        name: 'Casey Mendoza',
                        eligible: false,
                        reasons: ['Operator certificate missing.'],
                    }),
                    person({
                        id: 5,
                        name: 'Morgan Garcia',
                        eligible: false,
                        reasons: ['Booked on R6-BROWSER-004.'],
                    }),
                ]}
                onCandidatesSeen={vi.fn()}
                selectedIds={[]}
                canAssign
                onToggle={vi.fn()}
            />,
        );
        const group = screen.getByRole('group', { name: 'Crane operators' });
        const disclosure = group.querySelector('details');

        expect(
            within(group).getByText(/1 can be assigned/),
        ).toBeInTheDocument();
        expect(disclosure).not.toHaveAttribute('open');
        expect(disclosure?.querySelector('summary')).toHaveTextContent(
            "3 can't be assigned: Operator certificate missing (2); Booked on R6-BROWSER-004",
        );
        // Reasons are written out on each blocked row, not hidden behind hover.
        expect(
            within(disclosure as HTMLElement).getAllByText(
                'Operator certificate missing.',
            ),
        ).toHaveLength(2);
        expect(
            group.querySelectorAll('[data-candidate-state="blocked"]'),
        ).toHaveLength(3);
    });

    it('counts the reasons it leaves out in plain words', () => {
        const candidates = [
            { reasons: ['A.', 'B.', 'C.', 'D.'] },
            { reasons: ['A.', 'B.', 'C.'] },
        ];

        expect(summarizeReasons(candidates)).toBe(
            'A (2); B (2); C (2); 1 other reason',
        );
    });

    it('marks an asset with a pre-activation check as assignable with a warning', () => {
        render(
            <AssetCandidate
                candidate={asset({
                    activation_constraints: [
                        'A passing workshop inspection is still required.',
                    ],
                })}
                selected
                canAssign
                onToggle={vi.fn()}
            />,
        );
        const row = screen.getByRole('listitem');

        expect(row).toHaveAttribute('data-candidate-state', 'warning');
        expect(row).toHaveTextContent("Can assign · Can't be dispatched yet");
        expect(row).not.toHaveTextContent('Recorded status');
        expect(row).toHaveTextContent('Selected');
        expect(screen.getByRole('checkbox')).toBeChecked();
    });
});

describe('candidate type filtering', () => {
    it('labels page-local eligibility and shows the full result total on one page', () => {
        render(
            <AssetCandidates
                candidates={[]}
                onCandidatesSeen={vi.fn()}
                selectedIds={[]}
                canAssign
                onToggle={vi.fn()}
                assetCatalogAccess={{ fleet: false, equipment: false }}
                page={{
                    data: [],
                    pagination: {
                        current_page: 1,
                        last_page: 1,
                        per_page: 25,
                        total: 0,
                        from: null,
                        to: null,
                    },
                    evaluated_at: '2026-09-27T00:00:00Z',
                    job_version: 1,
                    schedule_fingerprint: 'test',
                    error: null,
                }}
            />,
        );

        expect(
            screen.getByText('Show eligible only (0/0 on this page)'),
        ).toBeInTheDocument();
        expect(screen.getByText(/Showing 0–0 of 0 assets/)).toBeInTheDocument();
    });

    it('names empty asset categories, including vehicles and tower cranes, in one sentence', () => {
        render(
            <AssetCandidates
                candidates={[]}
                onCandidatesSeen={vi.fn()}
                selectedIds={[]}
                canAssign
                onToggle={vi.fn()}
                assetCatalogAccess={{ fleet: true, equipment: true }}
            />,
        );

        expect(
            screen.getByText(
                'No trucks, vehicles, cranes, mobile cranes, tower cranes or equipment are available for this window.',
            ),
        ).toBeInTheDocument();
        fireEvent.change(screen.getByLabelText('Filter asset type'), {
            target: { value: 'vehicle' },
        });
        expect(
            screen.getByText('No vehicles are available for this window.'),
        ).toBeInTheDocument();
    });

    it('shows a category with candidates as its own group', () => {
        render(
            <AssetCandidates
                candidates={[
                    asset({
                        assignment_type: 'tower_crane',
                        assignment_label: 'Tower crane',
                    }),
                ]}
                onCandidatesSeen={vi.fn()}
                selectedIds={[]}
                canAssign
                onToggle={vi.fn()}
                assetCatalogAccess={{ fleet: true, equipment: true }}
            />,
        );

        expect(
            screen.getByRole('group', { name: 'Tower cranes' }),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole('group', { name: 'Vehicles' }),
        ).not.toBeInTheDocument();
    });

    it('guides dispatchers to a separate driver licence evaluation', () => {
        render(
            <PersonnelCandidates
                candidates={[]}
                onCandidatesSeen={vi.fn()}
                selectedIds={[]}
                canAssign
                onToggle={vi.fn()}
            />,
        );

        expect(
            screen.queryByText(/No drivers are available/),
        ).not.toBeInTheDocument();
        fireEvent.click(
            screen.getByRole('button', { name: 'Check licensed drivers' }),
        );
        expect(screen.getByLabelText('Filter personnel type')).toHaveValue(
            'driver',
        );
        expect(
            screen.getByText('No drivers are available for this window.'),
        ).toBeInTheDocument();
    });

    it('shows catalog subtype and capacity beside asset readiness', () => {
        render(
            <AssetCandidate
                candidate={{
                    id: 12,
                    code: 'TR-104',
                    name: 'Harbor truck',
                    subtype: 'low bed',
                    capacity: '25 t',
                    assignment_type: 'truck',
                    assignment_label: 'Truck',
                    eligible: true,
                    reasons: [],
                    readiness: {
                        value: 'ready_for_service',
                        label: 'Ready for service',
                    },
                    blocking_maintenance_count: 0,
                    schedule_conflicts: [],
                    already_assigned: false,
                }}
                selected={false}
                canAssign
                onToggle={vi.fn()}
            />,
        );

        expect(screen.getByText('low bed · 25 t capacity')).toBeInTheDocument();
        expect(
            screen.getByText(/Recorded status: Ready for service/),
        ).toBeInTheDocument();
    });

    it('shows a crane that can be planned while explaining its activation inspection', () => {
        render(
            <AssetCandidate
                candidate={{
                    id: 13,
                    code: 'CRN-13',
                    name: 'Site crane',
                    subtype: null,
                    capacity: null,
                    assignment_type: 'crane',
                    assignment_label: 'Crane',
                    eligible: true,
                    reasons: [],
                    activation_constraints: [
                        'A passing workshop inspection is still required.',
                    ],
                    readiness: { value: 'available', label: 'Available' },
                    blocking_maintenance_count: 0,
                    schedule_conflicts: [],
                    already_assigned: false,
                }}
                selected={false}
                canAssign
                onToggle={vi.fn()}
            />,
        );

        expect(
            screen.getByText(
                'Before activation: A passing workshop inspection is still required.',
            ),
        ).toBeInTheDocument();
        expect(screen.getByRole('checkbox')).toBeEnabled();
    });

    it('shows someone over the 10 h limit in danger style, still selectable, with the hours said once', () => {
        const { container } = render(
            <PersonnelCandidate
                candidate={person({
                    id: 91,
                    name: 'Alex Reyes',
                    eligible: true,
                    credential: {
                        kind: 'operator_certification',
                        label: 'Operator certification',
                        status: 'valid',
                        expires_at: '2099-12-02',
                        expires_soon: true,
                    },
                    hos_summary: {
                        shift_active: true,
                        hours_elapsed: 12.2,
                        limit_cap_hours: 10,
                        limit_warning_hours: 9,
                        dole_warning: true,
                        dole_limit_reached: true,
                        fatigue_status: 'critical',
                        current_duty_status: 'Operating',
                    },
                    warnings: [
                        {
                            code: 'hos_cap_reached_10h',
                            severity: 'danger',
                            message:
                                '12.2 of 10 h today: the phone will not let them start work.',
                        },
                        {
                            code: 'credential_expiring_soon',
                            severity: 'warning',
                            message:
                                'Operator certification expires 2099-12-02 (within 30 days).',
                        },
                    ],
                })}
                selected={false}
                canAssign
                onToggle={vi.fn()}
            />,
        );

        const row = container.querySelector('[data-candidate-state="danger"]');
        expect(row).toHaveTextContent('Over 10 h today');
        expect(row).not.toHaveTextContent('Can assign');
        expect(row?.textContent?.match(/12\.2/g)).toHaveLength(1);
        expect(row).toHaveTextContent(/expires soon, /);
        expect(
            screen.getByText(
                '12.2 of 10 h today: the phone will not let them start work.',
            ).parentElement,
        ).toHaveClass('text-danger-strong');
        expect(screen.getByRole('checkbox')).toBeEnabled();
    });

    it('marks someone this job would take past the limit as a danger', () => {
        const message =
            '9.6 h so far today; this 3 h job would take them to about 12.6 h. The limit is 10 h.';
        const { container } = render(
            <PersonnelCandidate
                candidate={person({
                    id: 93,
                    eligible: true,
                    warnings: [
                        {
                            code: 'hos_would_pass_10h',
                            severity: 'danger',
                            message,
                        },
                    ],
                })}
                selected={false}
                canAssign
                onToggle={vi.fn()}
            />,
        );

        const row = container.querySelector('[data-candidate-state="danger"]');
        expect(row).toHaveTextContent('Would pass 10 h today');
        expect(row).not.toHaveTextContent('Can assign');
        expect(screen.getByText(message).parentElement).toHaveClass(
            'text-danger-strong',
        );
        expect(screen.getByRole('checkbox')).toBeEnabled();
    });

    it('does not hold the hours of today against a job on another day', () => {
        const { container } = render(
            <PersonnelCandidate
                candidate={person({
                    id: 92,
                    eligible: true,
                    hos_applies_to_job: false,
                    hos_summary: {
                        shift_active: true,
                        hours_elapsed: 12.2,
                        limit_cap_hours: 10,
                        limit_warning_hours: 9,
                        dole_warning: true,
                        dole_limit_reached: true,
                        fatigue_status: 'critical',
                        current_duty_status: 'Operating',
                    },
                    warnings: [],
                })}
                selected={false}
                canAssign
                onToggle={vi.fn()}
            />,
        );

        const row = container.querySelector(
            '[data-candidate-state="eligible"]',
        );
        expect(row).toHaveTextContent('Can assign');
        expect(row).toHaveTextContent('12.2 / 10 h today');
        expect(row).not.toHaveTextContent('10 h cap');
    });

    it('names the job someone is on now and their other jobs that day', () => {
        const status = { value: 'scheduled', label: 'Scheduled' };
        const day = (reference: string, start: string, end: string) => ({
            job_id: 1,
            reference,
            starts_at: new Date(`2026-12-28T${start}:00`).toISOString(),
            ends_at: new Date(`2026-12-28T${end}:00`).toISOString(),
            status,
        });
        render(
            <PersonnelCandidate
                candidate={person({
                    id: 93,
                    eligible: true,
                    availability: {
                        value: 'on_job_now',
                        label: 'On a job now',
                    },
                    on_job_now: {
                        id: 5,
                        reference: 'DSP-0005',
                        title: 'Lift',
                        status,
                    },
                    jobs_that_day: [
                        day('DSP-0007', '09:00', '12:00'),
                        {
                            ...day('DSP-0008', '09:00', '12:00'),
                            starts_at: null,
                            ends_at: null,
                        },
                    ],
                    jobs_that_day_total: 7,
                })}
                selected={false}
                canAssign
                onToggle={vi.fn()}
            />,
        );

        expect(screen.getByText('On a job now: DSP-0005')).toBeVisible();
        expect(
            screen.getByText(
                'Also that day: DSP-0007 09:00–12:00; DSP-0008, time not set and 5 more',
            ),
        ).toBeVisible();
    });

    it('only shows the selected personnel category', () => {
        render(
            <PersonnelCandidates
                candidates={[]}
                onCandidatesSeen={vi.fn()}
                selectedIds={[]}
                canAssign
                onToggle={vi.fn()}
            />,
        );
        fireEvent.change(screen.getByLabelText('Filter personnel type'), {
            target: { value: 'driver' },
        });
        expect(
            screen.getByText('No drivers are available for this window.'),
        ).toBeInTheDocument();
        expect(
            document.querySelector('[data-empty-categories]'),
        ).not.toHaveTextContent(/crane operators/i);
    });

    it('keeps both crane categories when filtering cranes and hides unrelated equipment', () => {
        render(
            <AssetCandidates
                candidates={[]}
                onCandidatesSeen={vi.fn()}
                selectedIds={[]}
                canAssign
                onToggle={vi.fn()}
                assetCatalogAccess={{ fleet: false, equipment: false }}
            />,
        );
        fireEvent.change(screen.getByLabelText('Filter asset type'), {
            target: { value: 'crane' },
        });
        expect(
            screen.getByText(
                'No cranes or mobile cranes are available for this window.',
            ),
        ).toBeInTheDocument();
        expect(
            document.querySelector('[data-empty-categories]'),
        ).not.toHaveTextContent(/trucks/i);
    });

    it('links Fleet and Equipment catalog shortcuts to web workspace views instead of raw JSON endpoints', () => {
        render(
            <AssetCandidates
                candidates={[
                    asset({
                        id: 91,
                        code: 'TRK-91',
                        name: 'Prime mover',
                        assignment_type: 'truck',
                        assignment_label: 'Truck',
                        subtype: 'prime_mover',
                    }),
                    asset({
                        id: 92,
                        code: 'CRN-92',
                        name: '50T Mobile Crane',
                        assignment_type: 'crane',
                        assignment_label: 'Crane',
                    }),
                ]}
                selectedIds={[]}
                canAssign
                onCandidatesSeen={vi.fn()}
                onToggle={vi.fn()}
                assetCatalogAccess={{ fleet: true, equipment: true }}
            />,
        );

        expect(
            screen.getByRole('link', { name: 'Open fleet asset catalog' }),
        ).toHaveAttribute('href', '/?view=assets&asset_scope=fleet');
        expect(
            screen.getByRole('link', { name: 'Open equipment catalog' }),
        ).toHaveAttribute('href', '/?view=assets&asset_scope=equipment');
    });
});
