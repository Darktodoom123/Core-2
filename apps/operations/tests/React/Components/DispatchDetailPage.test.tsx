import { router } from '@inertiajs/react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DispatchTimelineCard } from '@/components/dispatch-detail/page/dispatch-detail-page-parts';
import { ActiveSosContext } from '@/components/sos/active-sos';
import { discardDrafts } from '@/hooks/use-kept-draft';
import { formatDateTime } from '@/lib/formatters';
import DispatchDetail from '@/pages/dispatch-detail';
import type {
    DispatchDetailPageProps,
    PersonnelCandidateViewModel,
    SosIncidentViewModel,
} from '@/types/workspace';

vi.mock('@/components/workspace/live-workspace-shell', () => ({
    LiveWorkspaceShell: ({
        children,
        pendingApprovalCount,
    }: {
        children: React.ReactNode;
        pendingApprovalCount?: number;
    }) => <div data-dispatch-badge={pendingApprovalCount}>{children}</div>,
}));

type Job = DispatchDetailPageProps['job'];
type Execution = NonNullable<DispatchDetailPageProps['execution']>;

const operator: Job['personnel_assignments'][number] = {
    id: 11,
    user_id: 2,
    name: 'Alex Reyes',
    type: 'crane_operator',
    response_status: { value: 'accepted', label: 'Accepted' },
    responded_at: '2026-12-28T00:12:00Z',
    response_reason: null,
};
const crane: Job['asset_assignments'][number] = {
    id: 21,
    operational_asset_id: 5,
    code: 'CRN-01',
    name: '50T Mobile Crane',
    type: 'crane',
};
const declined: NonNullable<Job['declined_assignments']>[number] = {
    assignment_id: 71,
    user_id: 8,
    name: 'Noel Castillo',
    type: 'crane_operator',
    type_label: 'Crane operator',
    reason: 'sick today',
    responded_at: '2026-12-28T02:20:00Z',
};
const replacement = {
    id: 33,
    name: 'Standby Operator',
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
        expires_at: null,
    },
    schedule_conflicts: [],
    already_assigned: false,
} as PersonnelCandidateViewModel;

function makeJob(overrides: Partial<Job> = {}): Job {
    return {
        id: 42,
        reference: 'DSP-42',
        client: 'Northwind',
        title: 'Girder lift',
        site: 'North Harbor Pier 14',
        site_notes: null,
        source: null,
        priority: { value: 'routine', label: 'Routine' },
        status: { value: 'draft', label: 'Draft' },
        scheduled_start: '2026-12-28T05:42:00Z',
        scheduled_end: '2026-12-28T09:42:00Z',
        requirements: [],
        resource_requirements: {
            personnel: { crane_operator: 1 },
            assets: { crane: 1 },
        },
        version: 3,
        updated_at: null,
        personnel_assignments: [],
        asset_assignments: [],
        ...overrides,
    };
}

function makeExecution(overrides: Partial<Execution> = {}): Execution {
    return {
        status: { value: 'en_route', label: 'En route' },
        updated_at: '2026-12-28T01:00:00Z',
        milestones: [],
        issues: [],
        site: {
            name: 'North Harbor Pier 14',
            notes: null,
            planned_coordinates: null,
            latest_location: null,
        },
        completion_record: null,
        activity: [],
        ...overrides,
    };
}

const capabilities: DispatchDetailPageProps['capabilities'] = {
    assign_resources: true,
    reassign_resources: true,
    view_assignment_candidates: true,
    activate: true,
    update_dispatch: true,
    reschedule: true,
    update_requirements: true,
    cancel: true,
    reopen: false,
    archive: false,
    restore: false,
};
const notReady = {
    ready: false,
    blockers: [
        'Assign at least one active field worker.',
        'Assign at least one active asset.',
    ],
};

function page(overrides: Partial<DispatchDetailPageProps> = {}) {
    return (
        <DispatchDetail
            job={makeJob()}
            personnel_candidates={[]}
            asset_candidates={[]}
            activation={notReady}
            execution={null}
            capabilities={capabilities}
            {...overrides}
        />
    );
}

function primaryButtons(): string[] {
    return Array.from(
        document
            .querySelectorAll<HTMLElement>('main, body')[0]
            .querySelectorAll('.ui-btn-primary'),
    ).map((button) => button.textContent?.trim() ?? '');
}

