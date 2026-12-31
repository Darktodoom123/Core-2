import {
    cleanup,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DispatchDesk } from '@/components/workspace/dispatch-desk';
import { MonthBoard } from '@/components/workspace/dispatch-desk/month-board';
import { localDateKey } from '@/lib/date-utils';
import type {
    AssetViewModel,
    DispatchJobViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

function job(
    id: number,
    overrides: Partial<DispatchJobViewModel> = {},
): DispatchJobViewModel {
    const start = new Date();
    start.setHours(9, 0, 0, 0);

    return {
        id,
        reference: `DSP-${id}`,
        client: 'Northwind Corp.',
        title: `Lift ${id}`,
        site: 'Makati',
        site_notes: null,
        source: null,
        priority: { value: 'routine', label: 'Routine' },
        status: { value: 'scheduled', label: 'Scheduled' },
        scheduled_start: start.toISOString(),
        scheduled_end: new Date(start.getTime() + 7_200_000).toISOString(),
        requirements: [],
        version: 1,
        updated_at: start.toISOString(),
        personnel_assignments: [
            {
                id,
                user_id: id,
                name: `Crew ${id}`,
                type: 'crane_operator',
                response_status: { value: 'pending', label: 'Pending' },
                responded_at: null,
                response_reason: null,
            },
        ],
        asset_assignments: [
            {
                id,
                operational_asset_id: id,
                code: `CRN-${id}`,
                name: 'Crane',
                type: 'primary',
                kind: 'mobile_crane',
            },
        ],
        attention_causes: [],
        ...overrides,
    } as unknown as DispatchJobViewModel;
}

const asset = (id: number) =>
    ({
        id,
        code: `CRN-${id}`,
        name: `Crane ${id}`,
        kind: 'mobile_crane',
        is_dispatchable: true,
        blocking_work_orders_count: 0,
        status: { value: 'available', label: 'Available' },
    }) as unknown as AssetViewModel;

const declined = job(2, {
    personnel_assignments: [],
    attention_causes: ['crew_declined', 'crew_missing'],
    declined_assignments: [
        {
            assignment_id: 5,
            user_id: 9,
            name: 'Noel Castillo',
            type: 'crane_operator',
            type_label: 'Crane operator',
            reason: 'Sick today',
            responded_at: null,
        },
    ],
});

function showDesk(
    query: string,
    jobs: DispatchJobViewModel[],
    page: Record<string, unknown> | null = {},
    snapshot: DispatchJobViewModel[] = [],
) {
    const fetchMock = vi.fn(async () => ({
        ok: page !== null,
        json: async () => ({
            jobs,
            total: jobs.length,
            current_page: 1,
            last_page: 1,
            per_page: 500,
            truncated: false,
            attention_total: 0,
            needs_assignment_total: 0,
            ...page,
        }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    window.history.replaceState({}, '', `/?view=dispatch&${query}`);
    render(
        <DispatchDesk
            jobs={snapshot}
            assets={[asset(1), asset(2)]}
            clients={[]}
            serviceRequests={[]}
            rentalHandoffs={[]}
            capabilities={{} as WorkspaceCapabilities}
            canCreate={false}
            refreshing={false}
        />,
    );

    return fetchMock;
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('dispatch boards', () => {
    it('keeps a unit booked on the day board when the filter leaves its job out', async () => {
        const fetchMock = showDesk(
            'dispatch_mode=calendar&dispatch_period=day',
            [job(1), declined],
        );
        await screen.findByTitle(/^DSP-1: /);
        expect(screen.queryByText('Available')).not.toBeInTheDocument();
        const calls = fetchMock.mock.calls.length;

        fireEvent.click(
            screen.getByRole('button', { name: /Needs attention/ }),
        );

        expect(
            await screen.findByTitle(/^DSP-1: .*does not match the filter/),
        ).toBeInTheDocument();
        expect(screen.getByTitle(/^DSP-2: /).title).not.toContain(
            'does not match',
        );
        expect(screen.queryByText('Available')).not.toBeInTheDocument();
        expect(fetchMock).toHaveBeenCalledTimes(calls);
    });

    it('keeps the unit row and its job on the week board, and counts for the week', async () => {
        showDesk(
            'dispatch_mode=calendar&dispatch_period=week&dispatch_attention=1',
            [job(1), declined],
        );

        const board = await screen.findByRole('grid', {
            name: 'Dispatches by unit and day',
        });
        expect(
            await within(board).findByRole('gridcell', {
                name: /^DSP-1, .*does not match the filter$/,
            }),
        ).toBeInTheDocument();
        expect(
            within(board).getByRole('gridcell', { name: /^DSP-2, / }),
        ).toHaveAccessibleName(/Crew declined/);
        expect(
            screen.getByText('2 dispatches this week, 1 match the filter'),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: /Needs attention/ }),
        ).toHaveTextContent(/this week\s*1$/);
    });

    it.each(['day', 'week', 'month'])(
        'says a running job is delayed on the %s board',
        async (period) => {
            const now = Date.now();
            showDesk(`dispatch_mode=calendar&dispatch_period=${period}`, [
                job(1, {
                    status: { value: 'working', label: 'Working' },
                    scheduled_start: new Date(now - 60_000).toISOString(),
                    scheduled_end: new Date(now + 60_000).toISOString(),
                    attention_causes: ['delayed'],
                    latest_delay: {
                        id: 3,
                        reason_label: 'Traffic',
                        estimated_minutes: 45,
                    },
                } as unknown as Partial<DispatchJobViewModel>),
            ]);

            await waitFor(() =>
                expect(
                    [
                        ...screen.queryAllByRole('button', { name: /Delayed/ }),
                        ...screen.queryAllByRole('gridcell', {
                            name: /Delayed/,
                        }),
                    ].length,
                ).toBeGreaterThan(0),
            );
        },
    );

    it('keeps List, Day, Week and Month reachable on a phone', async () => {
        vi.stubGlobal(
            'matchMedia',
            vi.fn(() => ({
                matches: false,
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
            })),
        );
        showDesk('dispatch_mode=calendar&dispatch_period=week', [job(1)]);

        const views = screen.getByRole('group', { name: 'Schedule display' });
        expect(views).not.toHaveClass('hidden');
        expect(
            within(views)
                .getAllByRole('button')
                .every((button) => button.classList.contains('max-lg:h-11')),
        ).toBe(true);
        expect(
            await screen.findByRole('grid', {
                name: 'Dispatches by unit and day',
            }),
        ).toBeInTheDocument();
    });

    it('shows a job without a unit in its own lane on the day board', async () => {
        const noUnit = job(3, {
            asset_assignments: [],
            attention_causes: ['equipment_missing'],
        } as unknown as Partial<DispatchJobViewModel>);
        showDesk('dispatch_mode=calendar&dispatch_period=day', [
            job(1),
            noUnit,
        ]);

        const board = await screen.findByRole('region', {
            name: /^Daily schedule/,
        });
        const lane = (await within(board).findByText('No unit')).closest(
            '[data-board-row]',
        ) as HTMLElement;

        expect(lane).toHaveTextContent('1 job');
        expect(within(lane).getByTitle(/^DSP-3: /)).toHaveTextContent(
            'Needs equipment',
        );
        expect(within(lane).queryByTitle(/^DSP-1: /)).not.toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: /Needs attention this day 1$/ }),
        ).toHaveAttribute(
            'title',
            expect.stringMatching(/crew or equipment.*declined.*delay/i),
        );
    });

    it('has no lane for jobs without a unit when every job has one', async () => {
        showDesk('dispatch_mode=calendar&dispatch_period=day', [job(1)]);

        await screen.findByTitle(/^DSP-1: /);
        expect(screen.queryByText('No unit')).not.toBeInTheDocument();
    });

    it("shows a unit's status now on today's board only", async () => {
        showDesk('dispatch_mode=calendar&dispatch_period=day', [job(1)]);
        expect(await screen.findByText('Available')).toBeInTheDocument();
        cleanup();

        const start = new Date();
        start.setDate(start.getDate() + 1);
        start.setHours(9, 0, 0, 0);
        showDesk(
            `dispatch_mode=calendar&dispatch_period=day&dispatch_date=${localDateKey(start)}`,
            [
                job(1, {
                    scheduled_start: start.toISOString(),
                    scheduled_end: new Date(
                        start.getTime() + 7_200_000,
                    ).toISOString(),
                }),
            ],
        );

        const board = await screen.findByRole('region', {
            name: /^Daily schedule/,
        });
        expect(await within(board).findByTitle(/^DSP-1: /)).toBeInTheDocument();
        expect(within(board).getByText('Crane 2')).toBeInTheDocument();
        expect(within(board).queryByText('Available')).not.toBeInTheDocument();
    });

    it('never cuts the status word on a one-day week bar', async () => {
        showDesk('dispatch_mode=calendar&dispatch_period=week', [
            job(3, {
                asset_assignments: [],
                attention_causes: ['equipment_missing'],
            } as unknown as Partial<DispatchJobViewModel>),
        ]);

        const bar = await screen.findByRole('gridcell', { name: /^DSP-3, / });
        const words = within(bar).getByText('Needs equipment');
        expect(words).not.toHaveClass('truncate');
        expect(bar).toHaveAttribute(
            'title',
            'DSP-3: Needs equipment · Scheduled',
        );
    });

    it('wraps week bar words instead of cutting them', async () => {
        showDesk('dispatch_mode=calendar&dispatch_period=week', [
            job(3, {
                asset_assignments: [],
                attention_causes: ['equipment_missing'],
            } as unknown as Partial<DispatchJobViewModel>),
        ]);

        const bar = await screen.findByRole('gridcell', { name: /^DSP-3, / });

        for (const text of ['DSP-3', 'Needs equipment']) {
            const words = within(bar).getByText(text);
            expect(words).toHaveClass('break-words');
            expect(words.className).not.toMatch(/line-clamp|truncate/);
        }

        expect(bar).not.toHaveClass('overflow-hidden', 'absolute');
        expect(bar.style.height).toBe('');
    });

    it('says plainly how many dispatches are not shown', async () => {
        showDesk('dispatch_mode=calendar&dispatch_period=week', [job(1)], {
            total: 640,
            truncated: true,
        });

        expect(
            await screen.findByText(
                /^Showing 1 of 640 dispatches in this week/,
            ),
        ).toBeInTheDocument();
        // A part of the week cannot give the number for the whole week.
        expect(
            screen.getByRole('button', { name: /Needs attention/ }),
        ).not.toHaveTextContent(/\d/);
    });

    it('does not dim or count jobs the server could not check', async () => {
        const unchecked = job(1, { attention_causes: undefined });
        showDesk(
            'dispatch_mode=calendar&dispatch_period=week&dispatch_attention=1',
            [],
            null,
            [unchecked],
        );

        expect(
            await screen.findByText(/^The full list could not load/),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('gridcell', { name: /^DSP-1, / }),
        ).not.toHaveAccessibleName(/does not match/);
        expect(
            screen.getByRole('button', { name: /Needs attention/ }),
        ).not.toHaveTextContent(/\d/);
    });
});

describe('the needs attention list', () => {
    it('admits it could not check instead of saying nothing matches', async () => {
        showDesk('dispatch_view=schedule&dispatch_attention=1', [], null, [
            job(1, { attention_causes: undefined }),
        ]);

        expect(
            await screen.findByText(
                'Could not check which dispatches need attention',
            ),
        ).toBeInTheDocument();
        expect(
            screen.queryByText('No dispatches match these filters'),
        ).not.toBeInTheDocument();
    });
});

describe('month board', () => {
    const at = (day: number, hour: number) =>
        new Date(2026, 9, day, hour).toISOString();
    const show = (matchingJobIds: ReadonlySet<number> | null = null) =>
        render(
            <MonthBoard
                jobs={[
                    job(1, {
                        scheduled_start: at(7, 22),
                        scheduled_end: at(8, 4),
                    }),
                    job(2, {
                        scheduled_start: at(8, 18),
                        scheduled_end: at(9, 0),
                    }),
                ]}
                matchingJobIds={matchingJobIds}
                conflicts={[]}
                date="2026-10-07"
                selectedJobId={null}
                toolbar={null}
                pageNote={null}
                onSelectJob={vi.fn()}
            />,
        );
    const cell = (name: RegExp) => screen.getByRole('gridcell', { name });

    it('shows a job over midnight on both days, and one that ends at midnight on one', () => {
        show();

        expect(cell(/7 Oct, 1 job$/)).toHaveTextContent('DSP-1');
        expect(cell(/8 Oct, 2 jobs$/)).toHaveTextContent(/DSP-1.*DSP-2/);
        expect(cell(/Fri 9 Oct, 0 jobs$/)).not.toHaveTextContent('DSP');
    });

    it('keeps the day total when a filter leaves jobs out', () => {
        show(new Set([2]));

        expect(cell(/8 Oct, 1 of 2 jobs$/)).not.toHaveTextContent('DSP-1');
        expect(cell(/7 Oct, 0 of 1 job$/)).toHaveTextContent('0 of 1 job');
    });
});

describe('a month day on a phone', () => {
    const show = () =>
        render(
            <MonthBoard
                jobs={[1, 2].map((id) =>
                    job(id, {
                        scheduled_start: new Date(
                            2026,
                            9,
                            11,
                            6 + id,
                        ).toISOString(),
                        scheduled_end: new Date(
                            2026,
                            9,
                            11,
                            7 + id,
                        ).toISOString(),
                        ...(id === 2
                            ? ({
                                  asset_assignments: [],
                                  attention_causes: ['equipment_missing'],
                              } as unknown as Partial<DispatchJobViewModel>)
                            : {}),
                    }),
                )}
                conflicts={[]}
                date="2026-10-07"
                selectedJobId={null}
                toolbar={null}
                pageNote={null}
                onSelectJob={vi.fn()}
            />,
        );

    it('fits seven days without a minimum width below tablet size', () => {
        show();

        expect(screen.getByRole('grid')).not.toHaveClass(
            'max-lg:min-w-[640px]',
        );
        expect(screen.getByRole('grid')).toHaveClass('md:max-lg:min-w-[640px]');
    });

    it('shows a count with a problem mark and opens that day on a tap', () => {
        show();
        const day = screen.getByRole('button', {
            name: 'Open Sun 11 Oct: 2 jobs, 1 needs action',
        });

        expect(day).toHaveClass('md:hidden');
        expect(day).toHaveTextContent('2');
        expect(day.querySelector('svg')).not.toBeNull();

        fireEvent.click(day);
        const list = screen.getByRole('dialog', { name: /11 Oct · 2 jobs/ });
        expect(within(list).getAllByRole('listitem')).toHaveLength(2);

        fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
        expect(day).toHaveFocus();
    });

    it('pins the day list to the screen, outside the calendar', () => {
        vi.stubGlobal('matchMedia', (query: string) => ({
            matches: query === '(max-width: 767px)',
        }));
        show();
        fireEvent.click(
            screen.getByRole('button', { name: /^Open Sun 11 Oct/ }),
        );

        expect(screen.getByRole('dialog').parentElement).toBe(document.body);
        vi.unstubAllGlobals();
    });
});

describe("a month day's full list", () => {
    const show = (onSelectJob = vi.fn()) => {
        const at = (hour: number) => new Date(2026, 9, 11, hour).toISOString();
        render(
            <MonthBoard
                jobs={[1, 2, 3, 4, 5].map((id) =>
                    job(id, {
                        scheduled_start: at(6 + id),
                        scheduled_end: at(7 + id),
                    }),
                )}
                conflicts={[]}
                date="2026-10-07"
                selectedJobId={null}
                toolbar={null}
                pageNote={null}
                onSelectJob={onSelectJob}
            />,
        );

        return onSelectJob;
    };

    it('opens with focus inside and gives focus back on Escape', () => {
        show();
        const more = screen.getByRole('button', {
            name: '2 more dispatches on Sun 11 Oct',
        });
        fireEvent.click(more);

        const list = screen.getByRole('dialog', { name: /11 Oct · 5 jobs/ });
        expect(
            within(list).getByRole('button', { name: /^DSP-1/ }),
        ).toHaveFocus();
        expect(within(list).getAllByRole('listitem')).toHaveLength(5);

        fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(more).toHaveFocus();
    });

    it('closes on a press outside and opens the chosen job', () => {
        const onSelectJob = show();
        const more = screen.getByRole('button', { name: /^2 more/ });
        fireEvent.click(more);
        fireEvent.pointerDown(document.body);
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

        fireEvent.click(more);
        fireEvent.click(
            within(screen.getByRole('dialog')).getByRole('button', {
                name: /^DSP-5/,
            }),
        );
        expect(onSelectJob).toHaveBeenCalledWith(5);
    });

    it('names the full reference and status on each chip', () => {
        show();

        expect(screen.getByTitle('DSP-1, Scheduled')).toBeInTheDocument();
    });
});

describe('a declined job on the list', () => {
    it('is tagged once, says why in the panel and offers Replace crew', async () => {
        showDesk('dispatch_view=schedule', [declined]);
        const list = await screen.findByRole('region', {
            name: 'Dispatch list',
        });
        const row = await screen.findByRole('button', { name: /DSP-2/ });

        expect(within(list).getAllByText('Crew declined')).toHaveLength(1);
        expect(within(list).queryByText(/Needs crew/)).not.toBeInTheDocument();

        fireEvent.click(row);

        expect(
            screen.getByText('Noel Castillo declined: Sick today'),
        ).toBeInTheDocument();
        expect(
            screen.getAllByRole('button', { name: 'Replace crew' }),
        ).toHaveLength(1);
        expect(
            screen.queryByRole('button', { name: 'Assign crew & equipment' }),
        ).not.toBeInTheDocument();
    });

    it('lists the jobs of a day by start time', async () => {
        const at = (hours: number, minutes = 0) => {
            const date = new Date();
            date.setHours(hours, minutes, 0, 0);

            return date.toISOString();
        };
        showDesk('dispatch_view=schedule', [
            job(1, {
                scheduled_start: at(19, 48),
                scheduled_end: at(20),
            }),
            job(3, { scheduled_start: at(17), scheduled_end: at(18) }),
        ]);

        await waitFor(() =>
            expect(
                screen
                    .getAllByText(/^DSP-\d$/)
                    .map((reference) => reference.textContent),
            ).toEqual(['DSP-3', 'DSP-1']),
        );
    });
});
