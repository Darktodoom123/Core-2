import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { shiftIssues } from '@/components/workspace/project-planning/shared';
import {
    DispatchWorkspace,
    ResourceCoverageWorkspace,
} from '@/components/workspace/project-planning-workspace';
import { discardDrafts } from '@/hooks/use-kept-draft';
import type { ProjectPlanningViewModel } from '@/types/workspace';

const post = vi.hoisted(() => vi.fn());
vi.mock('@inertiajs/react', () => ({
    router: { post, get: vi.fn() },
    usePage: () => ({
        url: window.location.pathname + window.location.search,
        props: { errors: {} },
    }),
    Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
        <a href={href} {...props}>
            {children}
        </a>
    ),
}));

function fixture(): ProjectPlanningViewModel {
    return {
        page: 1,
        last_page: 1,
        total: 1,
        can_edit: true,
        can_confirm: true,
        as_of: '2026-09-01T00:00:00Z',
        projects: [
            {
                id: 1,
                name: 'Bridge project',
                source_reference: 'CORE1-100',
                client: 'Contractor',
                site: 'Bridge',
                status: 'approved',
                version: 4,
                approved_version: 3,
                approved_at: '2026-08-30T00:00:00Z',
                phases: [
                    {
                        id: 1,
                        name: 'Lifting',
                        kind: 'operations',
                        starts_at: '2026-09-01T00:00:00Z',
                        ends_at: '2026-12-01T00:00:00Z',
                        coverage: { crane_operator: 1, driver: 0 },
                        allocations: [
                            {
                                id: 1,
                                operational_asset_id: 1,
                                code: 'CR-1',
                                name: 'Crane',
                                kind: 'reservation',
                                status: 'available',
                                starts_at: '2026-09-01T00:00:00Z',
                                ends_at: '2026-12-01T00:00:00Z',
                                notes: null,
                            },
                        ],
                        shifts: [
                            {
                                id: 1,
                                job_id: 1,
                                reference: 'DSP-1',
                                status: 'draft',
                                starts_at: '2026-09-04T07:00:00Z',
                                ends_at: '2026-09-04T15:00:00Z',
                                version: 1,
                                locked: false,
                                confirmed_plan_version: null,
                                personnel: [],
                            },
                        ],
                    },
                ],
            },
        ],
    };
}

beforeEach(() => {
    discardDrafts('');
    window.history.replaceState(
        {},
        '',
        '/?view=dispatch&dispatch_tab=project-plans&phase=1',
    );
    post.mockReset();
    vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({
                data: [
                    {
                        id: 2,
                        name: 'Alex Reyes',
                        eligible: true,
                        reasons: [],
                        commitments: [],
                    },
                ],
                current_page: 1,
                last_page: 1,
                total: 1,
            }),
        }),
    );
});