function openMore() {
    fireEvent.click(
        screen.getByRole('button', { name: 'More dispatch actions' }),
    );

    return screen.getByRole('menu');
}

beforeEach(() => {
    window.history.replaceState({}, '', '/operations/dispatch-jobs/42');
    vi.stubGlobal(
        'matchMedia',
        vi.fn(() => ({
            matches: false,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        })),
    );
    vi.stubGlobal(
        'fetch',
        vi.fn(() => Promise.reject(new Error('offline'))),
    );
    vi.mocked(router.post).mockClear();
});

afterEach(() => {
    discardDrafts('');
    vi.unstubAllGlobals();
});

describe('dispatch detail before activation', () => {
    it('passes the shell the count of dispatches that need action', () => {
        render(
            page({
                badges: {
                    pending_approvals: 7,
                    dispatch_needs_action: {
                        total: 3,
                        incoming: 1,
                        declined: 1,
                        delayed: 1,
                    },
                } as DispatchDetailPageProps['badges'],
            }),
        );

        expect(document.querySelector('[data-dispatch-badge]')).toHaveAttribute(
            'data-dispatch-badge',
            '3',
        );
    });

    it('offers one gold action with the reason, and everything else in More', async () => {
        render(page());

        expect(primaryButtons()).toEqual(['Assign crew & equipment']);
        const assign = screen.getByRole('button', {
            name: 'Assign crew & equipment',
        });
        expect(assign.closest('#activate')).not.toBeNull();
        expect(assign).toHaveAccessibleDescription(
            "Can't activate yet: crew and equipment missing.",
        );
        expect(
            screen.queryByRole('button', { name: /^Activate/ }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: 'Reschedule' }),
        ).not.toBeInTheDocument();

        const menu = openMore();
        expect(
            within(menu)
                .getAllByRole('menuitem')
                .map((item) => item.textContent),
        ).toEqual([
            'Edit requirements',
            'Change date and time',
            'Cancel dispatch…',
        ]);
    });

    it('activates through the confirm dialog when every check has passed', () => {
        render(
            page({
                job: makeJob({
                    personnel_assignments: [operator],
                    asset_assignments: [crane],
                }),
                activation: { ready: true, blockers: [] },
            }),
        );

        expect(primaryButtons()).toEqual(['Activate dispatch']);
        fireEvent.click(
            screen.getByRole('button', { name: 'Activate dispatch' }),
        );
        expect(
            screen.getByRole('dialog', { name: 'Activate DSP-42?' }),
        ).toBeInTheDocument();
        expect(router.post).not.toHaveBeenCalled();
    });

    it('opens the cancel dialog directly from More, with one Cancel trigger on the page', async () => {
        render(page());
        expect(
            screen.queryByRole('button', { name: 'Cancel dispatch…' }),
        ).not.toBeInTheDocument();

        fireEvent.click(
            within(openMore()).getByRole('menuitem', {
                name: 'Cancel dispatch…',
            }),
        );

        const dialog = await screen.findByRole('dialog', {
            name: 'Cancel DSP-42?',
        });
        expect(
            within(dialog).getByRole('button', { name: 'Keep dispatch' }),
        ).toHaveFocus();
    });

    it('moves through More with the keyboard and returns focus on Escape', () => {
        render(page());
        const trigger = screen.getByRole('button', {
            name: 'More dispatch actions',
        });
        trigger.focus();
        fireEvent.keyDown(trigger, { key: 'ArrowDown' });

        const menu = screen.getByRole('menu');
        const items = within(menu).getAllByRole('menuitem');
        expect(items[0]).toHaveFocus();
        fireEvent.keyDown(items[0], { key: 'ArrowDown' });
        expect(items[1]).toHaveFocus();
        fireEvent.keyDown(items[1], { key: 'End' });
        expect(items[items.length - 1]).toHaveFocus();
        fireEvent.keyDown(items[items.length - 1], { key: 'Escape' });
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
        expect(trigger).toHaveFocus();
    });

    it('lists every saved unit and person when only one unit is blocked', () => {
        const blocker =
            'TRK-02 is not currently safe for dispatch: Inspection required.';
        const job = makeJob({
            personnel_assignments: [
                operator,
                { ...operator, id: 12, user_id: 3, name: 'Jordan Cruz' },
            ],
            asset_assignments: [
                crane,
                { ...crane, id: 22, operational_asset_id: 6, code: 'TRK-02' },
            ],
        });
        const { unmount } = render(
            page({ job, activation: { ready: false, blockers: [blocker] } }),
        );
        const readiness = screen.getByRole('region', { name: 'Readiness' });

        expect(within(readiness).getByText(blocker)).toBeInTheDocument();
        expect(readiness).toHaveTextContent('Alex Reyes and Jordan Cruz');
        expect(
            within(readiness).getByText('CRN-01 and TRK-02'),
        ).toBeInTheDocument();
        unmount();

        window.history.replaceState(
            {},
            '',
            '/operations/dispatch-jobs/42#assignment-summary',
        );
        render(
            page({ job, activation: { ready: false, blockers: [blocker] } }),
        );
        const summary = screen.getByRole('region', {
            name: 'Assignment summary',
        });
        expect(
            Array.from(
                summary.querySelectorAll('[data-assignment-state="saved"]'),
            ).map((row) => row.querySelector('span span')?.textContent),
        ).toEqual(['Alex Reyes', 'Jordan Cruz', 'CRN-01', 'TRK-02']);
        expect(within(summary).getByText(blocker)).toBeInTheDocument();
    });

    it('shows what is free while a dispatch is moved', () => {
        render(page());
        fireEvent.click(
            within(openMore()).getByRole('menuitem', {
                name: 'Change date and time',
            }),
        );

        expect(
            within(screen.getByRole('dialog')).getByRole('region', {
                name: 'Availability',
            }),
        ).toHaveTextContent('Checking who and what is free');
    });

    it('changes the date and time of a draft from the assign view', () => {
        window.history.replaceState(
            {},
            '',
            '/operations/dispatch-jobs/42#assignment-summary',
        );
        render(page());

        fireEvent.click(
            within(openMore()).getByRole('menuitem', {
                name: 'Change date and time',
            }),
        );

        expect(
            screen.getByRole('dialog', {
                name: 'Change date and time for DSP-42',
            }),
        ).toBeInTheDocument();
    });

    it('never lets a refused date change overwrite the newer one', () => {
        const { rerender } = render(page());
        fireEvent.click(
            within(openMore()).getByRole('menuitem', {
                name: 'Change date and time',
            }),
        );
        const save = () =>
            fireEvent.submit(screen.getByRole('dialog').querySelector('form')!);
        const sentVersions = () =>
            vi
                .mocked(router.patch)
                .mock.calls.map(
                    ([, data]) => (data as { version: number }).version,
                );
        const opened = makeJob().version;
        vi.mocked(router.patch).mockClear();

        save();
        const options = vi.mocked(router.patch).mock.calls[0][2]!;
        act(() => {
            // The refusal brings the newer dispatch with it.
            rerender(
                page({
                    job: makeJob({
                        version: opened + 1,
                        scheduled_start: '2027-01-05T06:00:00Z',
                        scheduled_end: '2027-01-05T08:00:00Z',
                    }),
                }),
            );
            options.onError?.({ version: 'Changed on another device.' });
            options.onFinish?.({} as never);
        });
        expect(screen.getByRole('dialog')).toHaveTextContent(
            /Not saved: someone else changed this dispatch/,
        );

        save();
        expect(sentVersions()).toEqual([opened, opened]);
        act(() => {
            const again = vi.mocked(router.patch).mock.calls[1][2]!;
            again.onError?.({ version: 'Changed on another device.' });
            again.onFinish?.({} as never);
        });

        fireEvent.click(
            screen.getByRole('button', {
                name: 'Start again from the latest times',
            }),
        );
        save();
        expect(sentVersions()).toEqual([opened, opened, opened + 1]);
        expect(vi.mocked(router.patch).mock.calls[2][1]).toMatchObject({
            scheduled_start: '2027-01-05T06:00:00.000Z',
        });
    });

    it('offers no date change on the assign view when the server refuses it', () => {
        window.history.replaceState(
            {},
            '',
            '/operations/dispatch-jobs/42#assignment-summary',
        );
        render(page({ capabilities: { ...capabilities, reschedule: false } }));

        expect(
            screen.queryByRole('button', { name: 'More dispatch actions' }),
        ).not.toBeInTheDocument();
    });

    const passesLimit =
        '9.6 h so far today; this 3 h job would take them to about 12.6 h. The limit is 10 h.';

    it.each([
        [
            'would pass 10 h',
            {
                warnings: [
                    {
                        code: 'hos_would_pass_10h',
                        severity: 'danger',
                        message: passesLimit,
                    },
                ],
            },
            [],
            `Standby Operator: ${passesLimit}`,
        ],
        [
            'has an open SOS',
            {},
            [{ worker: { id: 33 } } as SosIncidentViewModel],
            'Standby Operator has an active SOS',
        ],
    ])(
        'says beside Save that a picked person %s, and still allows saving',
        (_, extra, incidents, line) => {
            window.history.replaceState(
                {},
                '',
                '/operations/dispatch-jobs/42#assignment-summary',
            );
            render(
                <ActiveSosContext.Provider value={incidents}>
                    {page({
                        personnel_candidates: [
                            {
                                ...replacement,
                                ...extra,
                            } as PersonnelCandidateViewModel,
                        ],
                    })}
                </ActiveSosContext.Provider>,
            );
            fireEvent.click(
                screen.getByRole('checkbox', { name: /Standby Operator/ }),
            );

            const saves = screen.getAllByRole('button', {
                name: 'Save assignment',
            });
            // The summary card and the phone bar.
            expect(saves).toHaveLength(2);
            saves.forEach((save) => {
                expect(save).toBeEnabled();
                expect(save.getAttribute('aria-describedby')).toBeTruthy();
                expect(
                    save
                        .getAttribute('aria-describedby')!
                        .split(' ')
                        .map((id) => document.getElementById(id)?.textContent)
                        .join(' '),
                ).toContain(line);
            });
        },
    );

    it('keeps the danger linked to Save with the phone checklist open', () => {
        window.history.replaceState(
            {},
            '',
            '/operations/dispatch-jobs/42#assignment-summary',
        );
        render(
            page({
                personnel_candidates: [
                    {
                        ...replacement,
                        warnings: [
                            {
                                code: 'hos_would_pass_10h',
                                severity: 'danger',
                                message: passesLimit,
                            },
                        ],
                    } as PersonnelCandidateViewModel,
                ],
            }),
        );
        fireEvent.click(
            screen.getByRole('checkbox', { name: /Standby Operator/ }),
        );
        fireEvent.click(screen.getByRole('button', { name: /Show checklist/ }));

        const bar = document.getElementById('mobile-assignment-action-bar')!;
        expect(
            within(bar).getByRole('button', { name: 'Save assignment' }),
        ).toHaveAccessibleDescription(
            expect.stringContaining(passesLimit) as unknown as string,
        );
    });

    it.each([
        ['nothing is chosen', makeJob(), notReady, 'Skip to crew', 'People'],
        [
            'equipment is still missing',
            makeJob({ personnel_assignments: [operator] }),
            { ready: false, blockers: ['Assign at least one active asset.'] },
            'Skip to equipment',
            'Equipment',
        ],
    ])(
        'skips to what is missing, not to a locked button, when %s',
        (_, job, activation, name, heading) => {
            window.history.replaceState(
                {},
                '',
                '/operations/dispatch-jobs/42#assignment-summary',
            );
            render(page({ job, activation }));

            expect(
                screen.queryByRole('button', {
                    name: 'Skip to the main action',
                }),
            ).not.toBeInTheDocument();
            fireEvent.click(screen.getByRole('button', { name }));

            expect(document.activeElement).toBe(
                screen.getByRole('heading', { name: heading, level: 2 }),
            );
        },
    );

    it('sets a missing schedule from the gold action', () => {
        render(
            page({
                job: makeJob({ scheduled_start: null, scheduled_end: null }),
                capabilities: { ...capabilities, assign_resources: false },
            }),
        );

        expect(primaryButtons()).toEqual(['Set schedule']);
        fireEvent.click(screen.getByRole('button', { name: 'Set schedule' }));
        expect(
            screen.getByRole('dialog', { name: 'Set schedule for DSP-42' }),
        ).toBeInTheDocument();
    });

    it('shows the schedule once and no card that only says nothing is recorded', () => {
        render(page({ timeline: [] }));

        expect(screen.getAllByText(/13:42|05:42/)).toHaveLength(1);
        expect(screen.queryByText('Window')).not.toBeInTheDocument();
        expect(
            screen.queryByRole('heading', { name: /Timeline/ }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByText('Nothing recorded yet.'),
        ).not.toBeInTheDocument();
    });

    it('says in one line that the site has no pin and never shows weather for it', () => {
        render(page());

        expect(screen.getByText('Site pin not set')).toBeInTheDocument();
        expect(
            screen.queryByRole('group', { name: 'Weather observation' }),
        ).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Set site pin' }));
        expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    it('shows weather for a pinned site only', async () => {
        render(
            page({
                job: makeJob({
                    site_latitude: 14.6,
                    site_longitude: 120.95,
                }),
            }),
        );

        expect(screen.queryByText('Site pin not set')).not.toBeInTheDocument();
        expect(
            screen.getByRole('group', { name: 'Weather observation' }),
        ).toBeInTheDocument();
        expect(
            await screen.findByText(/Open-Meteo weather is unavailable/),
        ).toBeInTheDocument();
        expect(
            within(openMore()).getByRole('menuitem', {
                name: 'Change site pin',
            }),
        ).toBeInTheDocument();
    });

    it('says who declined on the assign view and asks for that role first', () => {
        window.history.replaceState(
            {},
            '',
            '/operations/dispatch-jobs/42#assignment-summary',
        );
        render(
            page({
                job: makeJob({
                    resource_requirements: null,
                    declined_assignments: [declined],
                }),
                personnel_candidates: [
                    {
                        ...replacement,
                        id: 50,
                        name: 'Dina Driver',
                        assignment_type: 'driver',
                        assignment_label: 'Driver',
                    } as PersonnelCandidateViewModel,
                    replacement,
                ],
            }),
        );
        act(() => {
            window.dispatchEvent(new HashChangeEvent('hashchange'));
        });

        const people = document.querySelector<HTMLElement>('#crew-candidates')!;
        expect(people).toHaveTextContent(
            /Noel Castillo \(crane operator\) declined .*“sick today”/,
        );
        expect(
            within(people).getByLabelText('Filter personnel type'),
        ).toHaveValue('crane_operator');
        expect(within(people).queryByText('Dina Driver')).toBeNull();
        expect(screen.getAllByText('Needs 1 crane operator')).not.toHaveLength(
            0,
        );
    });

    it('names time, site, crew, units and cautions before activating', () => {
        render(
            page({
                job: makeJob({
                    personnel_assignments: [operator],
                    asset_assignments: [crane],
                }),
                activation: {
                    ready: true,
                    blockers: [],
                    warnings: [
                        {
                            user_id: 2,
                            name: 'Alex Reyes',
                            code: 'open_sos',
                            severity: 'danger',
                            message: 'SOS active',
                            summary: 'Alex Reyes has an active SOS',
                        },
                    ],
                },
            }),
        );

        expect(
            document.querySelector('#activate-lock-reason'),
        ).toHaveTextContent(/^Alex Reyes has an active SOS\.$/);
        fireEvent.click(
            screen.getByRole('button', { name: 'Activate dispatch' }),
        );
        const dialog = screen.getByRole('dialog', { name: 'Activate DSP-42?' });
        [
            '13:42–17:42',
            'North Harbor Pier 14',
            'Alex Reyes (crane operator)',
            'CRN-01 (50T Mobile Crane)',
            'Alex Reyes has an active SOS',
        ].forEach((text) => expect(dialog).toHaveTextContent(text));
    });

    describe('someone over the 10 h limit', () => {
        const overLimit = {
            user_id: 2,
            name: 'Alex Reyes',
            code: 'hos_cap_reached_10h' as const,
            severity: 'danger' as const,
            message:
                '12.2 of 10 h today: the phone will not let them start work.',
            summary: 'Alex Reyes is over the 10 h limit today',
        };
        const line = `Alex Reyes: ${overLimit.message}`;
        const saved = makeJob({
            personnel_assignments: [operator],
            asset_assignments: [crane],
        });

        it('is said in the readiness line, beside the button and first in the dialog', () => {
            render(
                page({
                    job: saved,
                    activation: {
                        ready: true,
                        blockers: [],
                        warnings: [overLimit],
                    },
                }),
            );

            const crew = document.querySelector('[data-check="crew"]')!;
            expect(crew.querySelector('p')).toHaveTextContent(line);
            const reason = document.querySelector('#activate-lock-reason')!;
            expect(reason).toHaveTextContent(
                'Alex Reyes is over the 10 h limit today.',
            );
            expect(reason).toHaveClass('text-danger-strong');
            expect(document.body).not.toHaveTextContent(
                /Nothing blocks activation|Every check has passed/,
            );

            fireEvent.click(
                screen.getByRole('button', { name: 'Activate dispatch' }),
            );
            const dialog = screen.getByRole('dialog', {
                name: 'Activate DSP-42?',
            });
            expect(
                within(dialog).getByRole('list', { name: 'Crew dangers' }),
            ).toHaveTextContent(line);
            expect(
                within(dialog).getByRole('button', { name: 'Activate anyway' }),
            ).toBeVisible();
            expect(
                within(dialog).getByRole('button', { name: 'Cancel' }),
            ).toHaveFocus();
        });
    });

    it('lists crew and unit changes, and nothing while there are none', () => {
        const { rerender } = render(page());
        expect(screen.queryByText(/^Activity log/)).toBeNull();

        rerender(
            page({
                assignment_activity: [
                    {
                        id: 'crew-declined-71',
                        kind: 'crew',
                        title: 'Noel Castillo declined: sick today',
                        detail: null,
                        recorded_at: '2026-12-28T02:20:00Z',
                    },
                ],
            }),
        );
        expect(screen.getByText('Activity log (1)')).toBeVisible();
        expect(
            within(
                screen.getByRole('list', {
                    name: 'Activity log',
                    hidden: true,
                }),
            ).getByText('Noel Castillo declined: sick today'),
        ).toBeInTheDocument();
    });

    it('names an unreplaced decline and leads to the assign view', () => {
        render(page({ job: makeJob({ declined_assignments: [declined] }) }));

        const line = screen.getByText(
            /Noel Castillo \(crane operator\) declined/,
        );
        expect(line).toHaveTextContent('“sick today”');
        // One way in: the gold button leads to the same place.
        expect(
            screen.queryByRole('button', { name: 'Replace crew' }),
        ).not.toBeInTheDocument();
        fireEvent.click(
            screen.getByRole('button', { name: 'Assign crew & equipment' }),
        );
        expect(window.location.hash).toBe('#assignment-summary');
        expect(primaryButtons().length).toBeGreaterThan(0);
        expect(
            screen.getByRole('region', { name: 'Assignment summary' }),
        ).toBeInTheDocument();
    });
});

describe('assign view', () => {
    beforeEach(() => {
        window.history.replaceState(
            {},
            '',
            '/operations/dispatch-jobs/42#assignment-summary',
        );
    });

    it('keeps the written requirements in sight while choosing', () => {
        render(
            page({
                job: makeJob({
                    requirements: ['Certified crane operator', '50T crane'],
                }),
            }),
        );

        expect(
            within(
                screen.getByRole('region', { name: 'Assignment summary' }),
            ).getByText(/Certified crane operator; 50T crane/),
        ).toBeInTheDocument();
    });

    it('says what the job needs once, in the checklist beside Save', () => {
        render(page());
        const summary = screen.getByRole('region', {
            name: 'Assignment summary',
        });
        const checklist = within(summary).getByRole('region', {
            name: 'Readiness checks',
        });

        expect(within(checklist).getAllByRole('listitem')).toHaveLength(3);
        expect(
            within(checklist).getByText('Needs 1 crane operator'),
        ).toBeInTheDocument();
        expect(screen.queryByText(/This job needs/)).not.toBeInTheDocument();
        expect(screen.queryByText(/^needs /)).not.toBeInTheDocument();
        expect(within(summary).getAllByText(/1 crane operator/)).toHaveLength(
            1,
        );

        const save = within(summary).getByRole('button', {
            name: 'Save assignment',
        });
        expect(save).toHaveAttribute('aria-disabled', 'true');
        expect(save).toHaveAccessibleDescription(/Needs 1 crane operator/);
    });

    it('counts selected against needed beside People and Equipment', () => {
        render(page({ personnel_candidates: [replacement] }));
        const people = document.querySelector('#crew-candidates');
        const equipment = document.querySelector('#equipment-candidates');

        expect(people).toHaveTextContent('0 of 1 selected');
        expect(equipment).toHaveTextContent('0 of 1 selected');
        fireEvent.click(
            screen.getByRole('checkbox', { name: /Standby Operator/ }),
        );
        expect(people).toHaveTextContent('1 of 1 selected');
    });

    it('opens the checklist from the phone bar', () => {
        render(page());
        const bar = document.querySelector<HTMLElement>(
            '#mobile-assignment-action-bar',
        )!;
        const toggle = within(bar).getByRole('button', { name: /checklist/i });

        expect(toggle).toHaveAttribute('aria-expanded', 'false');
        expect(within(bar).queryByRole('listitem')).not.toBeInTheDocument();
        expect(
            within(bar).getByRole('button', { name: 'Save assignment' }),
        ).toHaveAccessibleDescription(/Needs 1 crane operator/);

        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute('aria-expanded', 'true');
        expect(within(bar).getAllByRole('listitem')).toHaveLength(3);
        expect(within(bar).getAllByText(/Needs 1 crane operator/)).toHaveLength(
            1,
        );
        expect(
            within(bar).getByRole('button', { name: 'Save assignment' }),
        ).toHaveAccessibleDescription(/Needs 1 crane operator/);
    });
});

describe('active dispatch', () => {
    const active = {
        job: makeJob({
            status: { value: 'en_route', label: 'En route' },
            personnel_assignments: [operator],
            asset_assignments: [crane],
        }),
        activation: { ready: false, blockers: [] },
        execution: makeExecution(),
        capabilities: { ...capabilities, assign_resources: false },
    } satisfies Partial<DispatchDetailPageProps>;

    it('shows status and schedule once, in the header', async () => {
        render(page(active));
        await screen.findByRole('heading', { name: 'What happens next' });

        expect(screen.getAllByText(/13:42|05:42/)).toHaveLength(1);
        expect(
            document.querySelectorAll('[data-status-pill="true"]'),
        ).toHaveLength(1);
        expect(
            screen.queryByText('Execution overview'),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByText('No field activity recorded'),
        ).not.toBeInTheDocument();
    });

    it('opens the replacement dialog in add mode and ends nobody', async () => {
        render(
            page({
                ...active,
                job: { ...active.job, declined_assignments: [declined] },
                personnel_candidates: [replacement],
            }),
        );
        const replace = await screen.findByRole('button', {
            name: 'Replace crew',
        });
        expect(primaryButtons()).toEqual(['Replace crew']);
        fireEvent.click(replace);

        const dialog = screen.getByRole('dialog', {
            name: 'Replace Noel Castillo',
        });
        expect(dialog).toHaveTextContent('sick today');
        expect(dialog).not.toHaveTextContent(
            'The current assignment stays in place',
        );
        fireEvent.click(
            within(dialog).getByRole('radio', { name: /Standby Operator/ }),
        );
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Assign replacement' }),
        );

        const [url, payload] = vi.mocked(router.post).mock.calls[0];
        expect(url).toBe('/operations/dispatch-jobs/42/reassign');
        expect(payload).toMatchObject({
            version: 3,
            personnel: [{ user_id: 33, assignment_type: 'crane_operator' }],
        });
        expect(payload).not.toHaveProperty('end_personnel_assignment_ids');
        expect(payload).not.toHaveProperty('end_asset_assignment_ids');
    });

    it('keeps the over-limit danger after sending, and in Replace operator', async () => {
        const message =
            '12.2 of 10 h today: the phone will not let them start work.';
        render(
            page({
                ...active,
                activation: {
                    ready: false,
                    blockers: [],
                    warnings: [
                        {
                            user_id: 2,
                            name: 'Alex Reyes',
                            code: 'hos_cap_reached_10h',
                            severity: 'danger',
                            message,
                            summary: 'Alex Reyes is over the 10 h limit today',
                        },
                    ],
                },
                job: { ...active.job, declined_assignments: [declined] },
                personnel_candidates: [
                    {
                        ...replacement,
                        warnings: [
                            {
                                code: 'hos_cap_reached_10h',
                                severity: 'danger',
                                message,
                            },
                        ],
                    },
                ],
            }),
        );

        expect(
            await screen.findByRole('list', { name: 'Crew dangers' }),
        ).toHaveTextContent(`Alex Reyes: ${message}`);

        fireEvent.click(screen.getByRole('button', { name: 'Replace crew' }));
        const dialog = screen.getByRole('dialog', {
            name: 'Replace Noel Castillo',
        });
        const row = within(dialog)
            .getByRole('radio', { name: /Standby Operator/ })
            .closest('li')!;
        expect(row).toHaveTextContent('Over 10 h today');
        expect(row).toHaveTextContent(message);
        expect(row).not.toHaveTextContent('Eligible');
    });

    it('opens the replacement dialog from the #replace-crew link', async () => {
        window.history.replaceState(
            {},
            '',
            '/operations/dispatch-jobs/42#replace-crew',
        );
        render(
            page({
                ...active,
                job: { ...active.job, declined_assignments: [declined] },
                personnel_candidates: [replacement],
            }),
        );

        expect(
            await screen.findByRole('dialog', {
                name: 'Replace Noel Castillo',
            }),
        ).toBeInTheDocument();
    });

    it('names the decline without a button for a role that cannot reassign', async () => {
        render(
            page({
                ...active,
                capabilities: {
                    ...active.capabilities,
                    reassign_resources: false,
                },
                job: { ...active.job, declined_assignments: [declined] },
            }),
        );

        expect(
            await screen.findByText(
                /Noel Castillo \(crane operator\) declined/,
            ),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: 'Replace crew' }),
        ).not.toBeInTheDocument();
    });

    it('keeps Cancel dispatch… in More, opening the in-field dialog', async () => {
        render(page(active));
        await screen.findByRole('heading', { name: 'What happens next' });
        expect(
            document.querySelector('#lifecycle-controls'),
        ).toBeInTheDocument();

        const menu = openMore();
        act(() => {
            within(menu)
                .getByRole('menuitem', { name: 'Cancel dispatch…' })
                .click();
        });
        expect(
            await screen.findByRole('dialog', {
                name: 'Cancel active dispatch DSP-42?',
            }),
        ).toBeInTheDocument();
    });
});

