import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { PersonnelCandidateRow as PersonnelCandidate } from '@/components/dispatch-detail/personnel-candidate-row';
import { ReassignmentModal } from '@/components/dispatch-detail/reassignment-modal';
import { ResourcePicker } from '@/components/dispatch-detail/resource-picker';
import { isCandidateEvaluationVisit } from '@/components/dispatch-detail/use-dispatch-assignment';
import { ActiveSosContext } from '@/components/sos/active-sos';

const { routerPost } = vi.hoisted(() => ({ routerPost: vi.fn() }));

vi.mock('@inertiajs/react', async () => {
    const actual = await vi.importActual('@inertiajs/react');

    return {
        ...actual,
        usePage: () => ({ props: { auth: { user: { id: 1 } } } }),
        router: {
            reload: vi.fn(),
            post: routerPost,
        },
    };
});

const job = {
    id: 42,
    reference: 'DSP-0042',
    title: 'Harbor lift',
    scheduled_start: '2026-09-08T08:00:00+08:00',
    scheduled_end: '2026-09-08T16:00:00+08:00',
    status: { value: 'draft', label: 'Draft' },
    version: 3,
    personnel_assignments: [],
    asset_assignments: [],
} as any;

const personnelCandidate = {
    id: 7,
    name: 'Jordan Cruz',
    assignment_type: 'driver',
    assignment_label: 'Driver',
    eligible: true,
    reasons: [],
    availability: { value: 'available', label: 'Available' },
    account_status: { value: 'active', label: 'Active' },
    credential: {
        kind: 'driver_license',
        label: 'Driver license valid',
        status: 'valid',
        expires_at: null,
    },
    schedule_conflicts: [],
    already_assigned: false,
} as any;

const assetCandidate = {
    id: 12,
    code: 'TR-104',
    name: 'Harbor truck',
    subtype: 'low bed',
    capacity: '25 t',
    assignment_type: 'truck',
    assignment_label: 'Truck',
    eligible: true,
    reasons: [],
    readiness: { value: 'ready_for_service', label: 'Ready for service' },
    blocking_maintenance_count: 0,
    schedule_conflicts: [],
    already_assigned: false,
} as any;

