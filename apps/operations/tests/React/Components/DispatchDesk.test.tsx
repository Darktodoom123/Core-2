import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DispatchDesk } from '@/components/workspace/dispatch-desk';
import {
    deriveDispatchDeskConflicts,
    jobOverlapsDate,
    jobOverlapsPeriod,
    nextActionForJob,
} from '@/components/workspace/dispatch-desk/dispatch-desk-helpers';
import {
    DispatchResources,
    hasResourceOverlap,
    resourceCommitments,
} from '@/components/workspace/dispatch-desk/dispatch-resources';
import { readDispatchDeskState } from '@/components/workspace/dispatch-desk/use-dispatch-desk-state';
import type {
    ApprovalViewModel,
    DispatchJobViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

function capabilities(
    overrides: Partial<WorkspaceCapabilities> = {},
): WorkspaceCapabilities {
    return {
        create_dispatch: false,
        convert_service_request: false,
        create_rental_dispatch: false,
        view_tracking: false,
        forward_fuel: false,
        approve_fuel: false,
        verify_fuel: false,
        decide_approval: false,
        update_asset_status: false,
        safety_lockdown_asset: false,
        inspect_asset: false,
        maintain_asset: false,
        request_gpt_assistance: false,
        decide_gpt_recommendation: false,
        retry_gpt_recommendation: false,
        attachment_policy: {
            owner_type: 'job_report',
            max_bytes: 1,
            max_count: 1,
            accepted_mime_types: [],
        },
        view_asset_reports: false,
        export_reports: false,
        manage_notifications: false,
        view_archive: false,
        restore_dispatch: false,
        view_sos: false,
        respond_sos: false,
        ...overrides,
    };
}

function job(
    id: number,
    status: DispatchJobViewModel['status']['value'] = 'scheduled',
): DispatchJobViewModel {
    const today = new Date();
    const start = new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate(),
        9,
    );
    const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);

    return {
        id,
        reference: `DSP-${id}`,
        client: 'Northwind Logistics',
        title: 'Crane delivery',
        site: 'Makati yard',
        site_notes: null,
        source: null,
        priority: { value: 'routine', label: 'Routine' },
        status: { value: status, label: status.replace('_', ' ') },
        scheduled_start: start.toISOString(),
        scheduled_end: end.toISOString(),
        requirements: ['Operator credential'],
        version: 1,
        updated_at: start.toISOString(),
        personnel_assignments: [],
        asset_assignments: [],
    };
}

