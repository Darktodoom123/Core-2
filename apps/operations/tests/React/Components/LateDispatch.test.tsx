import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TodayAgenda } from '@/components/dashboards/today/today-agenda';
import { buildManagerDoNow } from '@/components/dashboards/today/today-model';
import { DeskJobTable } from '@/components/workspace/dispatch-desk/desk-job-table';
import {
    assignUrl,
    lateReason,
} from '@/components/workspace/dispatch-desk/dispatch-desk-helpers';
import { MonthBoard } from '@/components/workspace/dispatch-desk/month-board';
import { WeekBoard } from '@/components/workspace/dispatch-desk/week-board';
import { dispatchNeedParts } from '@/components/workspace/dispatch-needs';
import { ScheduleBoardTable } from '@/components/workspace/live-dispatch/schedule-board-table';
import {
    calculateBoardTimeWindow,
    formatHourLabel,
} from '@/components/workspace/live-dispatch/schedule-board-time';
import type {
    DispatchJobViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

// 13 Nov 2026, 12:19 local time.
const now = new Date(2026, 10, 13, 12, 19).getTime();
const at = (day: number, hours: number, minutes = 0) =>
    new Date(2026, 10, day, hours, minutes).toISOString();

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
        status: { value: 'dispatched', label: 'Dispatched' },
        priority: { value: 'routine', label: 'Routine' },
        scheduled_start: at(13, 8, 48),
        scheduled_end: at(13, 11, 48),
        updated_at: at(13, 8),
        personnel_assignments: [
            {
                user_id: 7,
                name: 'Alex Reyes',
                response_status: { value: 'accepted', label: 'Accepted' },
            },
        ],
        asset_assignments: [
            { id: 1, operational_asset_id: 5, code: 'CRN-1', name: 'Crane' },
        ],
        attention_causes: ['not_started'],
        ...overrides,
    } as unknown as DispatchJobViewModel;
}

afterEach(() => {
    cleanup();
    vi.useRealTimers();
});