describe('project planning workflow', () => {
    it('keeps a half-typed coverage record when an SOS takes the screen away, and drops it on Cancel', () => {
        const open = () =>
            render(
                <ResourceCoverageWorkspace planning={fixture()} assets={[]} />,
            );
        const first = open();
        fireEvent.click(
            screen.getByRole('button', { name: 'Add coverage record' }),
        );
        fireEvent.change(screen.getByLabelText('Coverage record name'), {
            target: { value: 'Harbour lift' },
        });
        first.unmount();

        const second = open();
        expect(screen.getByLabelText('Coverage record name')).toHaveValue(
            'Harbour lift',
        );
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        second.unmount();

        open();
        expect(
            screen.queryByLabelText('Coverage record name'),
        ).not.toBeInTheDocument();
        fireEvent.click(
            screen.getByRole('button', { name: 'Add coverage record' }),
        );
        expect(screen.getByLabelText('Coverage record name')).toHaveValue('');
    });

    it('does not bring back a form that was already sent', () => {
        const open = () =>
            render(
                <ResourceCoverageWorkspace planning={fixture()} assets={[]} />,
            );
        const first = open();
        fireEvent.click(
            screen.getByRole('button', { name: 'Add coverage record' }),
        );
        const name = screen.getByLabelText('Coverage record name');
        fireEvent.change(name, { target: { value: 'Harbour lift' } });
        fireEvent.submit(name.closest('form')!);
        expect(post).toHaveBeenCalledOnce();
        first.unmount();

        open();
        expect(
            screen.queryByLabelText('Coverage record name'),
        ).not.toBeInTheDocument();
    });

    it('keeps the form through an SOS after the server refused it', () => {
        const open = () =>
            render(
                <ResourceCoverageWorkspace planning={fixture()} assets={[]} />,
            );
        const first = open();
        fireEvent.click(
            screen.getByRole('button', { name: 'Add coverage record' }),
        );
        const name = screen.getByLabelText('Coverage record name');
        fireEvent.change(name, { target: { value: 'Harbour lift' } });
        fireEvent.submit(name.closest('form')!);
        act(() => post.mock.calls[0][2].onError({ code: 'Already used.' }));
        first.unmount();

        open();
        expect(screen.getByLabelText('Coverage record name')).toHaveValue(
            'Harbour lift',
        );
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    });

    it('presents planning as operational resource coverage with Core 1 context, an h2 heading, and a non-duplicate secondary add button', () => {
        render(<ResourceCoverageWorkspace planning={fixture()} assets={[]} />);

        const heading = screen.getByRole('heading', {
            name: 'Resource coverage',
            level: 2,
        });
        expect(heading).toBeInTheDocument();
        expect(
            screen.queryByRole('heading', { level: 1 }),
        ).not.toBeInTheDocument();

        const addButton = screen.getByRole('button', {
            name: 'Add coverage record',
        });
        expect(addButton).toBeInTheDocument();
        expect(addButton.className).toContain('ui-btn-secondary');
        expect(addButton.className).not.toContain('ui-btn-primary');

        expect(
            screen.getByRole('button', {
                name: /Bridge project.*Work reference: CORE1-100/,
            }),
        ).toBeInTheDocument();
        expect(
            screen.getByText(
                /Core 1 remains the project owner.*Core 2 operational coverage only/,
            ),
        ).toBeInTheDocument();
        expect(screen.queryByText('Project plans')).not.toBeInTheDocument();
    });

    it('hides the previous roles candidates immediately during a role switch', async () => {
        const data = fixture();
        data.projects[0].phases[0].coverage.driver = 1;
        render(
            <DispatchWorkspace
                planning={data}
                assets={[]}
                dispatches={<div>Daily jobs</div>}
            />,
        );
        fireEvent.click(
            screen.getByRole('button', { name: 'Fill crew coverage' }),
        );
        const dialog = screen.getByRole('dialog', {
            name: /Fill crew coverage/,
        });
        expect(
            await within(dialog).findByRole('button', { name: 'Assign' }),
        ).toBeEnabled();
        fireEvent.click(
            within(dialog).getByRole('button', { name: /Drivers/ }),
        );
        expect(
            within(dialog).queryByRole('button', { name: 'Assign' }),
        ).not.toBeInTheDocument();
        expect(
            within(dialog).getByText('Checking availability…'),
        ).toBeInTheDocument();
        expect(
            within(dialog).queryByRole('button', {
                name: 'Remove Alex Reyes from Drivers',
            }),
        ).not.toBeInTheDocument();
    });
    it('lets a coordinator add the first phase to an empty project', () => {
        const data = fixture();
        data.projects[0].phases = [];
        render(
            <DispatchWorkspace
                planning={data}
                assets={[]}
                dispatches={<div>Daily jobs</div>}
            />,
        );
        fireEvent.click(
            screen.getByRole('button', { name: 'Add operating phase' }),
        );
        expect(
            screen.getByRole('dialog', { name: 'Add operating phase' }),
        ).toBeInTheDocument();
        expect(screen.getByLabelText('Operators per shift')).toHaveValue(1);
    });

    it('preserves an open crew editor across refresh and submits the reviewed versions', async () => {
        const data = fixture();
        const view = render(
            <DispatchWorkspace
                planning={data}
                assets={[]}
                dispatches={<div>Daily jobs</div>}
            />,
        );
        fireEvent.click(
            screen.getByRole('button', { name: 'Fill crew coverage' }),
        );
        const dialog = screen.getByRole('dialog', {
            name: /Fill crew coverage/,
        });
        fireEvent.click(
            await within(dialog).findByRole('button', { name: 'Assign' }),
        );
        fireEvent.change(within(dialog).getByLabelText('Crew change reason'), {
            target: { value: 'Replace absent operator' },
        });
        const refreshed = structuredClone(data);
        refreshed.projects[0].version = 5;
        view.rerender(
            <DispatchWorkspace
                planning={refreshed}
                assets={[]}
                dispatches={<div>Daily jobs</div>}
            />,
        );
        expect(
            within(dialog).getByRole('button', {
                name: 'Remove Alex Reyes from Operators',
            }),
        ).toBeInTheDocument();
        fireEvent.click(
            within(dialog).getByRole('button', {
                name: 'Review crew coverage change',
            }),
        );
        expect(
            within(dialog).getByText('All required roles are covered.'),
        ).toBeInTheDocument();
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Confirm crew' }),
        );
        expect(post).toHaveBeenCalledWith(
            '/operations/project-plans/1/shifts/1/roster',
            expect.objectContaining({
                version: 4,
                shift_version: 1,
                personnel: [{ user_id: 2, assignment_type: 'crane_operator' }],
            }),
            expect.any(Object),
        );
    });

    it('requires a new preview after allocation input changes', async () => {
        vi.mocked(fetch).mockResolvedValue({
            ok: true,
            json: async () => ({
                conflicts: [],
                affected_shifts: [{ id: 1, reference: 'DSP-1' }],
                consequence: 'Confirm it again.',
            }),
        } as Response);
        render(
            <DispatchWorkspace
                planning={fixture()}
                assets={[]}
                dispatches={<div>Daily jobs</div>}
            />,
        );
        fireEvent.click(
            screen.getByRole('button', {
                name: /CR-1 · Crane.*Reserved on site/,
            }),
        );
        const dialog = screen.getByRole('dialog', {
            name: /resource coverage/i,
        });
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Review change' }),
        );
        await waitFor(() =>
            expect(
                within(dialog).getByRole('button', {
                    name: 'Confirm resource coverage change',
                }),
            ).toBeEnabled(),
        );
        fireEvent.change(within(dialog).getByLabelText('Notes'), {
            target: { value: 'Changed scope' },
        });
        expect(
            within(dialog).queryByRole('button', {
                name: 'Confirm resource coverage change',
            }),
        ).not.toBeInTheDocument();
        expect(post).not.toHaveBeenCalled();
    });

    it('opens a confirmation modal before confirming a draft baseline', () => {
        const data = fixture();
        data.projects[0].status = 'draft';
        data.projects[0].approved_version = null;
        render(
            <DispatchWorkspace
                planning={data}
                assets={[]}
                dispatches={<div>Daily jobs</div>}
            />,
        );
        const panel = screen.getByRole('dialog', {
            name: 'Lifting · operating phase',
        });

        expect(within(panel).getByText('Not confirmed')).toBeInTheDocument();
        expect(within(panel).queryByText(/approv/i)).not.toBeInTheDocument();
        fireEvent.click(
            within(panel).getByRole('button', { name: 'Confirm baseline' }),
        );
        expect(post).not.toHaveBeenCalled();

        const modal = screen.getByRole('dialog', {
            name: 'Confirm the baseline?',
        });
        expect(
            within(modal).getByText('Bridge project · 1 phase · 1 reservation'),
        ).toBeInTheDocument();
        expect(within(modal).getByText('This will')).toBeInTheDocument();
        expect(
            within(modal).getByText(
                'Recheck every reservation against current bookings',
            ),
        ).toBeInTheDocument();
        expect(
            within(modal).getByText(
                'Record you as the confirmer, with the time',
            ),
        ).toBeInTheDocument();
        expect(
            within(modal).getByText(
                'Let shifts dispatch once their crews are confirmed',
            ),
        ).toBeInTheDocument();
        expect(
            within(modal).getByText('No second approver is needed.'),
        ).toBeInTheDocument();

        const cancelButton = within(modal).getByRole('button', {
            name: 'Cancel',
        });
        expect(cancelButton).toHaveAttribute('data-autofocus');
        fireEvent.click(cancelButton);
        expect(post).not.toHaveBeenCalled();
        expect(
            screen.queryByRole('dialog', { name: 'Confirm the baseline?' }),
        ).not.toBeInTheDocument();

        fireEvent.click(
            within(panel).getByRole('button', { name: 'Confirm baseline' }),
        );
        const reopened = screen.getByRole('dialog', {
            name: 'Confirm the baseline?',
        });
        fireEvent.click(
            within(reopened).getByRole('button', { name: 'Confirm baseline' }),
        );
        expect(post).toHaveBeenCalledWith(
            '/operations/project-plans/1/confirm',
            { version: 4 },
            expect.any(Object),
        );
    });

    it('shows live impact preview and requires a change reason when editing an operating phase', async () => {
        vi.mocked(fetch).mockResolvedValue({
            ok: true,
            json: async () => ({
                affected_dispatches: [
                    {
                        id: 1,
                        reference: 'DSP-1',
                        title: 'Bridge project · Lifting',
                        status: 'draft',
                        scheduled_start: '2026-09-04T07:00:00Z',
                        scheduled_end: '2026-09-04T15:00:00Z',
                    },
                ],
                affected_count: 1,
                reservation_conflicts: [
                    {
                        allocation_id: 1,
                        asset_id: 1,
                        asset_code: 'CR-1',
                        asset_name: 'Crane',
                        kind: 'reservation',
                        starts_at: '2026-09-01T00:00:00Z',
                        ends_at: '2026-12-01T00:00:00Z',
                        reason: 'outside_phase_window',
                        message:
                            'CR-1 · Crane (reservation) falls outside the proposed phase dates.',
                    },
                ],
                baseline_resets_to_draft: true,
                consequence:
                    'This returns the confirmed baseline to Draft until re-confirmed.',
            }),
        } as Response);

        render(
            <DispatchWorkspace
                planning={fixture()}
                assets={[]}
                dispatches={<div>Daily jobs</div>}
            />,
        );

        fireEvent.click(
            screen.getByRole('button', { name: 'Edit operating phase' }),
        );
        const dialog = screen.getByRole('dialog', {
            name: 'Edit operating phase',
        });

        await waitFor(() =>
            expect(
                within(dialog).getByText('1 affected dispatch'),
            ).toBeInTheDocument(),
        );
        expect(within(dialog).getByText('DSP-1 · draft')).toBeInTheDocument();
        expect(
            within(dialog).getByText('1 asset reservation conflict'),
        ).toBeInTheDocument();
        expect(
            within(dialog).getByText(
                'CR-1 · Crane (reservation) falls outside the proposed phase dates.',
            ),
        ).toBeInTheDocument();
        expect(
            within(dialog).getByText(
                'Baseline returns to Draft until re-confirmed (BR-PLN-001)',
            ),
        ).toBeInTheDocument();
        expect(
            within(dialog).getByText('Applies directly (no second approver).'),
        ).toBeInTheDocument();

        const submitButton = within(dialog).getByRole('button', {
            name: 'Apply phase update',
        });
        expect(submitButton).toBeEnabled();
        fireEvent.click(submitButton);

        expect(post).not.toHaveBeenCalled();
        const reasonInput = within(dialog).getByLabelText(/Change reason/i);
        expect(reasonInput).toHaveAttribute('aria-invalid', 'true');
        expect(reasonInput).toHaveFocus();
        expect(within(dialog).getByRole('alert')).toHaveTextContent(
            'Enter a change reason before applying this update.',
        );

        fireEvent.change(reasonInput, {
            target: { value: 'Extend lift window' },
        });
        expect(reasonInput).toHaveAttribute('aria-invalid', 'false');
        expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();

        fireEvent.change(within(dialog).getByLabelText('Ends (local time)'), {
            target: { value: '2026-12-05T00:00' },
        });
        await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2));
        expect(vi.mocked(fetch).mock.calls[1][0]).toContain(
            '/operations/project-plans/1/phases/1/preview?',
        );

        fireEvent.click(submitButton);
        expect(post).toHaveBeenCalledWith(
            '/operations/project-plans/1/phases/1',
            expect.objectContaining({
                change_reason: 'Extend lift window',
                version: 4,
            }),
            expect.any(Object),
        );
    });

    it('shows a confirmed baseline without a confirm action, and hides it from users who cannot confirm', () => {
        const confirmed = render(
            <DispatchWorkspace
                planning={fixture()}
                assets={[]}
                dispatches={<div>Daily jobs</div>}
            />,
        );
        const panel = screen.getByRole('dialog', {
            name: 'Lifting · operating phase',
        });
        expect(within(panel).getByText('Confirmed')).toBeInTheDocument();
        expect(
            within(panel).queryByRole('button', { name: 'Confirm baseline' }),
        ).not.toBeInTheDocument();
        confirmed.unmount();

        const data = fixture();
        data.projects[0].status = 'draft';
        data.can_confirm = false;
        render(
            <DispatchWorkspace
                planning={data}
                assets={[]}
                dispatches={<div>Daily jobs</div>}
            />,
        );
        expect(
            screen.queryByRole('button', { name: 'Confirm baseline' }),
        ).not.toBeInTheDocument();
    });

    it('saves a locked-shift crew change straight away with a reason', async () => {
        const data = fixture();
        data.projects[0].phases[0].shifts[0].locked = true;
        render(
            <DispatchWorkspace
                planning={data}
                assets={[]}
                dispatches={<div>Daily jobs</div>}
            />,
        );
        fireEvent.click(
            screen.getByRole('button', { name: 'Fill crew coverage' }),
        );
        const dialog = screen.getByRole('dialog', {
            name: /Fill crew coverage/,
        });
        fireEvent.click(
            await within(dialog).findByRole('button', { name: 'Assign' }),
        );
        fireEvent.change(within(dialog).getByLabelText('Crew change reason'), {
            target: { value: 'Operator called in sick' },
        });
        fireEvent.click(
            within(dialog).getByRole('button', {
                name: 'Review crew coverage change',
            }),
        );
        expect(
            within(dialog).getByText(
                '24-hour lock: this change applies as soon as you save it, and the reason is recorded.',
            ),
        ).toBeInTheDocument();
        expect(within(dialog).queryByText(/approv/i)).not.toBeInTheDocument();
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Save crew change' }),
        );
        expect(post).toHaveBeenCalledWith(
            '/operations/project-plans/1/shifts/1/roster',
            expect.objectContaining({ reason: 'Operator called in sick' }),
            expect.any(Object),
        );
    });

    it('asks for baseline confirmation and crew reconfirmation without approval wording', () => {
        const plan = fixture().projects[0],
            phase = plan.phases[0],
            shift = phase.shifts[0];
        expect(shiftIssues(plan, phase, shift)).toContain(
            'Reconfirm crew against the current baseline',
        );
        plan.status = 'draft';
        expect(shiftIssues(plan, phase, shift)).toContain(
            'Confirm the baseline',
        );
        expect(
            shiftIssues(plan, phase, shift).some((issue) =>
                /approv/i.test(issue),
            ),
        ).toBe(false);
    });

    it('shows maintenance and rejected personnel as actionable coverage gaps', () => {
        const plan = fixture().projects[0],
            phase = plan.phases[0],
            shift = phase.shifts[0];
        phase.allocations.push({
            ...phase.allocations[0],
            id: 2,
            kind: 'maintenance',
            starts_at: shift.starts_at,
            ends_at: shift.ends_at,
        });
        shift.personnel = [
            {
                user_id: 2,
                name: 'Alex',
                assignment_type: 'crane_operator',
                response: 'rejected',
            },
        ];
        const issues = shiftIssues(plan, phase, shift);
        expect(issues).toContain('Operators 0/1 — fill coverage');
        expect(
            issues.some((issue) => issue.includes('Maintenance interrupts')),
        ).toBe(true);
        shift.status = 'completed';
        expect(shiftIssues(plan, phase, shift)).toEqual([]);
    });
});

