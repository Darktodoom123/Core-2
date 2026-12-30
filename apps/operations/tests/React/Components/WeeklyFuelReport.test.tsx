import { router } from '@inertiajs/react';
import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WeeklyFuelReportCard } from '@/components/workspace/fuel/weekly/weekly-fuel-report-card';
import type { WeeklyFuelSummary } from '@/types/workspace-fuel-weekly';
import {
    emptyWeeklyFuelSummary,
    jsonResponse,
    weeklyFuelLogRow,
    weeklyFuelSummary,
    weeklyFuelUnit,
} from '../fixtures/weekly-fuel-summary';

vi.mock('@inertiajs/react', () => ({
    usePage: () => ({
        url: `${window.location.pathname}${window.location.search}`,
        props: {},
    }),
    router: {
        visit: vi.fn(),
        replace: vi.fn(({ url }: { url: string }) => {
            window.history.replaceState({}, '', url);
        }),
    },
}));

const fetchMock = vi.fn();

function requestedUrls(): string[] {
    return fetchMock.mock.calls.map(([url]) => String(url));
}

async function open(data: WeeklyFuelSummary = weeklyFuelSummary()) {
    fetchMock.mockResolvedValue(jsonResponse(data));
    render(<WeeklyFuelReportCard />);

    return screen.findByTestId('weekly-fuel-summary');
}

function section(name: string): HTMLElement {
    const region = screen.getByRole('heading', { name }).closest('section');

    if (!region) {
        throw new Error(`No section for ${name}`);
    }

    return region;
}

beforeEach(() => {
    vi.clearAllMocks();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    window.history.replaceState({}, '', '/?view=reports&report=fuel');
});

afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState({}, '', '/');
});

