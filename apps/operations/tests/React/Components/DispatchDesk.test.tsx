import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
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
import { DispatchReviewPanel } from '@/components/workspace/dispatch-desk/dispatch-review-panel';
import { readDispatchDeskState } from '@/components/workspace/dispatch-desk/use-dispatch-desk-state';
import type {
    ApprovalViewModel,
    DispatchJobViewModel,
    GptRecommendationViewModel,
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
                        readiness: {
                            state: 'unavailable',
                            reason: 'On leave',
                            roles: [],
                        },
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
        const first: DispatchJobViewModel = {
            ...job(1),
            attention_causes: ['schedule_overlap'],
        };
        const second: DispatchJobViewModel = {
            ...job(2),
            attention_causes: ['schedule_overlap'],
        };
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
        });

        expect(
            approvalConflicts.find((item) => item.type === 'approval'),
        ).toMatchObject({ jobId: undefined });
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
            ...job(17, 'en_route'),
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
            name: 'Delayed: Traffic Congestion, about 45 min expected. Open the delay on DSP-17',
        });
        expect(delayLinks.length).toBeGreaterThan(0);
        delayLinks.forEach((link) => {
            const href = link.getAttribute('href') ?? '';
            expect(href).toMatch(
                /^\/operations\/dispatch-jobs\/17\?return_to=.*#reported-delays$/,
            );
        });
        expect(
            screen.getByRole('button', { name: /DSP-17/ }).querySelector('a'),
        ).toBeNull();
    });

    it('does not silently replace a selected job outside the result page', async () => {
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
        expect(screen.getByText('Opening the dispatch…')).toBeInTheDocument();
        expect(
            await screen.findByText(
                'Selected dispatch is outside these results',
            ),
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
            'Activate locked until crew and equipment are saved',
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

    it('shows the header attention count on the filter and lists every date behind it', async () => {
        window.history.replaceState({}, '', '/?view=dispatch');
        const nextWeek = job(41, 'draft');
        const start = new Date(nextWeek.scheduled_start!);
        start.setDate(start.getDate() + 7);
        nextWeek.scheduled_start = start.toISOString();
        nextWeek.scheduled_end = new Date(
            start.getTime() + 3_600_000,
        ).toISOString();
        const fetchMock = vi.fn().mockImplementation(async (url: string) => ({
            ok: true,
            json: async () => ({
                jobs: url.includes('attention=1') ? [nextWeek] : [job(8)],
                total: 1,
                current_page: 1,
                last_page: 1,
                per_page: 25,
                attention_total: 0,
                needs_assignment_total: 0,
                desk_counts: { in_progress: 0, needs_attention: 1 },
            }),
        }));
        vi.stubGlobal('fetch', fetchMock);

        try {
            render(
                <DispatchDesk
                    jobs={[job(8)]}
                    clients={[]}
                    serviceRequests={[]}
                    rentalHandoffs={[]}
                    capabilities={capabilities()}
                    canCreate={false}
                    refreshing={false}
                    deskCounts={{ in_progress: 0, needs_attention: 1 }}
                />,
            );

            const filter = screen.getByRole('button', {
                name: /Needs attention/,
            });
            expect(filter).toHaveTextContent('Needs attention 1');
            expect(await screen.findByText(/^1 dispatch on /)).toBeVisible();

            fireEvent.click(filter);

            expect(
                await screen.findByText('Needs attention · all dates'),
            ).toBeVisible();
            expect(
                await screen.findByText('1 dispatch across all dates'),
            ).toBeVisible();
            expect(screen.getByText(/DSP-41/)).toBeVisible();

            // A search narrows the list, so the whole-desk number would be wrong.
            fireEvent.change(
                screen.getByPlaceholderText('Job, site or client'),
                { target: { value: 'DSP' } },
            );
            await waitFor(() =>
                expect(
                    screen
                        .getByRole('button', { name: /Needs attention/ })
                        .textContent?.trim(),
                ).toBe('Needs attention'),
            );
            const lastUrl = String(fetchMock.mock.calls.at(-1)?.[0]);
            expect(lastUrl).toContain('attention=1');
            expect(lastUrl).not.toContain('starts_before');
        } finally {
            vi.unstubAllGlobals();
        }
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
        // The When column and, for a phone, the same time under the title.
        expect(
            within(list)
                .getAllByText('09:00–11:00')
                .filter((cell) => cell.tagName === 'TD'),
        ).toHaveLength(2);
        expect(
            within(list).getAllByText('Needs crew and equipment'),
        ).toHaveLength(2);
        expect(within(list).getAllByText(/^draft$/i)).toHaveLength(1);

        fireEvent.click(screen.getByRole('button', { name: /DSP-8/ }));

        expect(window.location.search).toContain('dispatch_job=8');
        const panel = screen.getByRole('region', { name: 'Dispatch details' });
        const checks = within(panel).getByRole('region', {
            name: 'Ready to activate?',
        });
        // Crew, equipment, and that the server has not checked this row yet.
        expect(within(checks).getAllByRole('listitem')).toHaveLength(3);
        expect(within(checks).getByText('Not checked yet')).toBeInTheDocument();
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

    it.each(['List', 'Day', 'Week', 'Month'])(
        'closes an open job card on a phone when %s is chosen',
        (display) => {
            window.history.replaceState({}, '', '/?dispatch_job=7');
            vi.stubGlobal(
                'matchMedia',
                vi.fn(() => ({
                    matches: false,
                    addEventListener: vi.fn(),
                    removeEventListener: vi.fn(),
                })),
            );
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

            const switcher = screen.getByRole('group', {
                name: 'Schedule display',
            });
            fireEvent.click(
                within(switcher).getByRole('button', { name: display }),
            );

            expect(
                screen.queryByRole('button', { name: 'Back to results' }),
            ).not.toBeInTheDocument();
            expect(window.location.search).not.toContain('dispatch_job');
            expect(
                within(switcher).getByRole('button', { name: display }),
            ).toHaveAttribute('aria-pressed', 'true');
            vi.unstubAllGlobals();
        },
    );

    it('keeps the docked card on a wide screen when the display changes', () => {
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

        fireEvent.click(screen.getByRole('button', { name: 'Week' }));

        expect(window.location.search).toContain('dispatch_job=7');
    });

    it('explains filtered-out results and clears the filters', async () => {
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

        // Nothing is said about matches before the search has an answer.
        expect(
            screen.queryByText('No dispatches match these filters'),
        ).not.toBeInTheDocument();
        expect(
            await screen.findByText('No dispatches match these filters'),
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

    it('offers incoming work and today when the selected day is empty', async () => {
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
            await within(list).findByText(/^Nothing scheduled for Tomorrow, /),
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
            await within(
                screen.getByRole('region', { name: 'Dispatch list' }),
            ).findByRole('button', { name: 'Review incoming work (2)' }),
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
                        readiness: {
                            state: 'ready',
                            reason: null,
                            roles: [],
                        },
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
                        readiness: {
                            state: 'unavailable',
                            reason: 'On leave',
                            roles: [],
                        },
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
                        readiness: {
                            state: 'check',
                            reason: 'Availability not recorded',
                            roles: [],
                        },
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
        expect(rows[0]).toHaveTextContent('On leave or unavailable');
        expect(rows[1]).toHaveTextContent('Leave Operator');
        expect(rows[1]).toHaveTextContent('On leave');
        expect(rows[2]).toHaveTextContent('Ready to assign');
        expect(rows[3]).toHaveTextContent('Clear Operator');
        expect(rows[3]).toHaveTextContent('Ready');
        expect(rows[4]).toHaveTextContent('Check availability first');
        expect(rows[5]).toHaveTextContent('Unrecorded Operator');
        expect(rows[5]).toHaveTextContent('Not recorded');
        expect(rows[5]).not.toHaveTextContent('Ready');
    });

    it('wires In progress Late or delayed to dispatch_delayed=1 and shows All history on History tab', () => {
        window.history.replaceState(
            {},
            '',
            '/?view=dispatch&dispatch_view=in-progress',
        );

        render(
            <DispatchDesk
                jobs={[
                    {
                        ...job(11, 'en_route'),
                        status: { value: 'en_route', label: 'En route' },
                    },
                ]}
                clients={[]}
                serviceRequests={[]}
                rentalHandoffs={[]}
                capabilities={capabilities()}
                canCreate={false}
                refreshing={false}
            />,
        );

        fireEvent.click(
            screen.getByRole('button', { name: /Late or delayed/i }),
        );
        expect(window.location.search).toContain('dispatch_delayed=1');
        expect(window.location.search).not.toContain('dispatch_attention=1');

        fireEvent.click(screen.getByRole('button', { name: /History/i }));
        expect(screen.getByText('All history')).toBeInTheDocument();
        expect(screen.queryByText('Last 30 days')).not.toBeInTheDocument();
    });

    it('keeps Activate locked in the review panel when an overlap blocks readiness and avoids Suggested on failed AI advice', () => {
        window.history.replaceState(
            {},
            '',
            '/?view=dispatch&dispatch_view=schedule&dispatch_job=31',
        );

        const jobA = {
            ...job(31, 'draft'),
            reference: 'DSP-31',
            personnel_assignments: [
                {
                    id: 1,
                    user_id: 50,
                    name: 'Rico Mendoza',
                    type: 'crane_operator',
                    response_status: {
                        value: 'accepted' as const,
                        label: 'Accepted',
                    },
                    responded_at: null,
                    response_reason: null,
                },
            ],
            asset_assignments: [
                {
                    id: 2,
                    operational_asset_id: 90,
                    code: 'CRN-90',
                    name: '25T Mobile Crane',
                    type: 'crane',
                    kind: 'crane',
                },
            ],
        };
        const overlappingJob = {
            ...job(32, 'scheduled'),
            reference: 'DSP-32',
            personnel_assignments: [
                {
                    id: 3,
                    user_id: 50,
                    name: 'Rico Mendoza',
                    type: 'crane_operator',
                    response_status: {
                        value: 'accepted' as const,
                        label: 'Accepted',
                    },
                    responded_at: null,
                    response_reason: null,
                },
            ],
        };

        render(
            <DispatchDesk
                jobs={[jobA, overlappingJob]}
                clients={[]}
                serviceRequests={[]}
                rentalHandoffs={[]}
                gptRecommendations={[
                    {
                        id: 401,
                        purpose: 'dispatch_blocker_resolution',
                        context_hash: 'hash-401',
                        status: 'failed',
                        subject_type: 'dispatch_job',
                        subject_id: 31,
                        prompt_summary: null,
                        response_summary: 'Upstream model timed out.',
                        recommendation: { job_version: 1 },
                        blocker_options: [],
                        created_at: '2026-09-05T07:00:00Z',
                        applied_at: null,
                        rejected_at: null,
                    } as unknown as GptRecommendationViewModel,
                ]}
                capabilities={capabilities({
                    blocker_resolution_enabled: true,
                    request_gpt_assistance: true,
                })}
                canCreate={false}
                refreshing={false}
            />,
        );

        const panel = screen.getByRole('region', { name: 'Dispatch details' });
        expect(
            within(panel).getByRole('button', { name: 'Activate' }),
        ).toHaveAttribute('aria-disabled', 'true');
        expect(within(panel).getByText('Unavailable')).toBeInTheDocument();
        expect(within(panel).queryByText('Suggested')).not.toBeInTheDocument();
    });

    it('renders stale HoS shifts as Unclosed shift (>24 h) in DispatchResources', () => {
        render(
            <DispatchResources
                users={[
                    {
                        id: 77,
                        name: 'Stale Shift Operator',
                        role: 'crane_operator',
                        role_label: 'Operator',
                        is_active: true,
                        suspended_at: null,
                        readiness: {
                            state: 'ready',
                            reason: null,
                            roles: [],
                        },
                        availability_status: 'available',
                        has_credentials: true,
                        hos_summary: {
                            shift_active: true,
                            current_duty_status: 'Driving / Transit',
                            hours_elapsed: 560.1,
                            limit_warning_hours: 9,
                            limit_cap_hours: 10,
                            dole_warning: true,
                            dole_limit_reached: true,
                            is_stale: true,
                            fatigue_status: 'violation',
                        },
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

        expect(
            screen.getAllByText(/Unclosed shift \(>24 h\)/).length,
        ).toBeGreaterThan(0);
        expect(screen.getByText('>24 h (unclosed)')).toBeInTheDocument();
        expect(screen.queryByText(/560\.1/)).not.toBeInTheDocument();
    });

    it('hides rejected human notes, expired summaries, and stale-version advice in the review panel', () => {
        window.history.replaceState(
            {},
            '',
            '/?dispatch_view=schedule&dispatch_job=31',
        );
        const targetJob = { ...job(31, 'scheduled'), version: 2 };
        const baseRec = {
            id: 501,
            purpose: 'dispatch_assignment',
            context_hash: 'hash-501',
            subject_type: 'dispatch_job',
            subject_id: 31,
            prompt_summary: null,
            proposed_personnel: [],
            proposed_assets: [],
            conflicts: [],
            model: 'gpt-6-luna',
            cost_usd: null,
            usage: null,
            generated_at: '2026-09-05T07:00:00Z',
            latency_ms: null,
            purge_at: null,
            is_retryable: false,
            error_message: null,
            retry_url: '/operations/gpt-recommendations/501/retry',
            requested_by: { id: 1, name: 'Manager' },
            decided_by: null,
            decided_at: null,
            created_at: '2026-09-05T07:00:00Z',
            is_advisory: true,
        } as unknown as GptRecommendationViewModel;

        const { rerender } = render(
            <DispatchDesk
                jobs={[targetJob]}
                clients={[]}
                serviceRequests={[]}
                rentalHandoffs={[]}
                gptRecommendations={[
                    {
                        ...baseRec,
                        status: 'rejected',
                        is_expired: false,
                        expires_at: '2099-09-05T07:15:00Z',
                        response_summary: 'Manager chose Ben manually',
                        recommendation: { job_version: 2 },
                    },
                ]}
                capabilities={capabilities({ request_gpt_assistance: true })}
                canCreate={false}
                refreshing={false}
            />,
        );

        let panel = screen.getByRole('region', { name: 'Dispatch details' });
        expect(
            within(panel).queryByText('Manager chose Ben manually'),
        ).not.toBeInTheDocument();
        expect(within(panel).queryByText('Suggested')).not.toBeInTheDocument();

        rerender(
            <DispatchDesk
                jobs={[targetJob]}
                clients={[]}
                serviceRequests={[]}
                rentalHandoffs={[]}
                gptRecommendations={[
                    {
                        ...baseRec,
                        status: 'pending_review',
                        is_expired: false,
                        expires_at: '2020-01-01T00:00:00Z',
                        response_summary: 'Expired summary should stay hidden',
                        recommendation: { job_version: 2 },
                    },
                ]}
                capabilities={capabilities({ request_gpt_assistance: true })}
                canCreate={false}
                refreshing={false}
            />,
        );

        panel = screen.getByRole('region', { name: 'Dispatch details' });
        expect(
            within(panel).queryByText('Expired summary should stay hidden'),
        ).not.toBeInTheDocument();
        expect(
            within(panel).getAllByText('Refresh needed').length,
        ).toBeGreaterThan(0);

        rerender(
            <DispatchDesk
                jobs={[targetJob]}
                clients={[]}
                serviceRequests={[]}
                rentalHandoffs={[]}
                gptRecommendations={[
                    {
                        ...baseRec,
                        status: 'pending_review',
                        is_expired: false,
                        expires_at: '2099-01-01T00:00:00Z',
                        response_summary: 'Stale version summary',
                        recommendation: { job_version: 1 },
                    },
                ]}
                capabilities={capabilities({ request_gpt_assistance: true })}
                canCreate={false}
                refreshing={false}
            />,
        );

        panel = screen.getByRole('region', { name: 'Dispatch details' });
        expect(
            within(panel).queryByText('Stale version summary'),
        ).not.toBeInTheDocument();
        expect(within(panel).queryByText('Suggested')).not.toBeInTheDocument();
        expect(
            within(panel).getAllByText('Refresh needed').length,
        ).toBeGreaterThan(0);
    });

    it('updates the advice clock when switching dispatches so already-expired advice is not shown as Suggested (F7-1)', async () => {
        vi.useFakeTimers();

        try {
            vi.setSystemTime(new Date('2026-09-05T07:00:00Z'));

            const jobOne = { ...job(31, 'scheduled'), version: 2 };
            const jobTwo = { ...job(32, 'scheduled'), version: 1 };
            const makeAdvice = (
                id: number,
                subjectId: number,
                jobVersion: number,
                expiresAt: string,
                summary: string,
            ) =>
                ({
                    id,
                    purpose: 'dispatch_assignment',
                    context_hash: `hash-${id}`,
                    subject_type: 'dispatch_job',
                    subject_id: subjectId,
                    status: 'pending_review',
                    is_expired: false,
                    is_stale: false,
                    expires_at: expiresAt,
                    prompt_summary: null,
                    response_summary: summary,
                    recommendation: { job_version: jobVersion },
                    proposed_personnel: [],
                    proposed_assets: [],
                    conflicts: [],
                    model: 'gpt-6-luna',
                    cost_usd: null,
                    usage: null,
                    generated_at: '2026-09-05T06:50:00Z',
                    latency_ms: null,
                    purge_at: null,
                    is_retryable: false,
                    error_message: null,
                    retry_url: `/operations/gpt-recommendations/${id}/retry`,
                    requested_by: { id: 1, name: 'Manager' },
                    decided_by: null,
                    decided_at: null,
                    created_at: '2026-09-05T06:50:00Z',
                    is_advisory: true,
                }) as unknown as GptRecommendationViewModel;

            const recommendations = [
                makeAdvice(
                    601,
                    31,
                    2,
                    '2026-09-05T07:15:00Z',
                    'Fresh summary for job 31',
                ),
                makeAdvice(
                    602,
                    32,
                    1,
                    '2026-09-05T07:05:00Z',
                    'Expired summary for job 32',
                ),
            ];

            const { rerender } = render(
                <DispatchReviewPanel
                    job={jobOne}
                    selectionUnavailable={false}
                    conflicts={[]}
                    returnTo="/?view=dispatch"
                    recommendations={recommendations}
                    capabilities={capabilities({
                        request_gpt_assistance: true,
                    })}
                    onClose={vi.fn()}
                />,
            );

            expect(screen.getByText('Suggested')).toBeInTheDocument();
            expect(
                screen.getByText('Fresh summary for job 31'),
            ).toBeInTheDocument();

            // Advance 6 minutes to 07:06:00Z: job 32 advice expired at 07:05:00Z.
            await act(async () => {
                vi.advanceTimersByTime(6 * 60_000);
            });

            rerender(
                <DispatchReviewPanel
                    job={jobTwo}
                    selectionUnavailable={false}
                    conflicts={[]}
                    returnTo="/?view=dispatch"
                    recommendations={recommendations}
                    capabilities={capabilities({
                        request_gpt_assistance: true,
                    })}
                    onClose={vi.fn()}
                />,
            );

            await act(async () => {
                vi.advanceTimersByTime(10);
            });

            expect(screen.queryByText('Suggested')).not.toBeInTheDocument();
            expect(
                screen.queryByText('Expired summary for job 32'),
            ).not.toBeInTheDocument();
            expect(
                screen.getAllByText('Refresh needed').length,
            ).toBeGreaterThan(0);
        } finally {
            vi.useRealTimers();
        }
    });
});

describe('dispatch review panel AI suggestion (L2-3)', () => {
    const renderPanel = (
        status: DispatchJobViewModel['status']['value'],
        overrides: Partial<WorkspaceCapabilities> = {},
    ) =>
        render(
            <DispatchReviewPanel
                job={job(70, status)}
                selectionUnavailable={false}
                conflicts={[]}
                returnTo="/?view=dispatch"
                recommendations={[]}
                capabilities={capabilities({
                    request_gpt_assistance: true,
                    ...overrides,
                })}
                onClose={vi.fn()}
            />,
        );

    it.each([
        'dispatched',
        'accepted',
        'en_route',
        'arrived',
        'working',
    ] as const)(
        'hides the default AI suggestion once the dispatch is %s',
        (status) => {
            renderPanel(status);
            expect(
                screen.queryByRole('region', { name: 'AI suggestion' }),
            ).not.toBeInTheDocument();
        },
    );

    it.each(['draft', 'pending_approval', 'scheduled'] as const)(
        'shows the default AI suggestion while the dispatch is %s',
        (status) => {
            renderPanel(status);
            expect(
                screen.getByRole('region', { name: 'AI suggestion' }),
            ).toBeInTheDocument();
        },
    );

    it('keeps blocker advice on a working dispatch', () => {
        renderPanel('working', { blocker_resolution_enabled: true });
        expect(
            screen.getByRole('region', { name: 'AI suggestion' }),
        ).toBeInTheDocument();
    });
});
