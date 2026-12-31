import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    formatUsageMinutes,
    formatUtilizationPercent,
} from '@/components/workspace/fleet/asset-utilization';
import {
    fuelFact,
    maintenanceFact,
    permitsFact,
    utilizationFact,
} from '@/components/workspace/fleet/fleet-asset-facts';
import { FleetFactGrid } from '@/components/workspace/fleet/fleet-fact-grid';
import type { AssetViewModel } from '@/types/workspace';
import type { AssetSnapshotViewModel } from '@/types/workspace-assets';

const asset = {
    id: 7,
    code: 'TRK-7',
    dispatch_occupancy: null,
    next_pm_due_at: null,
    next_pm_state: 'not_recorded',
} as unknown as AssetViewModel;

const where = {
    kind: 'position',
    place: 'Bonifacio High Street, Taguig',
    source: 'Phone position, 12 min ago',
} as const;

function snapshot(
    overrides: Partial<AssetSnapshotViewModel> = {},
): AssetSnapshotViewModel {
    return {
        week: {
            start: '2026-12-28',
            end: '2027-01-03',
            label: 'Dec 28 – Jan 3, 2027',
        },
        next_job: {
            id: 31,
            reference: 'DSP-31',
            title: 'Girder lift',
            site: 'Pier 4',
            status: { value: 'scheduled', label: 'Scheduled' },
            scheduled_start: '2026-12-30T08:00:00+08:00',
            scheduled_end: '2026-12-30T17:00:00+08:00',
        },
        fuel: {
            litres: 182.5,
            logs_count: 2,
            requested_litres: 200,
            burn_rate: 12.4,
            baseline_burn_rate: 11,
            burn_rate_unit: 'L/hr',
            variance_percent: 12.7,
            anomalies_count: 1,
        },
        utilization: {
            utilized_minutes: 300,
            scheduled_minutes: 480,
            utilization_percent: 62.5,
            utilization_capped: false,
            actual_percent: 62.5,
            measured_until: '2026-12-28T10:00:00+08:00',
        },
        restricted: [],
        ...overrides,
    };
}

function jsonResponse(status: number, body: unknown): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => body,
    } as unknown as Response;
}

function cell(label: string): HTMLElement {
    return screen.getByText(label).parentElement!;
}

function grid(shown: AssetViewModel = asset) {
    return <FleetFactGrid asset={shown} location={where} place={where.place} />;
}

describe('FleetFactGrid', () => {
    let fetchMock: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        fetchMock = vi.fn(async () => jsonResponse(200, { data: snapshot() }));
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => vi.unstubAllGlobals());

    it('answers where, next job, maintenance, permits, fuel and use without a tab', async () => {
        render(grid());

        expect(await screen.findByText('62.5%')).toBeInTheDocument();
        expect(cell('Where')).toHaveTextContent(
            'Bonifacio High Street, TaguigPhone position, 12 min ago',
        );
        expect(
            within(cell('Next job')).getByRole('link', { name: 'DSP-31' }),
        ).toHaveAttribute('href', '/operations/dispatch-jobs/31');
        expect(cell('Next job')).toHaveTextContent('Scheduled · Pier 4');
        expect(cell('Next maintenance')).toHaveTextContent('Not recorded');
        expect(cell('Permits')).toHaveTextContent('Not evaluated');
        expect(cell('Fuel logged this week')).toHaveTextContent('182.5 L');
        expect(cell('Used this week')).toHaveTextContent(
            '5h 00m operating + driving of 8h 00m assigned',
        );
        expect(
            screen.getByText('Week of Dec 28 – Jan 3, 2027'),
        ).toBeInTheDocument();
        expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
            '/operations/assets/7/snapshot',
            expect.objectContaining({ credentials: 'same-origin' }),
        );
    });

    it('names a restricted part instead of showing it as empty', async () => {
        fetchMock.mockResolvedValueOnce(
            jsonResponse(200, {
                data: snapshot({
                    next_job: null,
                    fuel: null,
                    utilization: null,
                    restricted: ['next_job', 'fuel', 'utilization'],
                }),
            }),
        );

        render(grid());

        expect(
            await screen.findAllByText('Not visible to your role'),
        ).toHaveLength(3);
    });

    it('keeps what the page already knows when the snapshot fails, and retries', async () => {
        fetchMock.mockResolvedValueOnce(jsonResponse(500, { message: 'x' }));

        render(grid());

        expect(
            await screen.findByText(
                "The next job and this week's figures could not be loaded.",
            ),
        ).toBeInTheDocument();
        expect(cell('Where')).toHaveTextContent('Phone position');
        expect(cell('Fuel logged this week')).toHaveTextContent('Not loaded');

        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

        expect(await screen.findByText('62.5%')).toBeInTheDocument();
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('treats a network failure and an unknown answer as errors', async () => {
        fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
        const { rerender } = render(grid());

        expect(await screen.findAllByText('Not loaded')).toHaveLength(3);

        fetchMock.mockResolvedValueOnce(jsonResponse(200, { data: {} }));
        rerender(grid({ ...asset, id: 8 }));

        expect(await screen.findAllByText('Not loaded')).toHaveLength(3);
    });

    it('never shows a late answer about the previous unit', async () => {
        let answerFirst: (response: Response) => void = () => undefined;
        fetchMock
            .mockImplementationOnce(
                () =>
                    new Promise<Response>((resolve) => {
                        answerFirst = resolve;
                    }),
            )
            .mockResolvedValueOnce(
                jsonResponse(200, {
                    data: snapshot({
                        next_job: { ...snapshot().next_job!, reference: 'NEW' },
                    }),
                }),
            );

        const { rerender } = render(grid());
        rerender(grid({ ...asset, id: 8, code: 'TRK-8' }));
        expect(await screen.findByText('NEW')).toBeInTheDocument();

        answerFirst(jsonResponse(200, { data: snapshot() }));
        await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

        expect(screen.getByText('NEW')).toBeInTheDocument();
        expect(screen.queryByText('DSP-31')).toBeNull();
    });
});

