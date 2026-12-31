import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TodayAgenda } from '@/components/dashboards/today/today-agenda';
import { buildManagerDoNow } from '@/components/dashboards/today/today-model';
import { DispatchDetailHeader } from '@/components/dispatch-detail/dispatch-detail-header';
import { FieldExecutionWorkspace } from '@/components/dispatch-detail/field-execution-workspace';
import { DeskJobTable } from '@/components/workspace/dispatch-desk/desk-job-table';
import {
    deskNextStep,
    deskReadiness,
} from '@/components/workspace/dispatch-desk/dispatch-desk-helpers';
import { MonthBoard } from '@/components/workspace/dispatch-desk/month-board';
import { WeekBoard } from '@/components/workspace/dispatch-desk/week-board';
import { dispatchNeedParts } from '@/components/workspace/dispatch-needs';
import { ScheduleBoardTable } from '@/components/workspace/live-dispatch/schedule-board-table';
import type {
    DispatchDetailPageProps,
    DispatchJobViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

// 13 Nov 2026, 14:00 local time.
const now = new Date(2026, 10, 13, 14, 0).getTime();
const at = (day: number, hours: number, minutes = 0) =>
    new Date(2026, 10, day, hours, minutes).toISOString();

const accepted = {
    id: 31,
    user_id: 7,
    name: 'Alex Reyes',
    type: 'crane_operator',
    response_status: { value: 'accepted', label: 'Accepted' },
    responded_at: at(13, 13, 5),
    response_reason: null,
};

function job(
    id: number,
    overrides: Partial<DispatchJobViewModel> = {},
): DispatchJobViewModel {
    return {
        id,
        reference: `DSP-${id}`,
        title: `Lift ${id}`,
        client: 'Arcwell',
        site: 'Pier 4',
        status: { value: 'draft', label: 'Draft' },
        priority: { value: 'routine', label: 'Routine' },
        scheduled_start: at(13, 17),
        scheduled_end: at(13, 20),
        updated_at: at(13, 8),
        version: 1,
        personnel_assignments: [accepted],
        asset_assignments: [
            { id: 1, operational_asset_id: 5, code: 'CRN-1', name: 'Crane' },
        ],
        attention_causes: [],
        ...overrides,
    } as unknown as DispatchJobViewModel;
}

const ready = (id: number, overrides: Partial<DispatchJobViewModel> = {}) =>
    job(id, { attention_causes: ['ready_to_send'], ...overrides });

const noCrew = (id: number, overrides: Partial<DispatchJobViewModel> = {}) =>
    job(id, {
        personnel_assignments: [],
        scheduled_end: at(13, 23),
        attention_causes: ['crew_missing'],
        ...overrides,
    });

const declinedJob = (id: number, start: string) =>
    job(id, {
        status: { value: 'dispatched', label: 'Dispatched' },
        scheduled_start: start,
        personnel_assignments: [],
        declined_assignments: [
            { assignment_id: 61, user_id: 9, name: 'Noel Castillo' },
        ] as DispatchJobViewModel['declined_assignments'],
        attention_causes: ['crew_declined'],
    });

function today(
    todayJobs: DispatchJobViewModel[],
    tomorrowJobs: DispatchJobViewModel[] = [],
) {
    return buildManagerDoNow(
        {
            activeSosIncidents: [],
            assets: [],
            approvals: [],
            fuelRequests: [],
            capabilities: {} as WorkspaceCapabilities,
            todayJobs,
            tomorrowJobs,
            gptRecommendations: [],
            canDecideAi: false,
            availableSections: ['overview', 'dispatch'],
        },
        now,
    );
}

beforeEach(() => {
    vi.useFakeTimers({ now });
});

afterEach(() => {
    cleanup();
    vi.useRealTimers();
});

describe('a complete job that was never activated', () => {
    it('is on Today as ready but not sent, with the way to send it', () => {
        const [item, ...rest] = today([ready(1)]);

        expect(rest).toEqual([]);
        expect(item).toMatchObject({
            title: 'DSP-1 is ready but not sent',
            facts: 'Lift 1 · Pier 4 · Arcwell',
            when: 'starts 17:00',
            actionLabel: 'Review and activate DSP-1',
            action: { kind: 'link', label: 'Review and activate' },
        });
        expect(item.action).toMatchObject({
            href: expect.stringMatching(
                /^\/operations\/dispatch-jobs\/1\?.*#crew-candidates$/,
            ),
        });
    });

    it('says in one row that it should have started and was not sent', () => {
        const items = today([
            ready(1, {
                status: { value: 'scheduled', label: 'Scheduled' },
                scheduled_start: at(13, 12),
                attention_causes: ['not_started', 'ready_to_send'],
            }),
        ]);

        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({
            title: 'DSP-1 should have started 12:00 and has not been sent',
            when: null,
            action: { label: 'Review and activate' },
        });
    });

    it('is tagged Not sent on the list', () => {
        render(
            <DeskJobTable
                jobs={[ready(1)]}
                conflicts={[]}
                selectedJobId={null}
                dateKey={null}
                refreshing={false}
                empty={null}
                onSelectJob={vi.fn()}
                variant="schedule"
            />,
        );

        const list = screen.getByRole('region', { name: 'Dispatch list' });
        expect(within(list).getByText('Not sent')).toBeInTheDocument();
    });

    it('is tagged Not sent on the week, month and day boards', () => {
        const shared = {
            conflicts: [],
            date: '2026-11-13',
            selectedJobId: null,
            toolbar: null,
            pageNote: null,
            onSelectJob: vi.fn(),
        };
        render(<WeekBoard {...shared} jobs={[ready(1)]} assets={[]} />);
        expect(
            screen.getByRole('gridcell', { name: /^DSP-1, / }),
        ).toHaveTextContent('Not sent');
        cleanup();

        render(<MonthBoard {...shared} jobs={[ready(1)]} />);
        expect(
            screen.getByRole('button', { name: /^DSP-1, .*Not sent/ }),
        ).toHaveTextContent('Not sent · DSP-1');
        cleanup();

        render(
            <ScheduleBoardTable
                jobs={[ready(1, { asset_assignments: [] })]}
                assets={[]}
                users={[]}
                derivedConflicts={[]}
                category="all"
                conflictsOnly={false}
                selectedDate="2026-11-13"
                onSelectJob={vi.fn()}
            />,
        );
        expect(screen.getByText('Not sent')).toBeInTheDocument();
    });

    it('is tagged Not sent on the Today agenda', () => {
        render(
            <TodayAgenda
                today={{
                    jobs: [ready(1)],
                    status: 'ready',
                    total: 1,
                    truncated: false,
                    refreshing: false,
                    loadedAt: now,
                    error: null,
                    retry: vi.fn(),
                }}
                tomorrow={null}
                now={now}
                sosJobIds={new Set()}
                overlapJobIds={new Set()}
                canOpenDispatch
                onOpenSchedule={vi.fn()}
            />,
        );

        expect(screen.getByText('Not sent')).toBeInTheDocument();
    });

    it('is counted in the header and badge words', () => {
        expect(
            dispatchNeedParts({
                total: 2,
                incoming: 0,
                declined: 0,
                delayed: 0,
                ready_to_send: 2,
            }),
        ).toEqual(['2 ready but not sent']);
    });
});

describe('a job that is saved but has no resource plan', () => {
    const unplanned = (
        id: number,
        overrides: Partial<DispatchJobViewModel> = {},
    ) => job(id, { attention_causes: ['plan_missing'], ...overrides });

    it('is on Today as not sent, with the way to record the plan', () => {
        const [item, ...rest] = today([unplanned(1)]);

        expect(rest).toEqual([]);
        expect(item).toMatchObject({
            title: 'DSP-1 is not sent: its resource plan is missing',
            actionLabel: 'Add the resource plan for DSP-1',
            action: {
                kind: 'link',
                label: 'Add the resource plan',
                href: expect.stringMatching(
                    /^\/operations\/dispatch-jobs\/1\?.*#resource-plan$/,
                ),
            },
        });
    });

    it('says in one row that it should have started and why it was not sent', () => {
        const items = today([
            unplanned(1, {
                status: { value: 'scheduled', label: 'Scheduled' },
                scheduled_start: at(13, 12),
                attention_causes: ['not_started', 'plan_missing'],
            }),
        ]);

        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({
            title: 'DSP-1 should have started 12:00 and is not sent: its resource plan is missing',
            action: { label: 'Add the resource plan' },
        });
    });

    it('is tagged and counted as missing its plan', () => {
        render(
            <DeskJobTable
                jobs={[unplanned(1)]}
                conflicts={[]}
                selectedJobId={null}
                dateKey={null}
                refreshing={false}
                empty={null}
                onSelectJob={vi.fn()}
                variant="schedule"
            />,
        );

        expect(screen.getByText('No resource plan')).toBeInTheDocument();
        expect(
            dispatchNeedParts({
                total: 1,
                incoming: 0,
                declined: 0,
                delayed: 0,
                ready_to_send: 0,
                plan_missing: 1,
            }),
        ).toEqual(['1 missing a resource plan']);
    });

    it('is never called ready on the desk', () => {
        expect(deskNextStep(unplanned(1), [])).toEqual({
            label: 'Add the resource plan',
            tone: 'attention',
        });
        expect(deskReadiness(unplanned(1), [])).toContainEqual({
            id: 'before',
            title: 'Resource plan',
            state: 'blocked',
            detail: 'Not recorded',
        });
    });
});

describe("Today's order", () => {
    it('puts a job without crew that starts within the hour before a later decline', () => {
        const items = today([
            declinedJob(1, at(13, 19, 47)),
            noCrew(2, { scheduled_start: at(13, 14, 8) }),
        ]);

        expect(items.map((item) => item.jobId)).toEqual([2, 1]);
    });

    it('keeps a decline first while the job without crew is hours away', () => {
        const items = today([
            noCrew(2, { scheduled_start: at(13, 17) }),
            declinedJob(1, at(13, 19, 47)),
        ]);

        expect(items.map((item) => item.jobId)).toEqual([1, 2]);
    });

    it('lists the nearest start first within a kind', () => {
        const items = today([
            noCrew(1, { scheduled_start: at(13, 20) }),
            noCrew(2, { scheduled_start: at(13, 17) }),
            noCrew(3, { scheduled_start: at(13, 14, 30) }),
            noCrew(4, { scheduled_start: at(13, 13) }),
        ]);

        expect(items.map((item) => item.jobId)).toEqual([4, 3, 2, 1]);
    });

    it('says once that a late job has no crew, with the action that solves it', () => {
        const items = today([
            noCrew(6, {
                status: { value: 'scheduled', label: 'Scheduled' },
                scheduled_start: at(13, 13),
                attention_causes: ['not_started', 'crew_missing'],
            }),
        ]);

        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({
            title: 'DSP-6 should have started 13:00 and has no crew',
            facts: 'Lift 6 · Pier 4 · Arcwell',
            when: null,
            action: { label: 'Assign crew & equipment' },
        });
    });

    it('keeps one row for a job with a decline and missing equipment', () => {
        const items = today([
            job(7, {
                personnel_assignments: [],
                asset_assignments: [],
                declined_assignments: [
                    { assignment_id: 62, user_id: 9, name: 'Noel Castillo' },
                ] as DispatchJobViewModel['declined_assignments'],
                attention_causes: ['crew_declined', 'equipment_missing'],
            }),
        ]);

        expect(items).toHaveLength(1);
        expect(items[0].title).toBe(
            'Noel Castillo declined · DSP-7 starts 17:00',
        );
        expect(items[0].facts).toMatch(/^Needs equipment · /);
        expect(items[0].action).toMatchObject({ label: 'Replace crew' });
    });
});

const running = job(8, {
    status: { value: 'dispatched', label: 'Dispatched' },
    scheduled_start: at(13, 13, 37),
    attention_causes: ['not_started'],
}) as unknown as DispatchDetailPageProps['job'];

const execution = {
    status: { value: 'dispatched', label: 'Dispatched' },
    updated_at: at(13, 13, 5),
    milestones: [],
    issues: [],
    site: {
        name: 'Pier 4',
        notes: null,
        planned_coordinates: null,
        latest_location: null,
    },
    completion_record: null,
    activity: [],
} as NonNullable<DispatchDetailPageProps['execution']>;

function workspace(shown: DispatchDetailPageProps['job'], reassign = true) {
    return (
        <FieldExecutionWorkspace
            job={shown}
            execution={execution}
            capabilities={
                {
                    reassign_resources: reassign,
                } as DispatchDetailPageProps['capabilities']
            }
            personnelCandidates={[]}
            assetCandidates={[]}
        />
    );
}

describe('the page of a late job', () => {
    it('marks it Late with the reason beside the status', () => {
        render(<DispatchDetailHeader job={running} />);

        expect(screen.getByText('Late')).toBeInTheDocument();
        expect(
            screen.getByText('Not started, planned 13:37'),
        ).toBeInTheDocument();
    });

    it('says Delayed beside the status, as Today does', () => {
        render(
            <DispatchDetailHeader
                job={job(3, {
                    status: { value: 'working', label: 'Working' },
                    attention_causes: ['delayed'],
                })}
            />,
        );

        expect(screen.getByText('Delayed')).toBeInTheDocument();
    });

    it('says nothing about lateness for a job on time', () => {
        render(
            <DispatchDetailHeader job={{ ...running, attention_causes: [] }} />,
        );

        expect(screen.queryByText('Late')).not.toBeInTheDocument();
    });

    it('says what to do from recorded facts, and offers Reassign', () => {
        render(workspace(running));

        expect(
            screen.getByText(
                'No delay has been reported. Alex Reyes accepted at 13:05. Call or check with Alex Reyes, or reassign the job.',
            ),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Reassign Alex Reyes' }),
        ).toBeInTheDocument();
    });

    it('does not offer Reassign to someone who may not', () => {
        render(workspace(running, false));

        expect(
            screen.getByText(
                'No delay has been reported. Alex Reyes accepted at 13:05. Call or check with Alex Reyes.',
            ),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: /Reassign/ }),
        ).not.toBeInTheDocument();
    });

    it('says who has not answered yet', () => {
        render(
            workspace({
                ...running,
                personnel_assignments: [
                    {
                        ...running.personnel_assignments[0],
                        response_status: {
                            value: 'pending',
                            label: 'Pending',
                        },
                        responded_at: null,
                    },
                ],
            }),
        );

        expect(
            screen.getByText(
                'No delay has been reported. Alex Reyes has not accepted yet. Call or check with Alex Reyes, or reassign the job.',
            ),
        ).toBeInTheDocument();
    });
});
