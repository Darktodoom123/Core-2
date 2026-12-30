import { router } from '@inertiajs/react';
import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ManagerToday } from '@/components/dashboards/today/manager-today';
import type {
    AssetViewModel,
    HandledTodayItemViewModel,
    WorkspaceCapabilities,
    WorkspaceSection,
} from '@/types/workspace';

const dispatches = vi.hoisted(() => ({
    today: { status: 'ready', jobs: [] as unknown[] },
    tomorrow: { status: 'ready', jobs: [] as unknown[] },
}));

vi.mock('@/components/dashboards/manager/use-today-dispatches', () => ({
    useTodayDispatches: ({ dayStart }: { dayStart: number }) =>
        dayStart > Date.now() ? dispatches.tomorrow : dispatches.today,
}));

const hosAsset: AssetViewModel = {
    id: 9,
    code: 'CRN-9',
    name: 'XCMG Crawler Crane',
    kind: 'crane',
    status: { value: 'available', label: 'Available' },
    blocking_work_orders_count: 0,
    maintenance_work_orders: [],
    active_operator: {
        id: 8,
        name: 'Ben Cruz',
        duty_status: 'operating',
        hours_elapsed: 9.2,
    },
    hos: {
        duty_status: 'operating',
        duty_status_label: 'Operating',
        hours_elapsed: 9.2,
        operating_minutes: 552,
        driving_minutes: 30,
        standby_minutes: 45,
        break_minutes: 30,
        limit_counter_minutes: 552,
        fatigue_status: 'warning',
        dole_warning: true,
        duty_history: [
            {
                id: 101,
                previous_duty_status: 'standby',
                previous_duty_status_label: 'Standby',
                new_duty_status: 'operating',
                new_duty_status_label: 'Operating',
                duration_minutes: 120,
                occurred_at: '2026-11-19T05:30:00Z',
                dispatch_job_id: 77,
            },
        ],
    },
} as unknown as AssetViewModel;

const capabilities = {
    forward_fuel: true,
    approve_fuel: true,
    verify_fuel: false,
} as WorkspaceCapabilities;

const availableSections: WorkspaceSection[] = [
    'overview',
    'dispatch',
    'assets',
    'fuel',
];