describe('dispatch resources', () => {
    const assignment = {
        id: 1,
        user_id: 21,
        name: 'Casey Operator',
        type: 'crane_operator',
        response_status: {
            value: 'pending' as const,
            label: 'Pending response',
        },
        responded_at: null,
        response_reason: null,
    };

    it('keeps undated commitments visible and excludes terminal assignments', () => {
        const active = {
            ...job(1),
            scheduled_start: null,
            scheduled_end: null,
            personnel_assignments: [assignment],
        };
        const completed = {
            ...job(2, 'completed'),
            personnel_assignments: [assignment],
        };
        expect(
            resourceCommitments(
                [active, completed],
                'people',
                21,
                '2026-09-05',
            ),
        ).toEqual([active]);
        expect(
            resourceCommitments([active], 'assets', 21, '2026-09-05'),
        ).toEqual([]);
    });

    it('distinguishes actual overlaps from adjacent assignments', () => {
        const first = job(1);
        const second = job(2);
        expect(hasResourceOverlap([first, second])).toBe(true);
        expect(
            hasResourceOverlap([
                first,
                {
                    ...second,
                    scheduled_start: first.scheduled_end,
                    scheduled_end: new Date(
                        new Date(first.scheduled_end!).getTime() + 3600000,
                    ).toISOString(),
                },
            ]),
        ).toBe(false);
    });

    it('shows personnel availability, searches, and switches to asset records', () => {
        render(
            <DispatchResources
                users={[
                    {
                        id: 21,
                        name: 'Casey Operator',
                        role: 'crane_operator',
                        role_label: 'Operator',
                        is_active: true,
                        suspended_at: null,
                        availability_status: 'on_leave',
                        has_credentials: false,
                    },
                ]}
                assets={[]}
                jobs={[]}
                initialDate="2026-09-05"
                returnTo="/?view=dispatch"
                refreshing={false}
            />,
        );
        expect(screen.getByText('Casey Operator')).toBeInTheDocument();
        expect(screen.getByText('On leave')).toBeInTheDocument();
        fireEvent.change(
            screen.getByRole('searchbox', { name: 'Search people and assets' }),
            { target: { value: 'missing' } },
        );
        expect(
            screen.getByText(
                'No matches. Try another name, role, or asset code.',
            ),
        ).toBeInTheDocument();
        fireEvent.change(
            screen.getByRole('searchbox', { name: 'Search people and assets' }),
            { target: { value: '' } },
        );
        fireEvent.click(screen.getByRole('button', { name: 'Assets' }));
        expect(
            screen.getByText('No asset records are loaded for your access.'),
        ).toBeInTheDocument();
    });

    it('uses the selected dispatch date and identifies a manually different resource date', () => {
        const selected = {
            ...job(31),
            scheduled_start: new Date(2026, 8, 7, 9).toISOString(),
        };
        const props = {
            users: [],
            assets: [],
            jobs: [],
            initialDate: '2026-09-05',
            returnTo: '/?view=dispatch',
            refreshing: false,
        };
        const { rerender } = render(
            <DispatchResources {...props} selectedJob={selected} />,
        );
        const date = screen.getByLabelText('Resource date');
        expect(date).toHaveValue('2026-09-07');

        fireEvent.change(date, { target: { value: '2026-09-09' } });
        expect(
            screen.getByText(
                'This resource date differs from the selected dispatch date.',
            ),
        ).toBeInTheDocument();

        rerender(
            <DispatchResources
                {...props}
                selectedJob={{
                    ...selected,
                    id: 32,
                    scheduled_start: new Date(2026, 8, 8, 9).toISOString(),
                }}
            />,
        );
        expect(date).toHaveValue('2026-09-08');
    });

    it('keeps resource coverage on Assign (v3 M02 has no People & assets button) and lists crew and equipment checks in the panel', () => {
        window.history.replaceState({}, '', '/?dispatch_view=schedule');
        const assigned = {
            ...job(1),
            personnel_assignments: [assignment],
            asset_assignments: [
                {
                    id: 2,
                    operational_asset_id: 3,
                    code: 'CR-21',
                    name: 'Mobile crane',
                    type: 'crane',
                },
            ],
        };
        render(
            <DispatchDesk
                jobs={[assigned]}
                clients={[]}
                serviceRequests={[]}
                rentalHandoffs={[]}
                capabilities={capabilities()}
                canCreate={false}
                refreshing={false}
            />,
        );
        expect(
            screen.queryByRole('button', { name: 'People & assets' }),
        ).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /DSP-1/ }));

        const panel = screen.getByRole('region', { name: 'Dispatch details' });
        const checks = within(panel).getByRole('region', {
            name: 'Ready to activate?',
        });
        expect(within(checks).getByText('Crew')).toBeInTheDocument();
        expect(within(checks).getByText('Equipment')).toBeInTheDocument();
        expect(document.getElementById('dispatch-ai-assistance')).toBeNull();

        const assistance = within(
            within(panel).getByRole('region', { name: 'AI suggestion' }),
        ).getByRole('button', { name: 'Review →' });
        fireEvent.click(assistance);

        expect(assistance).toHaveAttribute('aria-expanded', 'true');
        expect(
            document.getElementById('dispatch-ai-assistance'),
        ).not.toBeNull();
    });
});

describe('dispatch desk URL state', () => {
    it('maps legacy project planning links to resource coverage mode', () => {
        const state = readDispatchDeskState(
            '?dispatch_tab=project-plans&dispatch_job=24&dispatch_date=2026-09-07',
        );

        expect(state.view).toBe('schedule');
        expect(state.mode).toBe('resources');
        expect(state.selectedJobId).toBe(24);
        expect(state.date).toBe('2026-09-07');
    });

    it('opens incoming intake when a service request is supplied', () => {
        const state = readDispatchDeskState('', 42);

        expect(state.view).toBe('incoming');
        expect(state.showIntake).toBe(true);
    });

    it('lets an explicit desk view consume the service request bootstrap context', () => {
        const state = readDispatchDeskState(
            '?serviceRequestId=42&dispatch_view=schedule',
        );

        expect(state.view).toBe('schedule');
        expect(state.showIntake).toBe(false);
    });
});