describe('coverage timeline accessibility', () => {
    it('groups the scale switch and marks today inside the window', () => {
        render(
            <ResourceCoverageWorkspace
                planning={{ ...fixture(), as_of: '2026-09-15T00:00:00Z' }}
                assets={[]}
            />,
        );

        const scale = screen.getByRole('group', { name: 'Timeline scale' });
        expect(
            within(scale).getByRole('button', { name: 'month' }),
        ).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByText('Today')).toBeInTheDocument();
    });

    it('hides the today marker when today is outside the window', () => {
        render(
            <ResourceCoverageWorkspace
                planning={{ ...fixture(), as_of: '2027-06-01T00:00:00Z' }}
                assets={[]}
            />,
        );

        expect(screen.queryByText('Today')).not.toBeInTheDocument();
    });

    it('gives each timeline row its dates as text, not only a tooltip', () => {
        render(<ResourceCoverageWorkspace planning={fixture()} assets={[]} />);

        const phaseRow = screen.getAllByRole('button', {
            name: /Lifting.* to /,
        })[0];
        expect(phaseRow).toBeInTheDocument();
    });

    it('offers a table view that lists phases and allocations with dates', () => {
        render(<ResourceCoverageWorkspace planning={fixture()} assets={[]} />);

        fireEvent.click(
            within(
                screen.getByRole('group', { name: 'Timeline view' }),
            ).getByRole('button', { name: 'table' }),
        );

        const table = screen.getByRole('table', {
            name: 'Coverage phases and allocations',
        });
        expect(
            within(table).getByRole('columnheader', { name: 'From' }),
        ).toBeInTheDocument();
        expect(within(table).getAllByRole('row').length).toBeGreaterThan(1);
    });
});