describe('ManagerToday HoS modal', () => {
    it('opens a read-only HoS modal when clicking View hours, supports Esc close, and navigates via Open unit', async () => {
        const onNavigate = vi.fn();

        render(
            <ManagerToday
                assets={[hosAsset]}
                fuelRequests={[]}
                locations={[]}
                approvals={[]}
                capabilities={{ ...capabilities, decide_approval: true }}
                availableSections={[...availableSections, 'approvals']}
                onNavigate={onNavigate}
            />,
        );

        fireEvent.click(
            screen.getByRole('button', {
                name: 'View hours for Ben Cruz (CRN-9)',
            }),
        );

        const dialog = screen.getByRole('dialog');
        expect(dialog).toHaveAttribute('aria-labelledby');
        expect(
            within(dialog).getByText('Ben Cruz · Hours of Service'),
        ).toBeInTheDocument();
        expect(
            within(dialog).getByText('DOLE Caution (9h+)'),
        ).toBeInTheDocument();
        expect(
            within(dialog).getByText(/9h 12m \(552 min\)/),
        ).toBeInTheDocument();
        expect(
            within(dialog).getByText(
                '540 min (9h) warning · 600 min (10h) cap',
            ),
        ).toBeInTheDocument();
        expect(
            within(dialog).getByText('Standby → Operating'),
        ).toBeInTheDocument();

        const visit = vi.spyOn(router, 'visit').mockImplementation(() => {});
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Open job' }),
        );
        expect(visit).toHaveBeenCalledWith(
            '/operations/dispatch-jobs/77?return_to=%2F',
        );
        visit.mockRestore();

        const closeButton = within(dialog).getByRole('button', {
            name: 'Close',
        });
        expect(closeButton).toHaveAttribute('data-autofocus', '');

        fireEvent.keyDown(window, { key: 'Escape' });
        await waitFor(() => {
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });

        fireEvent.click(
            screen.getByRole('button', {
                name: 'View hours for Ben Cruz (CRN-9)',
            }),
        );
        fireEvent.click(
            within(screen.getByRole('dialog')).getByRole('button', {
                name: 'Open unit',
            }),
        );

        expect(onNavigate).toHaveBeenCalledWith('assets', {
            asset_scope: 'equipment',
            asset_search: 'CRN-9',
        });
        await waitFor(() => {
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });
    });

    it('hydrates live shift data from /operations/operators/{id}/current-shift when opened', async () => {
        const fetchMock = vi.fn().mockResolvedValue({
            ok: true,
            json: () =>
                Promise.resolve({
                    operator: { id: 8, name: 'Ben Cruz' },
                    dole_thresholds: {
                        warning_minutes: 540,
                        cap_minutes: 600,
                    },
                    shift: {
                        duty_status: 'operating',
                        duty_status_label: 'Operating',
                        hours_elapsed: 10.1,
                        operating_minutes: 560,
                        driving_minutes: 45,
                        standby_minutes: 20,
                        break_minutes: 30,
                        limit_counter_minutes: 605,
                        limit_warning_minutes: 540,
                        limit_cap_minutes: 600,
                        fatigue_status: 'violation',
                        dole_warning: true,
                        dole_limit_reached: true,
                        duty_history: [
                            {
                                id: 202,
                                previous_duty_status: 'driving',
                                previous_duty_status_label: 'Driving',
                                new_duty_status: 'operating',
                                new_duty_status_label: 'Operating',
                                duration_minutes: 180,
                                occurred_at: '2026-11-19T06:30:00Z',
                            },
                        ],
                    },
                }),
        });
        vi.stubGlobal('fetch', fetchMock);

        render(
            <ManagerToday
                assets={[hosAsset]}
                fuelRequests={[]}
                locations={[]}
                approvals={[]}
                capabilities={capabilities}
                availableSections={availableSections}
                onNavigate={vi.fn()}
            />,
        );

        fireEvent.click(
            screen.getByRole('button', {
                name: 'View hours for Ben Cruz (CRN-9)',
            }),
        );

        await waitFor(() => {
            expect(fetchMock).toHaveBeenCalledWith(
                '/operations/operators/8/current-shift',
                expect.objectContaining({
                    credentials: 'same-origin',
                    signal: expect.any(AbortSignal),
                }),
            );
        });

        const dialog = screen.getByRole('dialog');
        expect(
            await within(dialog).findByText('Driving → Operating'),
        ).toBeInTheDocument();
        expect(
            within(dialog).getByText(/10h 5m \(605 min\)/),
        ).toBeInTheDocument();
        expect(
            within(dialog).getByText(/10h operating limit reached/i),
        ).toBeInTheDocument();
    });

    it('collapses Handled today into a v3 summary that opens to the list with record actions', () => {
        const onNavigate = vi.fn();
        const handledToday: HandledTodayItemViewModel[] = [
            {
                id: 1,
                action: 'approval.decided',
                label: 'Approval decided',
                subject_type: 'App\\Models\\DispatchJob',
                subject_id: 42,
                summary: 'DSP-42 · Approved',
                occurred_at: '2026-11-19T07:15:00Z',
            },
            {
                id: 2,
                action: 'fuel.approved',
                label: 'Fuel request approved',
                subject_type: 'App\\Models\\FuelRequest',
                subject_id: 9,
                summary: 'FR-9',
                occurred_at: '2026-11-19T06:45:00Z',
            },
        ];

        render(
            <ManagerToday
                assets={[]}
                fuelRequests={[]}
                locations={[]}
                approvals={[]}
                handledToday={handledToday}
                capabilities={{ ...capabilities, decide_approval: true }}
                availableSections={[...availableSections, 'approvals']}
                onNavigate={onNavigate}
            />,
        );

        const toggle = screen.getByRole('button', {
            name: 'Handled today · 2 actions by you',
        });
        expect(toggle).toHaveAttribute('aria-expanded', 'false');
        expect(
            screen.queryByRole('list', { name: 'Handled today' }),
        ).not.toBeInTheDocument();

        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute('aria-expanded', 'true');
        const section = screen.getByRole('list', { name: 'Handled today' });
        expect(
            within(section).getByRole('link', {
                name: 'Open Approval decided: DSP-42 · Approved',
            }),
        ).toHaveAttribute(
            'href',
            '/operations/dispatch-jobs/42?return_to=%2F%3Fview%3Doverview',
        );

        fireEvent.click(
            within(section).getByRole('button', {
                name: 'Open Fuel request approved: FR-9',
            }),
        );
        expect(onNavigate).toHaveBeenCalledWith('fuel', { fuel_request: '9' });
    });

    it('gives only the Next decision hero a gold action, keeps Also waiting actions white, and sums readiness in one line', () => {
        const onNavigate = vi.fn();

        render(
            <ManagerToday
                assets={[
                    {
                        id: 98,
                        code: 'CRN-98',
                        name: 'Blocked Maintenance Crane',
                        kind: 'crane',
                        status: {
                            value: 'under_maintenance',
                            label: 'Under maintenance',
                        },
                        blocking_work_orders_count: 1,
                    } as AssetViewModel,
                    {
                        ...hosAsset,
                        status: { value: 'assigned', label: 'Assigned' },
                    } as AssetViewModel,
                    {
                        id: 99,
                        code: 'CRN-99',
                        name: '50T Tadano Crane',
                        kind: 'tower_crane',
                        status: { value: 'available', label: 'Available' },
                        is_dispatchable: true,
                        blocking_work_orders_count: 0,
                    } as AssetViewModel,
                ]}
                fuelRequests={[]}
                locations={[]}
                approvals={[
                    {
                        id: 501,
                        kind: 'priority_dispatch',
                        status: { value: 'pending', label: 'Pending' },
                        subject: {
                            id: 42,
                            reference: 'DSP-0042',
                            title: 'Night lift approval',
                            site: 'Berth 2',
                            site_notes: null,
                            scheduled_start: '2026-11-22T09:00:00Z',
                            scheduled_end: '2026-11-22T12:00:00Z',
                            priority: {
                                value: 'priority',
                                label: 'Priority',
                            },
                            status: {
                                value: 'pending_approval',
                                label: 'Pending approval',
                            },
                            version: 1,
                        },
                        requester: { id: 2, name: 'Dispatcher' },
                        requested_changes: {
                            personnel: [],
                            assets: [],
                            ended_personnel: [],
                            ended_assets: [],
                        },
                        can_decide: true,
                        decision_blocker: null,
                        created_at: '2026-11-22T08:00:00Z',
                    },
                ]}
                capabilities={{ ...capabilities, decide_approval: true }}
                availableSections={[...availableSections, 'approvals']}
                onNavigate={onNavigate}
            />,
        );

        const hero = screen.getByRole('region', {
            name: /Blocked from dispatch|blocked from dispatch/i,
        });
        expect(hero).toHaveTextContent(/Next decision · 1 of \d/);
        const heroAction = within(hero).getAllByRole('button')[0];
        expect(heroAction.className).toContain('bg-brand');

        const waiting = screen.getByRole('list', { name: 'Also waiting' });
        const rows = within(waiting).getAllByRole('listitem');
        expect(rows.length).toBeGreaterThanOrEqual(1);

        for (const row of rows) {
            const cta = row.querySelector('a, button');
            expect(cta?.className).toContain('bg-surface');
            expect(cta?.className).not.toContain('bg-brand');
        }

        const readiness = screen.getByRole('region', { name: 'Readiness' });
        expect(readiness).toHaveTextContent('Cranes cleared 2/3');
        expect(readiness).toHaveTextContent('1 operator past 9 h');
    });

    it('leaves active SOS to the strip and makes the next non-SOS decision the hero', () => {
        render(
            <ManagerToday
                assets={[hosAsset]}
                fuelRequests={[]}
                locations={[]}
                approvals={[]}
                handledToday={[]}
                activeSosIncidents={[
                    {
                        id: 'sos-1',
                        status: { value: 'active', label: 'Active' },
                        category: {
                            value: 'critical_asset_malfunction',
                            label: 'Critical asset malfunction',
                        },
                        note: null,
                        worker: { id: 8, name: 'Alex Reyes', phone: null },
                        asset: {
                            id: 9,
                            code: 'DEF-CRN-5002',
                            name: '70T Crane',
                        },
                        dispatch: {
                            id: 10,
                            reference: 'DSP-2026-0106',
                            title: 'Chiller lift',
                            site: 'Warehouse 3',
                        },
                        received_at: '2026-11-10T13:28:00Z',
                        device_activated_at: null,
                        acknowledged_at: null,
                        acknowledged_by: null,
                        escalated_at: null,
                        escalation_due_at: '2026-11-10T13:31:00Z',
                        resolved_at: null,
                        resolved_by: null,
                        resolution_code: null,
                        resolution_notes: null,
                        cancelled_at: null,
                        cancellation_reason: null,
                        location: null,
                        delivery_attempts: [],
                        can_acknowledge: true,
                        can_resolve: false,
                        can_cancel: false,
                    },
                ]}
                capabilities={{ ...capabilities, view_sos: true }}
                availableSections={[...availableSections, 'sos']}
                onNavigate={vi.fn()}
            />,
        );

        const hero = screen.getByRole('region', {
            name: 'Operator past 9 h DOLE-OSHC warning',
        });
        expect(hero).toHaveTextContent('Next decision · 1 of 1');
        expect(hero).not.toHaveTextContent('Critical asset malfunction');
        expect(
            screen.queryByRole('list', { name: 'Also waiting' }),
        ).not.toBeInTheDocument();
    });

    it('discloses partial fleet snapshot scope in empty state and ReadinessPanel when assetsTotal exceeds loaded assets', () => {
        render(
            <ManagerToday
                assets={[
                    {
                        id: 99,
                        code: 'CRN-99',
                        name: '50T Tadano Crane',
                        kind: 'crane',
                        status: { value: 'available', label: 'Available' },
                        blocking_work_orders_count: 0,
                        is_dispatchable: true,
                    } as AssetViewModel,
                ]}
                assetsTotal={75}
                fuelRequests={[]}
                locations={[]}
                approvals={[]}
                capabilities={capabilities}
                availableSections={availableSections}
                onNavigate={vi.fn()}
            />,
        );

        expect(
            screen.getByText('Nothing needs you right now'),
        ).toBeInTheDocument();
        expect(
            screen.getByText(/the first 1 of 75 fleet assets/i),
        ).toBeInTheDocument();

        const readiness = screen.getByRole('region', { name: 'Readiness' });
        expect(readiness).toHaveTextContent(
            'Showing 1 of 75 assets in this snapshot. Open Fleet for all units.',
        );
    });
});