describe('dispatch desk derived behavior', () => {
    it('detects overnight interval overlap using the full local day window', () => {
        expect(
            jobOverlapsDate(
                {
                    scheduled_start: '2026-09-03T23:00:00',
                    scheduled_end: '2026-09-04T02:00:00',
                },
                '2026-09-04',
            ),
        ).toBe(true);
    });

    it('scopes calendar periods to their complete week and month intervals', () => {
        expect(
            jobOverlapsPeriod(
                {
                    scheduled_start: '2026-09-13T23:00:00',
                    scheduled_end: '2026-09-14T01:00:00',
                },
                '2026-09-09',
                'week',
            ),
        ).toBe(true);
        expect(
            jobOverlapsPeriod(
                {
                    scheduled_start: '2026-08-31T23:00:00',
                    scheduled_end: '2026-09-01T01:00:00',
                },
                '2026-09-15',
                'month',
            ),
        ).toBe(true);
        expect(
            jobOverlapsPeriod(
                {
                    scheduled_start: '2026-10-01T00:00:00',
                    scheduled_end: '2026-10-01T01:00:00',
                },
                '2026-09-15',
                'month',
            ),
        ).toBe(false);
    });

    it('does not surface terminal assignments as live conflicts and maps both overlap jobs', () => {
        const first = job(1);
        const second = job(2);
        const completed = job(3, 'completed');
        first.personnel_assignments = [
            {
                id: 11,
                user_id: 8,
                name: 'A. Operator',
                type: 'operator',
                response_status: { value: 'accepted', label: 'Accepted' },
                responded_at: null,
                response_reason: null,
            },
        ];
        second.personnel_assignments = [...first.personnel_assignments];
        completed.personnel_assignments = [...first.personnel_assignments];

        const conflicts = deriveDispatchDeskConflicts({
            jobs: [first, second, completed],
            assets: [],
            approvals: [],
            gptRecommendations: [],
        });

        expect(
            conflicts.filter((item) => item.type === 'overlap'),
        ).toHaveLength(2);
        expect(conflicts.some((item) => item.jobId === 1)).toBe(true);
        expect(conflicts.some((item) => item.jobId === 2)).toBe(true);
        expect(conflicts.some((item) => item.jobId === 3)).toBe(false);

        const nonJobApproval = {
            id: 12,
            kind: 'fuel_request',
            status: { value: 'pending', label: 'Pending' },
            subject: {
                id: 1,
                reference: 'Fuel #1',
                title: null,
                site: null,
                site_notes: null,
                scheduled_start: null,
                scheduled_end: null,
                priority: null,
                status: null,
                version: null,
            },
            requester: { id: 8, name: 'Dispatcher' },
            requested_changes: {
                personnel: [],
                assets: [],
                ended_personnel: [],
                ended_assets: [],
            },
            can_decide: false,
            decision_blocker: 'Role cannot decide this request.',
            created_at: null,
        } as ApprovalViewModel;

        const approvalConflicts = deriveDispatchDeskConflicts({
            jobs: [first],
            assets: [],
            approvals: [nonJobApproval],
            gptRecommendations: [],
        });

        expect(approvalConflicts[0]?.jobId).toBeUndefined();
    });

    it('prioritizes a pending approval over draft preparation work', () => {
        const approvalConflict = {
            id: 'approval-1',
            type: 'approval' as const,
            severity: 'warning' as const,
            title: 'Pending approval',
            description: 'Approval is pending.',
            actionRequired: 'Review the approval.',
            jobId: 4,
        };

        expect(
            nextActionForJob(job(4, 'draft'), [approvalConflict]).label,
        ).toBe('Review approval');
    });

    it('treats a legacy pending-approval job without a pending approval as ready for activation review', () => {
        expect(nextActionForJob(job(5, 'pending_approval'), []).label).toBe(
            'Review readiness before activation',
        );
    });
});