describe('asset facts', () => {
    const now = new Date('2026-12-28T12:00:00+08:00');

    it('words the maintenance state the server decided', () => {
        const due = (next_pm_due_at: string | null, next_pm_state: string) =>
            maintenanceFact(
                { next_pm_due_at, next_pm_state } as AssetViewModel,
                now,
            );

        expect(due('2026-12-20T08:00:00+08:00', 'overdue')).toMatchObject({
            value: 'Overdue',
            tone: 'danger',
        });
        expect(due('2027-01-04T08:00:00+08:00', 'due_soon')).toMatchObject({
            notes: ['Due in 7 days'],
            tone: 'warning',
        });
        expect(due(null, 'not_recorded').value).toBe('Not recorded');
    });

    it('leads with a permit that blocks dispatch', () => {
        expect(
            permitsFact({
                permit_compliance: {
                    state: 'expired',
                    blocks_dispatch: true,
                    items: [
                        {
                            category: 'registrations',
                            label: 'LTO registration',
                            state: 'expired',
                            expires_at: '2026-12-01',
                            days_left: -27,
                            blocks_dispatch: true,
                        },
                    ],
                },
            } as unknown as AssetViewModel),
        ).toEqual({
            value: 'Stops dispatch, see above',
            notes: [],
            tone: 'danger',
        });
    });

    it('compares fuel with the expected rate, or says why it cannot', () => {
        expect(fuelFact(snapshot()).notes).toEqual([
            '2 fills',
            'Burn rate 12.4 L/hr, expected 11 L/hr: 12.7% more fuel than expected',
            '1 fill flagged for review',
        ]);
        expect(
            fuelFact(
                snapshot({
                    fuel: {
                        ...snapshot().fuel!,
                        burn_rate: null,
                        variance_percent: null,
                        anomalies_count: 0,
                    },
                }),
            ).notes,
        ).toContain('Burn rate not evaluated: no usable meter reading');
        expect(
            fuelFact(snapshot({ fuel: { ...snapshot().fuel!, logs_count: 0 } }))
                .value,
        ).toBe('No fuel recorded');
    });

    it('gives both times and no percentage when the cap was reached', () => {
        const use = snapshot().utilization!;

        for (const actual_percent of [125, undefined]) {
            expect(
                utilizationFact(
                    snapshot({
                        utilization: {
                            ...use,
                            utilized_minutes: 600,
                            utilization_percent: 100,
                            utilization_capped: true,
                            actual_percent,
                        },
                    }),
                ),
            ).toEqual({
                value: 'Over assigned time',
                notes: [
                    '10h 00m operating + driving, 8h 00m assigned',
                    'No percentage: more time is recorded than was assigned.',
                ],
                tone: 'default',
            });
        }
    });

    it('separates no assigned time from no use', () => {
        expect(
            utilizationFact(
                snapshot({
                    utilization: {
                        ...snapshot().utilization!,
                        utilized_minutes: 0,
                        scheduled_minutes: 0,
                        utilization_percent: null,
                    },
                }),
            ),
        ).toMatchObject({
            value: 'No scheduled time',
            notes: ['This asset has no assigned time in the week so far.'],
        });
    });
});

describe('asset utilization formatting', () => {
    it('formats the percentage with a null label, whole numbers and one decimal', () => {
        expect(formatUtilizationPercent(null)).toBe('No scheduled time');
        expect(formatUtilizationPercent(100)).toBe('100%');
        expect(formatUtilizationPercent(62.5)).toBe('62.5%');
    });

    it('formats minutes as hours and two-digit minutes, reading negatives as zero', () => {
        expect(formatUsageMinutes(0)).toBe('0h 00m');
        expect(formatUsageMinutes(61)).toBe('1h 01m');
        expect(formatUsageMinutes(-5)).toBe('0h 00m');
    });
});
