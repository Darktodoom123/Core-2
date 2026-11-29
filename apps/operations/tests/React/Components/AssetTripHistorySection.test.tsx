import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    businessToday,
    earliestTripDate,
    formatStopDuration,
    tripHistoryUrl,
} from '@/components/workspace/fleet/asset-trip-history';
import type { AssetTripHistory } from '@/components/workspace/fleet/asset-trip-history';
import { AssetTripHistorySection } from '@/components/workspace/fleet/asset-trip-history-section';
import type { AssetViewModel } from '@/types/workspace';

vi.mock('@/components/workspace/fleet/asset-trip-history-map', async () => {
    const React = await import('react');

    return {
        default: () =>
            React.createElement('div', { 'data-testid': 'trip-map' }),
    };
});

const asset = {
    id: 7,
    code: 'TRK-7',
    name: 'Hilux',
} as unknown as AssetViewModel;

function tripFixture(
    overrides: Partial<AssetTripHistory> = {},
): AssetTripHistory {
    return {
        asset_id: 7,
        date: '2026-11-18',
        timezone: 'Asia/Manila',
        retention_days: 30,
        point_count: 3,
        points: [
            {
                latitude: 14.5995,
                longitude: 120.9842,
                captured_at: '2026-11-18T01:00:00+00:00',
                speed: null,
            },
            {
                latitude: 14.62,
                longitude: 121,
                captured_at: '2026-11-18T01:10:00+00:00',
                speed: null,
            },
            {
                latitude: 14.6201,
                longitude: 121.0001,
                captured_at: '2026-11-18T01:20:00+00:00',
                speed: null,
            },
        ],
        start: {
            latitude: 14.5995,
            longitude: 120.9842,
            captured_at: '2026-11-18T01:00:00+00:00',
        },
        end: {
            latitude: 14.6201,
            longitude: 121.0001,
            captured_at: '2026-11-18T01:20:00+00:00',
        },
        stops: [
            {
                latitude: 14.62,
                longitude: 121,
                arrived_at: '2026-11-18T01:10:00+00:00',
                departed_at: '2026-11-18T01:20:00+00:00',
                duration_seconds: 600,
            },
        ],
        distance_metres: 2350,
        truncated: false,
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

describe('AssetTripHistorySection', () => {
    let fetchMock: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        // 03:00 UTC is 11:00 on 18 November in Asia/Manila.
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-11-18T03:00:00Z'));
        fetchMock = vi.fn(async () =>
            jsonResponse(200, { data: tripFixture() }),
        );
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('renders start, stops with their duration and end from the trip fixture', async () => {
        render(<AssetTripHistorySection asset={asset} />);

        expect(await screen.findByText('Start')).toBeInTheDocument();
        expect(screen.getByText('End')).toBeInTheDocument();
        expect(screen.getByText('Stop')).toBeInTheDocument();
        expect(screen.getByText(/10 min stopped/)).toBeInTheDocument();
        expect(screen.getByRole('list', { name: 'Stops' })).toBeInTheDocument();
        expect(await screen.findByTestId('trip-map')).toBeInTheDocument();

        expect(fetchMock).toHaveBeenCalledWith(
            '/operations/assets/7/location-history?date=2026-11-18',
            expect.objectContaining({ credentials: 'same-origin' }),
        );
    });

    it('limits the date picker to the retention window and refetches the chosen day', async () => {
        render(<AssetTripHistorySection asset={asset} />);
        await screen.findByText('Start');

        const dateInput = screen.getByLabelText('Day') as HTMLInputElement;
        expect(dateInput).toHaveAttribute('min', '2026-10-19');
        expect(dateInput).toHaveAttribute('max', '2026-11-18');
        expect(dateInput.value).toBe('2026-11-18');

        fireEvent.change(dateInput, { target: { value: '2026-11-17' } });

        await waitFor(() =>
            expect(fetchMock).toHaveBeenLastCalledWith(
                '/operations/assets/7/location-history?date=2026-11-17',
                expect.anything(),
            ),
        );
    });

    it('shows the empty copy and no map when the day has no positions', async () => {
        fetchMock.mockResolvedValueOnce(
            jsonResponse(200, {
                data: tripFixture({
                    point_count: 0,
                    points: [],
                    start: null,
                    end: null,
                    stops: [],
                    distance_metres: 0,
                }),
            }),
        );

        render(<AssetTripHistorySection asset={asset} />);

        expect(
            await screen.findByText('No trip recorded for this day'),
        ).toBeInTheDocument();
        expect(screen.queryByTestId('trip-map')).not.toBeInTheDocument();
    });

    it('shows the tracking-unavailable copy on 503 and retries when asked', async () => {
        fetchMock
            .mockResolvedValueOnce(
                jsonResponse(503, { error: 'tracking_unavailable' }),
            )
            .mockResolvedValueOnce(jsonResponse(200, { data: tripFixture() }));

        render(<AssetTripHistorySection asset={asset} />);

        expect(
            await screen.findByText('Trip history is unavailable right now'),
        ).toBeInTheDocument();
        expect(
            screen.getByText(
                'The tracking service is not responding. Try again in a few minutes.',
            ),
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

        expect(await screen.findByText('Start')).toBeInTheDocument();
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('shows the generic error copy when the request fails with a server error', async () => {
        fetchMock.mockResolvedValueOnce(
            jsonResponse(500, { message: 'Server error.' }),
        );

        render(<AssetTripHistorySection asset={asset} />);

        expect(
            await screen.findByText('Trip history could not be loaded'),
        ).toBeInTheDocument();
        expect(screen.getByText('Server error.')).toBeInTheDocument();
    });
});

describe('asset trip history helpers', () => {
    it('reads today in Philippine time, not the viewer time zone', () => {
        // 17:00 UTC on 17 November is 01:00 on 18 November in Manila.
        expect(businessToday(new Date('2026-11-17T17:00:00Z'))).toBe(
            '2026-11-18',
        );
        expect(businessToday(new Date('2026-11-17T15:00:00Z'))).toBe(
            '2026-11-17',
        );
    });

    it('computes the earliest selectable day from the retention window', () => {
        expect(earliestTripDate('2026-11-18', 30)).toBe('2026-10-19');
        expect(earliestTripDate('2026-11-18')).toBe('2026-10-19');
        // 30 days before 5 March 2026 crosses February (28 days in 2026).
        expect(earliestTripDate('2026-03-05', 30)).toBe('2026-02-03');
    });

    it('formats stop durations in minutes or hours', () => {
        expect(formatStopDuration(600)).toBe('10 min');
        expect(formatStopDuration(420)).toBe('7 min');
        expect(formatStopDuration(3900)).toBe('1h 05m');
        expect(formatStopDuration(0)).toBe('0 min');
    });

    it('builds the history URL for an asset and day', () => {
        expect(tripHistoryUrl(7, '2026-11-18')).toBe(
            '/operations/assets/7/location-history?date=2026-11-18',
        );
    });
});