describe('DispatchDesk', () => {
    it('links a server-received field delay to the authorized job detail record', () => {
        window.history.replaceState({}, '', '/?dispatch_view=schedule');
        const delayedJob: DispatchJobViewModel = {
            ...job(17),
            latest_delay: {
                id: 81,
                context: { value: 'transit', label: 'Driving / Transit' },
                reason: 'traffic',
                reason_label: 'Traffic Congestion',
                estimated_minutes: 45,
                notes: 'Escort convoy moving slowly.',
                reported_at: '2026-09-20T08:15:00+08:00',
                created_at: '2026-09-20T08:16:00+08:00',
                reporter: { id: 4, name: 'A. Operator' },
                asset: { id: 9, code: 'TRK-09', name: 'Prime mover' },
            },
        };

        render(
            <DispatchDesk
                jobs={[delayedJob]}
                clients={[]}
                serviceRequests={[]}
                rentalHandoffs={[]}
                capabilities={capabilities()}
                canCreate={false}
                refreshing={false}
            />,
        );

        const delayLinks = screen.getAllByRole('link', {
            name: 'View reported delay for DSP-17: Traffic Congestion, estimated impact 45 minutes',
        });
        expect(delayLinks.length).toBeGreaterThan(0);
        delayLinks.forEach((link) =>
            expect(link).toHaveAttribute(
                'href',
                '/operations/dispatch-jobs/17#reported-delays',
            ),
        );
        expect(
            screen.getByRole('button', { name: /DSP-17/ }).querySelector('a'),
        ).toBeNull();
    });

    it('does not silently replace a selected job outside the result page', () => {
        window.history.replaceState({}, '', '/?view=dispatch&dispatch_job=999');
        render(
            <DispatchDesk
                jobs={[job(7)]}
                clients={[]}
                serviceRequests={[]}
                rentalHandoffs={[]}
                capabilities={capabilities()}
                canCreate={false}
                refreshing={false}
            />,
        );
        expect(
            screen.getByText('Selected dispatch is outside these results'),
        ).toBeInTheDocument();
    });

    it('renders the task first views and one authoritative review action', () => {
        window.history.replaceState({}, '', '/?view=dispatch');
        render(
            <DispatchDesk
                jobs={[job(7)]}
                clients={[]}
                serviceRequests={[]}
                rentalHandoffs={[]}
                capabilities={capabilities()}
                canCreate={false}
                refreshing={false}
            />,
        );

        expect(
            screen.getByRole('heading', { name: 'Dispatch desk' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: /^Incoming/ }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: /Schedule/ }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: /In progress/ }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: /History/ }),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole('region', { name: 'Dispatch details' }),
        ).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /DSP-7/ }));

        // v3 M02 action bar: one gold action, Activate locked with its reason, More.
        const panel = screen.getByRole('region', { name: 'Dispatch details' });
        const gold = within(panel).getByRole('button', {
            name: 'Assign crew & equipment',
        });
        expect(gold.className).toContain('bg-brand');
        const activate = within(panel).getByRole('button', {
            name: 'Activate',
        });
        expect(activate).toHaveAttribute('aria-disabled', 'true');
        expect(panel).toHaveTextContent(
            'Activate locked until crew + crane are saved',
        );

        fireEvent.click(
            within(panel).getByRole('button', {
                name: 'More actions for DSP-7',
            }),
        );
        expect(
            screen.getByRole('menuitem', { name: 'Open dispatch' }),
        ).toBeInTheDocument();
    });

    it('links draft dispatches with pending approvals to the activation review', () => {
        window.history.replaceState({}, '', '/?dispatch_view=schedule');
        const pendingApproval = {
            id: 91,
            kind: 'dispatch_activation',
            status: { value: 'pending', label: 'Pending' },
            subject: {
                id: 10,
                reference: 'DSP-10',
                title: 'Crane delivery',
                site: 'Makati yard',
                site_notes: null,
                scheduled_start: null,
                scheduled_end: null,
                priority: null,
                status: { value: 'draft', label: 'Draft' },
                version: 1,
            },
            requester: { id: 2, name: 'Operations coordinator' },
            requested_changes: {
                personnel: [],
                assets: [],
                ended_personnel: [],
                ended_assets: [],
            },
            can_decide: true,
            decision_blocker: null,
            created_at: null,
        } as ApprovalViewModel;

        render(
            <DispatchDesk
                jobs={[job(10, 'draft')]}
                clients={[]}
                serviceRequests={[]}
                rentalHandoffs={[]}
                capabilities={capabilities()}
                canCreate={false}
                refreshing={false}
                approvals={[pendingApproval]}
            />,
        );

        expect(
            within(
                screen.getByRole('region', { name: 'Dispatch list' }),
            ).getByText('Review approval'),
        ).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /DSP-10/ }));
        const panel = screen.getByRole('region', { name: 'Dispatch details' });
        expect(
            within(panel).getByRole('button', {
                name: 'Assign crew & equipment',
            }),
        ).toBeInTheDocument();
    });

    it('composes search and attention filters in the URL', () => {
        window.history.replaceState({}, '', '/?view=dispatch');
        render(
            <DispatchDesk
                jobs={[job(8)]}
                clients={[]}
                serviceRequests={[]}
                rentalHandoffs={[]}
                capabilities={capabilities()}
                canCreate={false}
                refreshing={false}
            />,
        );

        fireEvent.change(screen.getByRole('searchbox'), {
            target: { value: 'Makati' },
        });
        fireEvent.click(
            screen.getByRole('button', { name: /Needs attention/ }),
        );

        expect(window.location.search).toContain('dispatch_q=Makati');
        expect(window.location.search).toContain('dispatch_attention=1');
    });

    it('follows browser URL changes without losing the desk view', () => {
        window.history.replaceState({}, '', '/?dispatch_view=schedule');
        render(
            <DispatchDesk
                jobs={[job(9, 'working')]}
                clients={[]}
                serviceRequests={[]}
                rentalHandoffs={[]}
                capabilities={capabilities()}
                canCreate={false}
                refreshing={false}
            />,
        );

        act(() => {
            window.history.pushState({}, '', '/?dispatch_view=in-progress');
            window.dispatchEvent(new PopStateEvent('popstate'));
        });

        expect(
            screen.getByRole('button', { name: /In progress/ }),
        ).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getAllByText('Crane delivery').length).toBeGreaterThan(0);
    });

    it('keeps schedule controls available while resource coverage is active', () => {
        window.history.replaceState(
            {},
            '',
            '/?dispatch_view=schedule&dispatch_mode=resources',
        );
        render(
            <DispatchDesk
                jobs={[]}
                clients={[]}
                serviceRequests={[]}
                rentalHandoffs={[]}
                capabilities={capabilities()}
                canCreate={false}
                refreshing={false}
                resourceCoverage={<div>Coverage surface</div>}
            />,
        );

        expect(
            screen.getByRole('group', { name: 'Schedule display' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'List' }),
        ).toBeInTheDocument();
        expect(screen.getByText('Coverage surface')).toBeInTheDocument();
        expect(
            screen.queryByRole('heading', { name: 'Select a dispatch' }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByLabelText('Selected schedule date'),
        ).not.toBeInTheDocument();
    });

    it('does not expose manual intake controls to a read-only user', () => {
        window.history.replaceState(
            {},
            '',
            '/?dispatch_view=incoming&dispatch_intake_mode=manual',
        );
        render(
            <DispatchDesk
                jobs={[]}
                clients={[]}
                serviceRequests={[]}
                rentalHandoffs={[]}
                capabilities={capabilities()}
                canCreate={false}
                refreshing={false}
            />,
        );

        expect(screen.getByText('Incoming work queue')).toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: /Create direct dispatch/i }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole('button', {
                name: /Submit|Save draft|Create dispatch/i,
            }),
        ).not.toBeInTheDocument();
        expect(screen.queryByRole('form')).not.toBeInTheDocument();
    });

    it('opens the detail panel only for a selection and keeps status beside each reference', () => {
        window.history.replaceState({}, '', '/?dispatch_view=schedule');
        render(
            <DispatchDesk
                jobs={[job(7), job(8, 'draft')]}
                clients={[]}
                serviceRequests={[]}
                rentalHandoffs={[]}
                capabilities={capabilities()}
                canCreate={false}
                refreshing={false}
            />,
        );

        // v3 M02: Status · Dispatch · When; "Needs crew" is a tag beside the status.
        const list = screen.getByRole('region', { name: 'Dispatch list' });
        expect(
            within(list)
                .getAllByRole('columnheader')
                .map((header) => header.textContent),
        ).toEqual(['Status', 'Dispatch', 'When']);
        expect(within(list).getAllByText('09:00–11:00')).toHaveLength(2);
        expect(within(list).getAllByText('Needs crew')).toHaveLength(2);
        expect(within(list).getAllByText(/^draft$/i)).toHaveLength(1);

        fireEvent.click(screen.getByRole('button', { name: /DSP-8/ }));

        expect(window.location.search).toContain('dispatch_job=8');
        const panel = screen.getByRole('region', { name: 'Dispatch details' });
        const checks = within(panel).getByRole('region', {
            name: 'Ready to activate?',
        });
        expect(within(checks).getAllByRole('listitem')).toHaveLength(2);
        expect(within(checks).getByText('Crew')).toBeInTheDocument();
        expect(within(checks).getByText('Equipment')).toBeInTheDocument();
        expect(
            within(panel).getByRole('region', { name: 'Next stage' }),
        ).toHaveTextContent(/Next: Scheduled/);
    });

    it('closes the detail panel and clears the selection from the URL', () => {
        window.history.replaceState({}, '', '/?dispatch_job=7');
        render(
            <DispatchDesk
                jobs={[job(7)]}
                clients={[]}
                serviceRequests={[]}
                rentalHandoffs={[]}
                capabilities={capabilities()}
                canCreate={false}
                refreshing={false}
            />,
        );

        fireEvent.click(
            screen.getByRole('button', { name: 'Close dispatch details' }),
        );

        expect(
            screen.queryByRole('region', { name: 'Dispatch details' }),
        ).not.toBeInTheDocument();
        expect(window.location.search).not.toContain('dispatch_job');
    });

    it('explains filtered-out results and clears the filters', () => {
        window.history.replaceState(
            {},
            '',
            '/?dispatch_view=schedule&dispatch_q=nothing-matches',
        );
        render(
            <DispatchDesk
                jobs={[job(7)]}
                clients={[]}
                serviceRequests={[]}
                rentalHandoffs={[]}
                incomingTotal={2}
                capabilities={capabilities()}
                canCreate={false}
                refreshing={false}
            />,
        );

        expect(
            screen.getByText('No dispatches match these filters'),
        ).toBeInTheDocument();
        expect(screen.queryByText(/Nothing scheduled/)).not.toBeInTheDocument();
        fireEvent.click(
            within(
                screen.getByRole('region', { name: 'Dispatch list' }),
            ).getByRole('button', { name: 'Clear filters' }),
        );

        expect(window.location.search).not.toContain('dispatch_q');
        expect(
            screen.getByRole('button', { name: /DSP-7/ }),
        ).toBeInTheDocument();
    });

    it('offers incoming work and today when the selected day is empty', () => {
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        const key = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
        window.history.replaceState(
            {},
            '',
            `/?dispatch_view=schedule&dispatch_date=${key}`,
        );
        render(
            <DispatchDesk
                jobs={[job(7)]}
                clients={[]}
                serviceRequests={[]}
                rentalHandoffs={[]}
                incomingTotal={2}
                capabilities={capabilities()}
                canCreate={false}
                refreshing={false}
            />,
        );

        const list = screen.getByRole('region', { name: 'Dispatch list' });
        expect(
            within(list).getByText(/^Nothing scheduled for Tomorrow, /),
        ).toBeInTheDocument();
        fireEvent.click(
            within(list).getByRole('button', { name: 'Go to today' }),
        );
        expect(screen.getByText(/^Today, /)).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: /DSP-7/ }),
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Next day' }));
        fireEvent.click(
            within(
                screen.getByRole('region', { name: 'Dispatch list' }),
            ).getByRole('button', { name: 'Review incoming work (2)' }),
        );
        expect(window.location.search).toContain('dispatch_view=incoming');
    });

    it('never renders a date in numeric day and month form', () => {
        window.history.replaceState({}, '', '/?dispatch_job=7');
        render(
            <DispatchDesk
                jobs={[job(7)]}
                clients={[]}
                serviceRequests={[]}
                rentalHandoffs={[]}
                capabilities={capabilities()}
                canCreate={false}
                refreshing={false}
            />,
        );

        expect(screen.getByText(/^Today, /)).toBeInTheDocument();
        expect(document.body.textContent).not.toMatch(
            /\b\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?\b/,
        );
    });

    it('closes an open dispatch review panel on Escape', () => {
        window.history.replaceState({}, '', '/');
        render(
            <DispatchDesk
                jobs={[job(7)]}
                clients={[]}
                serviceRequests={[]}
                rentalHandoffs={[]}
                capabilities={capabilities()}
                canCreate={false}
                refreshing={false}
            />,
        );

        expect(
            screen.queryByRole('region', { name: 'Dispatch details' }),
        ).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /DSP-7/ }));
        expect(
            screen.getByRole('region', { name: 'Dispatch details' }),
        ).toBeInTheDocument();

        fireEvent.keyDown(window, { key: 'Escape' });
        expect(
            screen.queryByRole('region', { name: 'Dispatch details' }),
        ).not.toBeInTheDocument();
    });

    it('keeps the 4 canonical Dispatch tabs across views, shows Schedule-only display switcher, and drives In progress count from server deskCounts', () => {
        window.history.replaceState({}, '', '/?dispatch_view=schedule');
        render(
            <DispatchDesk
                jobs={[job(7)]}
                clients={[]}
                serviceRequests={[]}
                rentalHandoffs={[]}
                incomingTotal={5}
                deskCounts={{ in_progress: 12, needs_attention: 3 }}
                capabilities={capabilities()}
                canCreate={false}
                refreshing={false}
            />,
        );

        const nav = screen.getByRole('navigation', {
            name: 'Dispatch work views',
        });
        expect(
            within(nav).getByRole('button', { name: /Incoming/i }),
        ).toHaveTextContent('5');
        expect(
            within(nav).getByRole('button', { name: /Schedule/i }),
        ).toBeInTheDocument();
        expect(
            within(nav).getByRole('button', { name: /In progress/i }),
        ).toHaveTextContent('12');
        expect(
            within(nav).getByRole('button', { name: /History/i }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('group', { name: 'Schedule display' }),
        ).toBeInTheDocument();

        fireEvent.click(
            within(nav).getByRole('button', { name: /In progress/i }),
        );
        expect(
            screen.queryByRole('group', { name: 'Schedule display' }),
        ).not.toBeInTheDocument();
        expect(
            within(nav).getByRole('button', { name: /Incoming/i }),
        ).toBeInTheDocument();
    });

    it('sorts attention items first and applies full-page roster layout when fullPage is true', () => {
        render(
            <DispatchResources
                users={[
                    {
                        id: 10,
                        name: 'Clear Operator',
                        role: 'crane_operator',
                        role_label: 'Operator',
                        is_active: true,
                        suspended_at: null,
                        availability_status: 'available',
                        has_credentials: true,
                    },
                    {
                        id: 21,
                        name: 'Leave Operator',
                        role: 'crane_operator',
                        role_label: 'Operator',
                        is_active: true,
                        suspended_at: null,
                        availability_status: 'on_leave',
                        has_credentials: false,
                    },
                    {
                        id: 35,
                        name: 'Unrecorded Operator',
                        role: 'crane_operator',
                        role_label: 'Operator',
                        is_active: true,
                        suspended_at: null,
                        availability_status: null,
                        has_credentials: true,
                    },
                ]}
                assets={[]}
                jobs={[]}
                initialDate="2026-09-05"
                returnTo="/?view=assign"
                refreshing={false}
                fullPage
            />,
        );

        const region = screen.getByRole('region', { name: 'Resource results' });
        const rows = within(region).getAllByRole('row').slice(1);
        expect(rows[0]).toHaveTextContent('Ready to assign');
        expect(rows[1]).toHaveTextContent('Clear Operator');
        expect(rows[1]).toHaveTextContent('Ready');
        expect(rows[2]).toHaveTextContent('Unrecorded Operator');
        expect(rows[2]).toHaveTextContent('Not recorded');
        expect(rows[2]).not.toHaveTextContent('Ready');
        expect(rows[3]).toHaveTextContent('On leave / vacation');
        expect(rows[4]).toHaveTextContent('Leave Operator');
        expect(rows[4]).toHaveTextContent('On leave');
    });
});