describe('DispatchTimelineCard', () => {
    it('adds the recorded reason, and the old and new start of a move', () => {
        render(
            <DispatchTimelineCard
                events={[
                    {
                        id: 1,
                        label: 'Rescheduled',
                        occurred_at: '2026-12-30T01:00:00Z',
                        actor: 'Elena',
                        reason: 'Client moved the lift',
                        moved: {
                            from: '2026-12-30T23:00:00Z',
                            to: '2026-12-31T01:00:00Z',
                        },
                    },
                    {
                        id: 2,
                        label: 'Activated',
                        occurred_at: '2026-12-30T02:00:00Z',
                        actor: 'Elena',
                        reason: null,
                        moved: null,
                    },
                ]}
            />,
        );
        const [moved, activated] = screen.getAllByRole('listitem');
        const at = (value: string) => formatDateTime(value, '', 'Asia/Manila');

        expect(moved).toHaveTextContent('Client moved the lift');
        expect(moved.textContent).toContain(
            `${at('2026-12-30T23:00:00Z')} → ${at('2026-12-31T01:00:00Z')}`,
        );
        expect(activated.textContent).not.toContain('→');
    });

    it('shows a move of the end time alone', () => {
        render(
            <DispatchTimelineCard
                events={[
                    {
                        id: 1,
                        label: 'Rescheduled',
                        occurred_at: '2026-12-30T01:00:00Z',
                        actor: 'Elena',
                        reason: null,
                        moved: {
                            from: '2026-12-31T04:00:00Z',
                            to: '2026-12-31T04:00:00Z',
                            from_end: '2026-12-31T08:00:00Z',
                            to_end: '2026-12-31T18:00:00Z',
                        },
                    },
                ]}
            />,
        );
        const at = (value: string) => formatDateTime(value, '', 'Asia/Manila');
        const start = at('2026-12-31T04:00:00Z');

        expect(screen.getByRole('listitem').textContent).toContain(
            `${start} – ${at('2026-12-31T08:00:00Z')} → ${start} – ${at('2026-12-31T18:00:00Z')}`,
        );
    });
});