describe('Weekly fuel report: choosing a week', () => {
    it('opens on this week and keeps the chosen week in the URL', async () => {
        await open();
        expect(requestedUrls()).toEqual([
            '/operations/reports/weekly-fuel-summary',
        ]);
        expect(screen.getByText('Nov 16 – Nov 22, 2026')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Previous week' }));
        await waitFor(() =>
            expect(requestedUrls().at(-1)).toBe(
                '/operations/reports/weekly-fuel-summary?date=2026-11-09',
            ),
        );
        const params = new URLSearchParams(window.location.search);
        expect(params.get('fuel_week')).toBe('2026-11-09');
        expect(params.get('report')).toBe('fuel');
    });

    it('reads the week from the URL and ignores one that is not a date', async () => {
        window.history.replaceState({}, '', '/?fuel_week=2026-11-18');
        const { unmount } = render(<WeeklyFuelReportCard />);
        expect(requestedUrls()).toEqual([
            '/operations/reports/weekly-fuel-summary?date=2026-11-18',
        ]);
        unmount();

        window.history.replaceState({}, '', '/?fuel_week=2026-02-31');
        render(<WeeklyFuelReportCard />);
        expect(requestedUrls().at(-1)).toBe(
            '/operations/reports/weekly-fuel-summary',
        );
    });

    it('stops at the running week and says what it is compared with', async () => {
        const base = weeklyFuelSummary();
        await open(
            weeklyFuelSummary({ week: { ...base.week, is_current: true } }),
        );

        const next = screen.getByRole('button', { name: 'Next week' });
        expect(next).toHaveAttribute('aria-disabled', 'true');
        fireEvent.click(next);
        expect(router.replace).not.toHaveBeenCalled();
        expect(
            screen.getByText(/still running.*full week before/i),
        ).toBeInTheDocument();
    });

    it('goes to a typed date, back to this week, and steps while loading', async () => {
        await open();

        const date = screen.getByLabelText('Go to the week of');
        fireEvent.change(date, { target: { value: '2026-10-07' } });
        fireEvent.blur(date);
        await waitFor(() =>
            expect(requestedUrls().at(-1)).toContain('date=2026-10-07'),
        );

        fetchMock.mockReturnValue(new Promise(() => undefined));
        await screen.findByTestId('weekly-fuel-summary');
        fireEvent.click(screen.getByRole('button', { name: 'Previous week' }));
        fireEvent.click(screen.getByRole('button', { name: 'Previous week' }));
        await waitFor(() =>
            expect(requestedUrls().at(-1)).toContain('date=2026-11-02'),
        );

        fireEvent.click(screen.getByRole('button', { name: 'This week' }));
        await waitFor(() =>
            expect(requestedUrls().at(-1)).toBe(
                '/operations/reports/weekly-fuel-summary',
            ),
        );
        expect(window.location.search).not.toContain('fuel_week');
    });

    it('ignores a late answer for a week the user has left', async () => {
        await open();

        let answerOldWeek: (value: Response) => void = () => undefined;
        fetchMock
            .mockReturnValueOnce(
                new Promise<Response>((resolve) => {
                    answerOldWeek = resolve;
                }),
            )
            .mockResolvedValueOnce(
                jsonResponse(
                    weeklyFuelSummary({
                        week: {
                            ...weeklyFuelSummary().week,
                            label: 'The chosen week',
                        },
                    }),
                ),
            );

        fireEvent.click(screen.getByRole('button', { name: 'Previous week' }));
        fireEvent.click(screen.getByRole('button', { name: 'Previous week' }));
        expect(await screen.findByText('The chosen week')).toBeInTheDocument();

        await act(async () => {
            answerOldWeek(
                jsonResponse(
                    weeklyFuelSummary({
                        week: {
                            ...weeklyFuelSummary().week,
                            label: 'The old week',
                        },
                    }),
                ),
            );
        });
        expect(screen.queryByText('The old week')).toBeNull();
        expect(screen.getByText('The chosen week')).toBeInTheDocument();
    });
});

describe('Weekly fuel report: what it says', () => {
    it('shows each headline figure with the change in words and sign', async () => {
        const summary = await open();
        const figures = within(summary).getByTestId('weekly-fuel-figures');

        expect(figures).toHaveTextContent('545 L');
        expect(figures).toHaveTextContent(
            '+45 L, up from 500 L the week before',
        );
        expect(figures).toHaveTextContent('₱35,425.00');
        expect(figures).toHaveTextContent(
            '−₱575.00, down from ₱36,000.00 the week before',
        );
        expect(figures).toHaveTextContent('Flagged refuels3');
        expect(figures).toHaveTextContent(
            /meter, station, price and receipt warnings/i,
        );
    });

    it('does not compare with a week without refuels, and says when the spend is not complete', async () => {
        const base = weeklyFuelSummary();
        const summary = await open(
            weeklyFuelSummary({
                summary: { unpriced_litres: 120 },
                previous_summary: {
                    ...base.previous_summary,
                    total_litres_consumed: 0,
                    total_spend: 0,
                    logs_count: 0,
                },
            }),
        );
        const figures = within(summary).getByTestId('weekly-fuel-figures');

        expect(figures).toHaveTextContent('No refuels the week before');
        expect(figures).not.toHaveTextContent('up from');
        expect(
            within(figures).getByTestId('weekly-unpriced-litres'),
        ).toHaveTextContent(
            '120 L has no price yet, so it is not in the spend',
        );
    });

    it('names the unit over its expected rate and links each refuel behind it', async () => {
        await open();
        const over = section('Over expected');

        expect(over).toHaveTextContent('TRK-505');
        expect(over).toHaveTextContent('50% over expected');
        expect(over).toHaveTextContent('Highest refuel: 80% over');
        expect(over).toHaveTextContent('Actual 2 km/L');
        expect(over).toHaveTextContent('Expected 3 km/L');
        expect(over).toHaveTextContent('Duplicate receipt');
        expect(over).not.toHaveTextContent('Effective burn rate');

        const refuel = within(over).getByRole('link', {
            name: /FUEL-REQ-105/,
        });
        expect(refuel).toHaveAttribute(
            'href',
            '/?view=fuel&fuel_tab=consumption&fuel_request=105',
        );
        fireEvent.click(refuel);
        expect(router.visit).toHaveBeenCalledWith(
            '/?view=fuel&fuel_tab=consumption&fuel_request=105',
        );
    });

    it('says when a unit is under on average but had one refuel far over', async () => {
        const base = weeklyFuelSummary();
        await open(
            weeklyFuelSummary({
                over_expected: [
                    {
                        ...base.over_expected[0],
                        over_percent: -4,
                        highest_over_percent: 32,
                    },
                ],
            }),
        );
        const over = section('Over expected');

        expect(over).toHaveTextContent('4% under expected');
        expect(over).toHaveTextContent('Highest refuel: 32% over');
    });

    it('does not call the week clear when no unit could be checked', async () => {
        await open(
            weeklyFuelSummary({
                over_expected: [],
                by_asset: [
                    weeklyFuelUnit({
                        average_burn_rate: null,
                        baseline_burn_rate: null,
                        over_percent: null,
                        anomaly_count: 0,
                    }),
                ],
                not_evaluated: [
                    {
                        asset_id: 5,
                        asset_code: 'TRK-505',
                        asset_name: 'Hino Prime Mover',
                        reason: 'no_baseline',
                    },
                    {
                        asset_id: 6,
                        asset_code: 'CRN-01',
                        asset_name: 'Tadano',
                        reason: 'no_meter_reading',
                    },
                ],
            }),
        );
        const over = section('Over expected');

        expect(over).toHaveTextContent('No unit could be checked this week');
        expect(over).not.toHaveTextContent('No unit used');
        const unchecked = within(over).getByTestId('fuel-not-evaluated');
        expect(unchecked).toHaveTextContent(
            'TRK-505: no expected rate recorded',
        );
        expect(unchecked).toHaveTextContent(
            'CRN-01: no meter reading to work out a rate',
        );
    });

    it('lists refuels over the requested litres with both amounts', async () => {
        await open(
            weeklyFuelSummary({
                flagged_quantity: [
                    {
                        log_id: 1002,
                        fuel_request_id: 106,
                        reference: 'FUEL-REQ-106',
                        asset_id: null,
                        asset_code: null,
                        recorded_at: '2026-11-19T04:00:00Z',
                        station: null,
                        requested_litres: 100,
                        quantity_litres: 130,
                        variance_litres: 30,
                        variance_percentage: 30,
                        reason: null,
                    },
                ],
            }),
        );
        const quantity = section('More than requested');

        expect(quantity).toHaveTextContent('No unit linked');
        expect(quantity).toHaveTextContent('Requested 100 L, received 130 L');
        expect(quantity).toHaveTextContent('+30 L (30% over)');
        expect(
            within(quantity).getByRole('link', { name: /FUEL-REQ-106/ }),
        ).toHaveAttribute('href', expect.stringContaining('fuel_request=106'));
    });

    it('shows the server comparison for each unit, never one worked out here', async () => {
        await open(
            weeklyFuelSummary({
                by_asset: [
                    weeklyFuelUnit({ over_percent: 47.3 }),
                    weeklyFuelUnit({
                        asset_id: 6,
                        asset_code: 'TRK-ECON',
                        over_percent: -20,
                        anomaly_count: 0,
                        total_cost: 0,
                    }),
                ],
            }),
        );
        const rows = within(section('Fuel by unit'))
            .getAllByRole('row')
            .slice(1);

        expect(rows).toHaveLength(2);
        expect(rows[0]).toHaveTextContent('47.3% over · 1 flagged');
        expect(rows[1]).toHaveTextContent('20% under');
        expect(rows[1]).toHaveTextContent('No price yet');
        expect(rows[1]).not.toHaveTextContent('flagged');
    });

    it('keeps prices, sources and stations under details', async () => {
        const summary = await open();
        const details = within(summary)
            .getByText('Prices, sources and stations')
            .closest('details');

        expect(details).not.toBeNull();
        expect(details).not.toHaveAttribute('open');
        expect(details).toHaveTextContent('Requested500 L');
        expect(details).toHaveTextContent('Received545 L (+45 L, 9% over)');
        expect(details).toHaveTextContent('₱65.00');
        expect(details).toHaveTextContent('Petron PO');
        expect(details).toHaveTextContent('Petron Balagtas');
        expect(
            within(details!).getByTestId('weekly-petron-compliance'),
        ).toHaveTextContent('82.5%');
        expect(
            within(details!).getByTestId('weekly-po-hygiene'),
        ).toHaveTextContent('3 open, 1 expired, 2 replaced, 1 cancelled');
    });

    it('pages through the refuels of the week and starts again in another week', async () => {
        const base = weeklyFuelSummary();
        await open(
            weeklyFuelSummary({
                logs: {
                    data: [weeklyFuelLogRow()],
                    meta: {
                        current_page: 1,
                        last_page: 2,
                        per_page: 25,
                        total: 30,
                    },
                },
            }),
        );
        const logs = section('Refuels logged this week');
        expect(logs).toHaveTextContent('1–25 of 30 refuels');

        fetchMock.mockResolvedValue(
            jsonResponse(
                weeklyFuelSummary({
                    week: base.week,
                    logs: {
                        data: [
                            weeklyFuelLogRow(
                                { id: 1090 },
                                { id: 190, reference: 'FUEL-REQ-190' },
                            ),
                        ],
                        meta: {
                            current_page: 2,
                            last_page: 2,
                            per_page: 25,
                            total: 30,
                        },
                    },
                }),
            ),
        );
        fireEvent.click(
            within(logs).getByRole('button', { name: 'Next page' }),
        );
        expect(
            await within(logs).findByText(/FUEL-REQ-190/),
        ).toBeInTheDocument();
        expect(requestedUrls().at(-1)).toBe(
            '/operations/reports/weekly-fuel-summary?logs_page=2',
        );

        fireEvent.click(screen.getByRole('button', { name: 'Previous week' }));
        await waitFor(() =>
            expect(requestedUrls().at(-1)).toBe(
                '/operations/reports/weekly-fuel-summary?date=2026-11-09',
            ),
        );
    });
});

describe('Weekly fuel report: when there is nothing to show', () => {
    it('says it is loading', () => {
        fetchMock.mockReturnValue(new Promise(() => undefined));
        render(<WeeklyFuelReportCard />);

        expect(screen.getByRole('status')).toHaveTextContent(
            'Loading the fuel summary',
        );
    });

    it('says plainly that a week has no refuels and keeps the week picker', async () => {
        await open(emptyWeeklyFuelSummary());

        expect(
            screen.getByText('No fuel was logged in this week'),
        ).toBeInTheDocument();
        expect(screen.queryByRole('table')).toBeNull();
        expect(screen.queryByText('Over expected')).toBeNull();
        expect(
            screen.getByRole('button', { name: 'Previous week' }),
        ).toBeEnabled();
    });

    it('offers a retry after an error', async () => {
        fetchMock.mockResolvedValueOnce(jsonResponse(null, 500));
        render(<WeeklyFuelReportCard />);

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'Could not load the fuel summary',
        );
        fetchMock.mockResolvedValueOnce(jsonResponse(weeklyFuelSummary()));
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

        expect(
            await screen.findByTestId('weekly-fuel-summary'),
        ).toBeInTheDocument();
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('says who can help when the summary is not allowed', async () => {
        fetchMock.mockResolvedValueOnce(jsonResponse(null, 403));
        render(<WeeklyFuelReportCard />);

        expect(
            await screen.findByText('You cannot open the weekly fuel summary'),
        ).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    });
});

describe('Weekly fuel report: fills without a price', () => {
    it('says Not recorded, never a zero spend, when no fill of the week has a price', async () => {
        const summary = await open(
            weeklyFuelSummary({
                summary: {
                    total_spend: 0,
                    priced_litres: 0,
                    unpriced_litres: 545,
                },
            }),
        );
        const figures = within(summary).getByTestId('weekly-fuel-figures');

        expect(figures).toHaveTextContent('SpentNot recorded');
        expect(figures).not.toHaveTextContent('₱0.00');
        expect(figures).not.toHaveTextContent('down from ₱36,000.00');
    });

    it('does not compare spend when either week has litres without a price', async () => {
        const base = weeklyFuelSummary();
        const summary = await open(
            weeklyFuelSummary({
                previous_summary: {
                    ...base.previous_summary,
                    priced_litres: 400,
                },
            }),
        );
        const figures = within(summary).getByTestId('weekly-fuel-figures');

        expect(figures).toHaveTextContent('₱35,425.00');
        expect(figures).not.toHaveTextContent('₱575.00');
        expect(figures).toHaveTextContent(
            'Some fuel of the week before has no price yet, so the spend is not compared.',
        );
        expect(figures).toHaveTextContent('+45 L, up from 500 L');
    });
});

describe('Weekly fuel report: a refuel pumped on an earlier day', () => {
    it('keeps the log week, says so, and shows when the fuel was pumped', async () => {
        const data = weeklyFuelSummary();
        data.over_expected[0].logs[0] = {
            ...data.over_expected[0].logs[0],
            pumped_at: '2026-11-15T08:40:00Z',
            is_proxy_recorded: false,
        };
        data.flagged_quantity = [
            {
                log_id: 1002,
                fuel_request_id: 106,
                reference: 'FUEL-REQ-106',
                asset_id: 5,
                asset_code: 'TRK-505',
                recorded_at: '2026-11-19T04:00:00Z',
                pumped_at: '2026-11-18T08:40:00Z',
                is_proxy_recorded: true,
                station: null,
                requested_litres: 100,
                quantity_litres: 130,
                variance_litres: 30,
                variance_percentage: 30,
                reason: null,
            },
        ];
        data.logs.data = [
            weeklyFuelLogRow({
                pumped_at: '2026-11-17T08:40:00Z',
                is_proxy_recorded: false,
            }),
        ];
        await open(data);

        expect(section('Over expected')).toHaveTextContent(
            /Logged .+Pumped .+ \(phone time\)/,
        );
        expect(section('More than requested')).toHaveTextContent(
            /Pumped .+ \(entered by office\)/,
        );
        const logs = section('Refuels logged this week');
        expect(logs).toHaveTextContent(
            'A refuel counts in the week it was logged. Late ones also show when they were pumped.',
        );
        expect(logs).toHaveTextContent(/Pumped .+ \(phone time\)/);
    });

    it('shows no pump line for a refuel pumped the day it was logged', async () => {
        const summary = await open();

        expect(summary).not.toHaveTextContent('Pumped');
    });
});