describe('resource picker', () => {
    it('does not treat candidate partial reloads as leaving staged work', () => {
        expect(
            isCandidateEvaluationVisit({
                method: 'get',
                only: ['asset_candidates'],
            }),
        ).toBe(true);
        expect(
            isCandidateEvaluationVisit({ method: 'post', only: ['job'] }),
        ).toBe(false);
        expect(
            isCandidateEvaluationVisit({ method: 'get', only: ['job'] }),
        ).toBe(false);
    });

    it('requires one compatible replacement and submits it atomically', () => {
        routerPost.mockReset();

        render(
            <ReassignmentModal
                job={job}
                target={{
                    kind: 'personnel',
                    id: 91,
                    name: 'Current Driver',
                    type: 'driver',
                }}
                personnelCandidates={[personnelCandidate]}
                assetCandidates={[]}
                onClose={vi.fn()}
            />,
        );

        const replace = screen.getByRole('button', {
            name: 'Replace operator',
        });
        expect(replace).toBeDisabled();
        expect(
            screen.queryByText('No replacement (end assignment only)'),
        ).not.toBeInTheDocument();

        fireEvent.click(screen.getByLabelText(/Select Jordan Cruz as Driver/));
        expect(replace).toBeEnabled();

        fireEvent.click(replace);

        expect(routerPost).toHaveBeenCalledWith(
            '/operations/dispatch-jobs/42/reassign',
            expect.objectContaining({
                version: 3,
                end_personnel_assignment_ids: [91],
                personnel: [
                    {
                        user_id: 7,
                        assignment_type: 'driver',
                    },
                ],
            }),
            expect.any(Object),
        );
    });

    it('marks a person who declined this job, keeps them selectable and the title in view', () => {
        routerPost.mockReset();
        render(
            <ReassignmentModal
                job={job}
                target={{
                    kind: 'personnel',
                    id: 91,
                    name: 'Noel Castillo',
                    type: 'driver',
                    declined: { reason: 'sick today', responded_at: null },
                }}
                personnelCandidates={[
                    {
                        ...personnelCandidate,
                        declined_this_job: { reason: null, responded_at: null },
                    },
                ]}
                assetCandidates={[]}
                onClose={vi.fn()}
            />,
        );

        const radio = screen.getByLabelText(/Select Jordan Cruz as Driver/);
        const row = radio.closest('li');
        expect(row).toHaveTextContent('Declined this job: no reason given');
        expect(radio).toBeEnabled();
        // Off-screen text inside a row must not make the dialog card scroll.
        expect(row).toHaveClass('relative');
        const title = screen.getByRole('heading', {
            name: 'Replace Noel Castillo',
        });
        const card = title.closest('[tabindex="-1"]');
        expect(card).toHaveClass('overflow-clip');
        expect(card).not.toHaveClass('overflow-hidden');

        fireEvent.click(radio);
        fireEvent.click(
            screen.getByRole('button', { name: 'Assign replacement' }),
        );
        expect(routerPost).toHaveBeenCalledTimes(1);
        expect(routerPost.mock.calls[0][1]).toMatchObject({
            personnel: [{ user_id: 7, assignment_type: 'driver' }],
        });
        expect(routerPost.mock.calls[0][1]).not.toHaveProperty(
            'end_personnel_assignment_ids',
        );
    });

    it('says that a person declined this job and keeps them selectable', () => {
        const onToggle = vi.fn();
        const { rerender } = render(
            <PersonnelCandidate
                candidate={{
                    ...personnelCandidate,
                    declined_this_job: {
                        reason: 'sick today',
                        responded_at: '2026-12-28T02:20:00Z',
                    },
                }}
                selected={false}
                canAssign
                onToggle={onToggle}
            />,
        );
        const row = screen.getByRole('listitem');

        expect(row).toHaveAttribute('data-candidate-state', 'warning');
        expect(row).toHaveTextContent('Declined this job: sick today');
        expect(screen.getByRole('checkbox')).toBeEnabled();
        fireEvent.click(screen.getByRole('checkbox'));
        expect(onToggle).toHaveBeenCalledOnce();

        rerender(
            <PersonnelCandidate
                candidate={{
                    ...personnelCandidate,
                    declined_this_job: { reason: null, responded_at: null },
                }}
                selected={false}
                canAssign
                onToggle={onToggle}
            />,
        );
        expect(screen.getByRole('listitem')).toHaveTextContent(
            'Declined this job: no reason given',
        );

        rerender(
            <PersonnelCandidate
                candidate={{
                    ...personnelCandidate,
                    declined_this_job: null,
                }}
                selected={false}
                canAssign
                onToggle={onToggle}
            />,
        );
        expect(screen.getByRole('listitem')).not.toHaveTextContent(
            'Declined this job',
        );
    });

    it('opens an advised replacement already selected, even when it is outside the loaded page', () => {
        routerPost.mockReset();
        render(
            <ReassignmentModal
                job={job}
                target={{
                    kind: 'personnel',
                    id: 91,
                    name: 'Current Driver',
                    type: 'driver',
                }}
                advicePrefill={{
                    advice_id: 6,
                    option_id: 2,
                    action: 'reassign',
                    resource_kind: 'personnel',
                    replace_assignment_id: 91,
                    candidate: personnelCandidate,
                }}
                personnelCandidates={[personnelCandidate]}
                assetCandidates={[]}
                onClose={vi.fn()}
            />,
        );

        const replace = screen.getByRole('button', {
            name: 'Replace operator',
        });
        expect(replace).toBeEnabled();
        fireEvent.click(replace);
        expect(routerPost).toHaveBeenCalledWith(
            '/operations/dispatch-jobs/42/reassign',
            expect.objectContaining({
                advice_id: 6,
                option_id: 2,
                end_personnel_assignment_ids: [91],
                personnel: [{ user_id: 7, assignment_type: 'driver' }],
            }),
            expect.any(Object),
        );
    });

    it('keeps replacement review focused on one compatible resource type', () => {
        render(
            <ResourcePicker
                open
                job={job}
                target={{
                    kind: 'asset',
                    id: 91,
                    name: 'Current crane',
                    type: 'crane',
                }}
                personnelCandidates={[]}
                assetCandidates={[
                    { ...assetCandidate, assignment_type: 'crane' },
                ]}
                selectedPersonnelIds={[]}
                selectedAssetIds={[]}
                canSelect
                onTogglePersonnel={vi.fn()}
                onToggleAsset={vi.fn()}
                onClose={vi.fn()}
                onConfirm={vi.fn()}
                reason=""
                onReasonChange={vi.fn()}
            />,
        );

        expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
        expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
        expect(screen.getByText(/Compatible type: Crane/)).toBeInTheDocument();
        expect(screen.getByText('1 result')).toBeInTheDocument();
        expect(
            screen.getByText('Results include blocked resources.'),
        ).toBeInTheDocument();
    });

    it('shows a mobile crane as a compatible replacement for a crane assignment', () => {
        render(
            <ResourcePicker
                open
                job={job}
                target={{
                    kind: 'asset',
                    id: 91,
                    name: 'Current crane',
                    type: 'crane',
                }}
                personnelCandidates={[]}
                assetCandidates={[
                    {
                        ...assetCandidate,
                        code: 'MC-104',
                        assignment_type: 'mobile_crane',
                        assignment_label: 'Mobile Crane',
                    },
                ]}
                selectedPersonnelIds={[]}
                selectedAssetIds={[]}
                canSelect
                onTogglePersonnel={vi.fn()}
                onToggleAsset={vi.fn()}
                onClose={vi.fn()}
                onConfirm={vi.fn()}
            />,
        );

        expect(screen.getByText('1 result')).toBeInTheDocument();
        expect(
            screen.getByLabelText(/Select MC-104 Harbor truck/),
        ).toBeEnabled();
    });

    it('normalizes legacy operator assignments to crane operator candidates', () => {
        render(
            <ReassignmentModal
                job={job}
                target={{
                    kind: 'personnel',
                    id: 91,
                    name: 'Current Operator',
                    type: 'operator',
                }}
                personnelCandidates={[
                    {
                        ...personnelCandidate,
                        assignment_type: 'crane_operator',
                    },
                ]}
                assetCandidates={[]}
                onClose={vi.fn()}
            />,
        );

        expect(screen.getByText('1 result')).toBeInTheDocument();
        fireEvent.click(screen.getByLabelText(/Select Jordan Cruz/));
        expect(
            screen.getByRole('button', { name: 'Replace operator' }),
        ).toBeEnabled();
    });

    it.each([
        [
            'draft',
            'Not sent yet: the job goes to the crew when the dispatch is activated. A person you swap is told of the swap now.',
        ],
        [
            'scheduled',
            'Not sent yet: the job goes to the crew when the dispatch is activated. A person you swap is told of the swap now.',
        ],
        [
            'en_route',
            'Crew will be notified of the change immediately on the field app (no extra approval step).',
        ],
    ])('says what the crew is told for a %s dispatch', (value, line) => {
        render(
            <ReassignmentModal
                job={{ ...job, status: { value, label: value } }}
                target={{
                    kind: 'personnel',
                    id: 91,
                    name: 'Current Driver',
                    type: 'driver',
                }}
                personnelCandidates={[personnelCandidate]}
                assetCandidates={[]}
                onClose={vi.fn()}
            />,
        );

        expect(screen.getAllByText(line).length).toBeGreaterThan(0);
        expect(screen.queryAllByText(/immediately/).length > 0).toBe(
            value === 'en_route',
        );
    });

    it.each([
        [
            'would pass 10 h',
            {
                warnings: [
                    {
                        code: 'hos_would_pass_10h',
                        severity: 'danger',
                        message: 'This 3 h job would take them to 12.6 h.',
                    },
                ],
            },
            [],
            'This 3 h job would take them to 12.6 h.',
            'This 3 h job would take them to 12.6 h.',
        ],
        [
            'has an open SOS',
            {},
            [{ worker: { id: 7 } }],
            'SOS',
            'Jordan Cruz has an active SOS',
        ],
    ])(
        'keeps the caution on the row and beside the choice when the person %s',
        (_, extra, incidents, onRow, onReview) => {
            render(
                <ActiveSosContext.Provider value={incidents as any}>
                    <ReassignmentModal
                        job={job}
                        target={{
                            kind: 'personnel',
                            id: 91,
                            name: 'Current Driver',
                            type: 'driver',
                        }}
                        personnelCandidates={[
                            { ...personnelCandidate, ...extra },
                        ]}
                        assetCandidates={[]}
                        onClose={vi.fn()}
                    />
                </ActiveSosContext.Provider>,
            );

            const radio = screen.getByLabelText(/Select Jordan Cruz as Driver/);
            const row = radio.closest('li')!;
            expect(row).toHaveTextContent(onRow);
            fireEvent.click(radio);

            expect(screen.getByRole('complementary')).toHaveTextContent(
                onReview,
            );
            expect(row).toHaveTextContent(onRow);
        },
    );
});