describe('a job that is late against its schedule', () => {
    it('says it has not started, or is still open, with the planned time', () => {
        vi.useFakeTimers({ now });

        expect(lateReason(job(1))).toBe('Not started, planned 08:48');
        expect(lateReason(job(1, { attention_causes: ['past_end'] }))).toBe(
            'Still open, planned end 11:48',
        );
        expect(
            lateReason(
                job(1, { attention_causes: ['not_started', 'past_end'] }),
            ),
        ).toBe('Not started, planned 08:48');
        expect(
            lateReason(
                job(1, {
                    attention_causes: ['past_end'],
                    scheduled_end: at(12, 17),
                }),
            ),
        ).toBe('Still open, planned end Thu 12 Nov 17:00');
    });

    it('leaves a reported delay to say Delayed', () => {
        expect(
            lateReason(
                job(1, { attention_causes: ['delayed', 'not_started'] }),
            ),
        ).toBeNull();
        expect(lateReason(job(1, { attention_causes: [] }))).toBeNull();
    });

    it('is tagged Late with its reason in the list', () => {
        vi.useFakeTimers({ now });
        render(
            <DeskJobTable
                jobs={[job(1)]}
                conflicts={[]}
                selectedJobId={null}
                dateKey={null}
                refreshing={false}
                empty={null}
                onSelectJob={vi.fn()}
                variant="in-progress"
            />,
        );

        const list = screen.getByRole('region', { name: 'Dispatch list' });
        expect(within(list).getByText('Late')).toBeInTheDocument();
        expect(
            within(list).getByText('Not started, planned 08:48'),
        ).toBeInTheDocument();
        expect(within(list).getByText('Needs attention')).toBeInTheDocument();
    });

    it('is listed on Today with the delays, ahead of jobs that only need crew', () => {
        vi.useFakeTimers({ now });
        const items = buildManagerDoNow(
            {
                activeSosIncidents: [],
                assets: [],
                approvals: [],
                fuelRequests: [],
                capabilities: {} as WorkspaceCapabilities,
                todayJobs: [
                    job(2, {
                        status: { value: 'draft', label: 'Draft' },
                        scheduled_start: at(13, 15),
                        scheduled_end: at(13, 18),
                        personnel_assignments: [],
                        asset_assignments: [],
                        attention_causes: ['crew_missing'],
                    }),
                    job(1),
                ],
                tomorrowJobs: [],
                gptRecommendations: [],
                canDecideAi: false,
                availableSections: ['overview', 'dispatch'],
            },
            now,
        );

        expect(items.map((item) => item.icon)).toEqual([
            'delayed',
            'readiness',
        ]);
        expect(items[0]).toMatchObject({
            title: 'DSP-1 is late',
            facts: 'Not started, planned 08:48 · Pier 4',
            action: { kind: 'link', label: 'Open dispatch' },
        });
    });

    it('is tagged Late on the Today agenda', () => {
        render(
            <TodayAgenda
                today={{
                    jobs: [job(1)],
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

        expect(screen.getByText('Late')).toBeInTheDocument();
        expect(
            screen.getByText('Not started, planned 08:48'),
        ).toBeInTheDocument();
    });

    it('is counted as late or delayed in the header and badge words', () => {
        expect(
            dispatchNeedParts({
                incoming: 0,
                declined: 0,
                delayed: 2,
                total: 2,
            }),
        ).toContain('2 late or delayed');
    });
});

describe('the assign link', () => {
    it('lands on the assign view, at the section that is short', () => {
        const preparing = job(4, {
            status: { value: 'draft', label: 'Draft' },
            personnel_assignments: [],
            attention_causes: ['crew_missing'],
        });

        expect(assignUrl(preparing, '/?view=overview')).toBe(
            '/operations/dispatch-jobs/4?return_to=%2F%3Fview%3Doverview#crew-candidates',
        );
        expect(
            assignUrl(
                job(4, {
                    status: { value: 'draft', label: 'Draft' },
                    asset_assignments: [],
                    attention_causes: ['equipment_missing'],
                }),
                '/?view=overview',
            ),
        ).toBe(
            '/operations/dispatch-jobs/4?return_to=%2F%3Fview%3Doverview#equipment-candidates',
        );
        expect(
            assignUrl(
                job(4, { project_coverage_url: '/?view=assign&project=9' }),
                '/?view=overview',
            ),
        ).toBe('/?view=assign&project=9');
    });
});

describe('the boards', () => {
    const shared = {
        conflicts: [],
        date: '2026-11-13',
        selectedJobId: null,
        toolbar: null,
        pageNote: null,
        onSelectJob: vi.fn(),
    };

    it('say Late and why on the week and month boards', () => {
        vi.useFakeTimers({ now });
        render(<WeekBoard {...shared} jobs={[job(1)]} assets={[]} />);
        expect(
            screen.getByRole('gridcell', { name: /^DSP-1, / }),
        ).toHaveTextContent('Late');
        expect(
            screen.getByRole('gridcell', { name: /^DSP-1, / }),
        ).toHaveAccessibleName(/Late.*Not started, planned 08:48/);
        cleanup();

        render(<MonthBoard {...shared} jobs={[job(1)]} />);
        expect(
            screen.getByRole('button', {
                name: /^DSP-1, .*Late: Not started, planned 08:48/,
            }),
        ).toHaveTextContent('Late · DSP-1');
    });

    it('says Delayed on the Today agenda when the crew reported it', () => {
        render(
            <TodayAgenda
                today={{
                    jobs: [
                        job(1, {
                            attention_causes: ['delayed'],
                            latest_delay: { id: 1 } as never,
                        }),
                    ],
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

        expect(screen.getByText('Delayed')).toBeInTheDocument();
        expect(screen.queryByText('Late')).not.toBeInTheDocument();
    });

    it('say Late on the day board, with a 24 hour axis that marks now', () => {
        vi.useFakeTimers({ now });
        render(
            <ScheduleBoardTable
                // Without a unit it sits in the "No unit" lane.
                jobs={[job(1, { asset_assignments: [] })]}
                assets={[]}
                users={[]}
                derivedConflicts={[]}
                category="all"
                conflictsOnly={false}
                selectedDate="2026-11-13"
                onSelectJob={vi.fn()}
            />,
        );
        const board = screen.getByRole('region', {
            name: 'Daily schedule for 07:00 – 18:00',
        });

        expect(within(board).getByText('Late')).toBeInTheDocument();
        expect(
            within(board).getByText('Not started, planned 08:48'),
        ).toBeInTheDocument();
        expect(board.querySelector('[aria-current="time"]')).toHaveTextContent(
            '12:00Now 12:19',
        );
        // The board scrolls to now; the names of the rows stay in view.
        expect(within(board).getByText('Unit or person')).toHaveClass(
            'sticky',
            'left-0',
        );
        // So does a bar's label when the bar starts left of what is visible:
        // it stays inside its bar, just right of the name column.
        const label = board.querySelector('[data-bar-label]')!;
        expect(label).toHaveClass(
            'sticky',
            'left-[calc(var(--board-label)+0.5rem)]',
        );
        expect(label).toHaveTextContent('Late');
        expect(label.closest('button')).toHaveClass('items-start');
    });

    it('widens today to hold the current hour without blaming a dispatch', () => {
        const evening = new Date(2026, 10, 13, 21, 30).getTime();
        const window = calculateBoardTimeWindow([], '2026-11-13', evening);

        expect(window.endHour).toBe(22);
        expect(window.isExpanded).toBe(false);
        expect(formatHourLabel(0)).toBe('00:00');
        expect(formatHourLabel(24)).toBe('24:00');
    });
});
