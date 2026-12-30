import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DispatchReport } from '@/components/workspace/reports/dispatch-report';
import { OperatorReport } from '@/components/workspace/reports/operator-report';
import { OverviewReport } from '@/components/workspace/reports/overview-report';
import { UtilizationReport } from '@/components/workspace/reports/utilization-report';

vi.mock('@inertiajs/react', () => ({
    router: {
        replace: ({ url }: { url: string }) =>
            window.history.replaceState({}, '', url),
    },
    usePage: () => ({
        url: window.location.pathname + window.location.search,
        props: {},
    }),
    Link: ({
        href,
        children,
        ...rest
    }: {
        href: string;
        children: React.ReactNode;
    }) => (
        <a href={href} {...rest}>
            {children}
        </a>
    ),
}));

const days = { from: '2026-12-21', to: '2026-12-27' };
const meta = { current_page: 1, last_page: 1, per_page: 25, total: 1 };

let fetchMock: ReturnType<typeof vi.fn>;

const answer = (data: unknown, status = 200) =>
    fetchMock.mockImplementation(
        async () => new Response(JSON.stringify({ data }), { status }),
    );

beforeEach(() => {
    window.history.replaceState({}, '', '/?view=reports');
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

const dispatch = (overrides: Record<string, unknown> = {}) => ({
    definition: 'On time means completed by the scheduled end.',
    totals: {
        scheduled: 4,
        completed: 2,
        on_time: 1,
        late: 1,
        after_delay: 0,
        not_judged: 0,
        delayed: 1,
        cancelled: 1,
        open: 1,
        on_time_percent: 50,
    },
    reasons: [
        {
            reason: 'weather',
            label: 'Weather',
            jobs: 1,
            reports: 1,
            minutes: null,
            reports_without_minutes: 1,
        },
    ],
    outcome: 'all',
    rows: [
        {
            id: 7,
            reference: 'DSP-7',
            title: 'Girder lift',
            client: null,
            site: null,
            status: { value: 'completed', label: 'Completed' },
            outcome: { value: 'late', label: 'Finished late' },
            is_delayed: false,
            scheduled_start: '2026-12-22T08:00:00+08:00',
            scheduled_end: '2026-12-22T17:00:00+08:00',
            completed_at: '2026-12-22T19:05:00+08:00',
            cancelled_at: null,
            late_minutes: 125,
            delay_reasons: [],
            delay_minutes: null,
            cancellation_reason: null,
        },
    ],
    meta,
    ...overrides,
});

describe('DispatchReport', () => {
    it('gives the figures, the definition, reasons and each dispatch', async () => {
        const here =
            '/?view=reports&report=dispatch&from=2026-12-21&to=2026-12-27';
        window.history.replaceState({}, '', here);
        answer(dispatch());
        render(<DispatchReport days={days} />);

        expect(
            await screen.findByText(
                'On time means completed by the scheduled end.',
            ),
        ).toBeInTheDocument();
        expect(
            screen.getByText('50% of completed jobs with times'),
        ).toBeInTheDocument();
        expect(screen.getByText('2h 05m late')).toBeInTheDocument();
        // What crews reported, which is not the same as how late the job was.
        expect(
            screen.getByRole('columnheader', { name: 'Reported delay' }),
        ).toBeInTheDocument();
        expect(screen.getAllByText('Not recorded').length).toBeGreaterThan(0);
        expect(screen.getByRole('link', { name: 'DSP-7' })).toHaveAttribute(
            'href',
            `/operations/dispatch-jobs/7?return_to=${encodeURIComponent(here)}`,
        );
        expect(fetchMock).toHaveBeenCalledWith(
            '/operations/reports/dispatch?from=2026-12-21&to=2026-12-27&outcome=all&page=1',
            expect.anything(),
        );
    });

    it('narrows the list by result and says when nothing matches', async () => {
        answer(dispatch({ rows: [], meta: { ...meta, total: 0 } }));
        render(<DispatchReport days={days} />);
        await screen.findByText(
            'No dispatch in these days matches this choice.',
        );

        fireEvent.change(screen.getByLabelText('Show'), {
            target: { value: 'cancelled' },
        });

        await waitFor(() =>
            expect(fetchMock).toHaveBeenLastCalledWith(
                expect.stringContaining('outcome=cancelled'),
                expect.anything(),
            ),
        );
        expect(window.location.search).toContain('outcome=cancelled');
    });

    it('names the days when nothing was scheduled in them', async () => {
        answer(
            dispatch({
                totals: { ...dispatch().totals, scheduled: 0 },
                rows: [],
            }),
        );
        render(<DispatchReport days={days} />);

        expect(
            await screen.findByText(
                'No dispatch was scheduled to start Dec 21 – Dec 27, 2026. Choose other days.',
            ),
        ).toBeInTheDocument();
    });

    it('offers a retry after a failure and says when there is no access', async () => {
        answer(null, 500);
        const { unmount } = render(<DispatchReport days={days} />);
        const retry = await screen.findByRole('button', { name: 'Try again' });
        answer(dispatch());
        fireEvent.click(retry);
        expect(await screen.findByText('2h 05m late')).toBeInTheDocument();
        unmount();

        answer(null, 403);
        render(<DispatchReport days={days} />);
        expect(
            await screen.findByText('No access to this report'),
        ).toBeInTheDocument();
    });
});

describe('OperatorReport', () => {
    it('links each operator to the roster and to their shifts of the same days', async () => {
        answer({
            totals: {
                jobs_assigned: 3,
                jobs_completed: 2,
                declines: 1,
                operating_minutes: 600,
                days_at_warning: 1,
                days_at_cap: 0,
            },
            rows: [
                {
                    operator_id: 4,
                    name: 'Ana Operator',
                    is_active: true,
                    jobs_assigned: 3,
                    jobs_completed: 2,
                    declines: 1,
                    shifts: 2,
                    operating_minutes: 600,
                    on_duty_minutes: 720,
                    days_at_warning: 1,
                    days_at_cap: 0,
                    qualifications: [
                        {
                            name: 'Tower crane NC II',
                            expires_at: '2026-12-01',
                            is_expired: true,
                        },
                    ],
                },
            ],
            meta,
        });
        render(<OperatorReport days={days} />);

        expect(
            await screen.findByRole('link', { name: 'Ana Operator' }),
        ).toHaveAttribute('href', '/?view=assign&operator_open=4');
        expect(
            screen.getByRole('link', { name: /shifts of Ana Operator/ }),
        ).toHaveAttribute(
            'href',
            '/?view=reports&report=hours&operator_id=4&from=2026-12-21&to=2026-12-27',
        );
        expect(
            screen.getByText(/Tower crane NC II: expired/),
        ).toBeInTheDocument();
    });
});

const utilization = {
    totals: {
        units: 1,
        used_minutes: 600,
        scheduled_minutes: 480,
        utilization_percent: 100,
        is_capped: true,
        actual_percent: 125,
        idle_units: 0,
        over_scheduled_units: 1,
        unscheduled_units: 3,
    },
    rows: [
        {
            asset_id: 9,
            asset_code: 'CRN-9',
            asset_name: 'Mobile crane',
            kind: 'mobile_crane',
            used_minutes: 600,
            scheduled_minutes: 480,
            utilization_percent: 100,
            is_capped: true,
            actual_percent: 125,
            is_idle: false,
            idle_reason: null,
        },
    ],
    meta,
};

describe('UtilizationReport', () => {
    it('writes the real percentage beside the cap and narrows to cranes', async () => {
        answer(utilization);
        render(<UtilizationReport days={days} group="equipment" />);

        expect(
            (await screen.findAllByText('125% (over the scheduled time)'))
                .length,
        ).toBe(2);
        expect(
            screen.getByText('Used without a schedule: 3'),
        ).toBeInTheDocument();
        expect(fetchMock).toHaveBeenCalledWith(
            '/operations/reports/utilization?from=2026-12-21&to=2026-12-27&scope=equipment&sort=highest&page=1',
            expect.anything(),
        );

        fireEvent.click(screen.getByRole('button', { name: 'Cranes only' }));

        await waitFor(() =>
            expect(fetchMock).toHaveBeenLastCalledWith(
                expect.stringContaining('scope=cranes'),
                expect.anything(),
            ),
        );
    });

    it('asks for trucks under Fleet, least used first when chosen', async () => {
        answer({ ...utilization, rows: [] });
        render(<UtilizationReport days={days} group="fleet" />);
        await screen.findByText('No units in this group.');

        fireEvent.change(screen.getByLabelText('Sort'), {
            target: { value: 'lowest' },
        });

        await waitFor(() =>
            expect(fetchMock).toHaveBeenLastCalledWith(
                expect.stringContaining('scope=fleet&sort=lowest'),
                expect.anything(),
            ),
        );
    });
});

describe('OverviewReport', () => {
    it('gives one line per module, each leading to its report', async () => {
        answer({
            modules: [
                {
                    module: 'dispatch',
                    label: 'Dispatch',
                    headline: '2 of 4 scheduled dispatches completed',
                    figures: [],
                    attention: [
                        {
                            key: 'late',
                            label: 'Finished late',
                            count: 1,
                            href: '/?view=reports&report=dispatch&outcome=late',
                        },
                    ],
                    href: '/?view=reports&report=dispatch',
                },
            ],
        });
        render(<OverviewReport days={days} />);

        expect(
            await screen.findByText('2 of 4 scheduled dispatches completed'),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('link', { name: 'Dispatch report' }),
        ).toHaveAttribute('href', '/?view=reports&report=dispatch');
        expect(
            screen.getByRole('link', { name: 'Finished late: 1' }),
        ).toHaveAttribute(
            'href',
            '/?view=reports&report=dispatch&outcome=late',
        );
    });
});