describe('ManagerToday decisions about dispatches', () => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setHours(23, 59, 0, 0);
    const declinedJob = {
        id: 6,
        reference: 'DSP-6',
        title: 'Rooftop chiller lift at the north annex',
        client: 'Arcwell Corp.',
        site: 'Pier 4',
        status: { value: 'scheduled', label: 'Scheduled' },
        priority: { value: 'routine', label: 'Routine' },
        requirements: [],
        scheduled_start: start.toISOString(),
        scheduled_end: end.toISOString(),
        personnel_assignments: [],
        asset_assignments: [
            { id: 1, operational_asset_id: 5, code: 'CRN-1', name: 'Crane' },
        ],
        declined_assignments: [
            {
                assignment_id: 1,
                user_id: 9,
                name: 'Noel Castillo',
                type: 'crane_operator',
                type_label: 'Crane operator',
                reason: 'Sick today',
                responded_at: null,
            },
        ],
        attention_causes: ['crew_declined', 'crew_missing'],
    };
    const show = (onNeedCountChange = vi.fn()) => {
        render(
            <ManagerToday
                assets={[hosAsset]}
                fuelRequests={[]}
                locations={[]}
                approvals={[]}
                capabilities={capabilities}
                availableSections={availableSections}
                onNavigate={vi.fn()}
                onNeedCountChange={onNeedCountChange}
            />,
        );

        return onNeedCountChange;
    };

    afterEach(() => {
        dispatches.today = { status: 'ready', jobs: [] };
        dispatches.tomorrow = { status: 'ready', jobs: [] };
    });

    it('puts a declined crew first, once, and counts what it lists', () => {
        dispatches.today = { status: 'ready', jobs: [declinedJob] };
        const onNeedCountChange = show();

        const hero = screen.getByRole('region', {
            name: /^Noel Castillo declined · DSP-6 should have started 00:00$/,
        });
        expect(hero).toHaveTextContent('Next decision · 1 of 2');
        expect(hero).toHaveTextContent('Sick today');
        expect(
            within(hero).getByRole('link', { name: 'Replace crew on DSP-6' }),
        ).toHaveAttribute('href', expect.stringMatching(/#replace-crew$/));
        expect(screen.queryByText(/needs crew/i)).not.toBeInTheDocument();
        expect(
            within(
                screen.getByRole('list', { name: 'Also waiting' }),
            ).getAllByRole('listitem'),
        ).toHaveLength(1);
        expect(onNeedCountChange).toHaveBeenLastCalledWith(2);
    });

    it('never cuts a waiting title, and says which days it checked', () => {
        dispatches.today = { status: 'ready', jobs: [declinedJob] };
        show();

        const title = screen.getByText('Operator past 9 h DOLE-OSHC warning');
        expect(title).not.toHaveClass('truncate');
        expect(
            screen.getByText(/Dispatch lists every date/),
        ).toBeInTheDocument();
    });

    it.each([
        ['loading', 'Checking what needs you…'],
        ['error', 'Some dispatches could not be checked'],
        ['ready', 'Nothing needs you right now'],
    ])('never says all clear when tomorrow is %s', (status, heading) => {
        dispatches.tomorrow = { status, jobs: [] };
        render(
            <ManagerToday
                assets={[]}
                fuelRequests={[]}
                locations={[]}
                approvals={[]}
                capabilities={capabilities}
                availableSections={availableSections}
                onNavigate={vi.fn()}
            />,
        );

        expect(
            screen.getByRole('heading', { name: heading }),
        ).toBeInTheDocument();
    });

    it.each(['today', 'tomorrow'] as const)(
        'never says all clear when a later check of %s failed',
        (day) => {
            dispatches[day] = {
                status: 'ready',
                jobs: [],
                error: 'failed',
            } as (typeof dispatches)[typeof day];
            show();

            expect(
                screen.queryByText(/Dispatches are checked for today/),
            ).not.toBeInTheDocument();
            expect(
                screen.getByText(/Some dispatches could not be checked, so/),
            ).toBeInTheDocument();
        },
    );

    it('puts nothing to press where a row may move until both days are in', () => {
        const handledToday: HandledTodayItemViewModel[] = [
            {
                id: 1,
                action: 'approval.decided',
                label: 'Approval decided',
                subject_type: 'App\\Models\\DispatchJob',
                subject_id: 42,
                summary: 'DSP-42 · Approved',
                occurred_at: '2026-11-19T07:15:00Z',
            },
        ];
        const view = () => (
            <ManagerToday
                assets={[hosAsset]}
                fuelRequests={[]}
                locations={[]}
                approvals={[]}
                capabilities={capabilities}
                availableSections={availableSections}
                onNavigate={vi.fn()}
                handledToday={handledToday}
            />
        );
        dispatches.today = { status: 'ready', jobs: [declinedJob] };
        dispatches.tomorrow = { status: 'loading', jobs: [] };
        const { rerender } = render(view());

        // A safety item that is already known is said at once.
        expect(
            within(
                screen.getByRole('list', { name: 'Already known' }),
            ).getByText('Operator past 9 h DOLE-OSHC warning'),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: /View hours/ }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole('list', { name: 'Also waiting' }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole('heading', { name: /declined/ }),
        ).not.toBeInTheDocument();

        // It sits below the list, which would push it down.
        expect(
            screen.queryByRole('button', { name: /Handled today/ }),
        ).not.toBeInTheDocument();

        dispatches.tomorrow = { status: 'ready', jobs: [] };
        rerender(view());
        expect(
            screen.getByRole('button', { name: /Handled today/ }),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole('list', { name: 'Already known' }),
        ).not.toBeInTheDocument();
        expect(
            screen.getByRole('heading', { name: /declined/ }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: /View hours/ }),
        ).toBeInTheDocument();

        // A later check, such as after midnight, never takes the list away.
        dispatches.tomorrow = { status: 'loading', jobs: [] };
        rerender(view());
        expect(
            screen.getByRole('button', { name: /View hours/ }),
        ).toBeInTheDocument();
    });

    it('shows the list with a note when a day could not be checked', () => {
        dispatches.tomorrow = { status: 'error', jobs: [] };
        show();

        expect(
            screen.getByRole('button', { name: /View hours/ }),
        ).toBeInTheDocument();
    });

    it('gives no count while tomorrow is still being checked', () => {
        dispatches.tomorrow = { status: 'loading', jobs: [] };
        const onNeedCountChange = show();

        expect(screen.getByRole('status')).toHaveTextContent(/^Checking/);
        expect(screen.getByText('Next decision')).toBeInTheDocument();
        expect(onNeedCountChange).toHaveBeenLastCalledWith(0);
    });
});

afterEach(() => {
    vi.unstubAllGlobals();
});
