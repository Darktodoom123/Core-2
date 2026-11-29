import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    formatUsageMinutes,
    formatUtilizationPercent,
} from '@/components/workspace/fleet/asset-utilization';
import type { AssetUtilization } from '@/components/workspace/fleet/asset-utilization';
import { AssetUtilizationSection } from '@/components/workspace/fleet/asset-utilization-section';
import type { AssetViewModel } from '@/types/workspace';

const asset = {
    id: 7,
    code: 'TRK-7',
    name: 'Hilux',
} as unknown as AssetViewModel;

function utilizationFixture(
    overrides: Partial<AssetUtilization> = {},
): AssetUtilization {
    return {
        asset_id: 7,
        week_start: '2026-09-21',
        week_end: '2026-09-27',
        timezone: 'Asia/Manila',
        measured_until: '2026-09-23T10:00:00+08:00',
        utilized_minutes: 300,
        scheduled_minutes: 480,
        utilization_percent: 62.5,
        utilization_capped: false,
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

describe('AssetUtilizationSection', () => {
    let fetchMock: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        fetchMock = vi.fn(async () =>
            jsonResponse(200, { data: utilizationFixture() }),
        );
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('shows the weekly percentage, the minutes in use and the assigned time', async () => {
        render(<AssetUtilizationSection asset={asset} />);

        expect(await screen.findByText('62.5%')).toBeInTheDocument();
        expect(
            screen.getByText(/5h 00m in use of 8h 00m assigned/),
        ).toBeInTheDocument();
        expect(fetchMock).toHaveBeenCalledWith(
            '/operations/assets/7/utilization',
            expect.objectContaining({ credentials: 'same-origin' }),
        );
    });

    it('shows No scheduled time when the asset has no assigned time', async () => {
        fetchMock.mockResolvedValueOnce(
            jsonResponse(200, {
                data: utilizationFixture({
                    scheduled_minutes: 0,
                    utilized_minutes: 0,
                    utilization_percent: null,
                }),
            }),
        );

        render(<AssetUtilizationSection asset={asset} />);

        expect(
            await screen.findByText('No scheduled time'),
        ).toBeInTheDocument();
        expect(
            screen.getByText(
                'This asset has no assigned time in the week so far.',
            ),
        ).toBeInTheDocument();
    });

    it('explains the cap when recorded use exceeds assigned time', async () => {
        fetchMock.mockResolvedValueOnce(
            jsonResponse(200, {
                data: utilizationFixture({
                    utilized_minutes: 600,
                    utilization_percent: 100,
                    utilization_capped: true,
                }),
            }),
        );

        render(<AssetUtilizationSection asset={asset} />);

        expect(await screen.findByText('100%')).toBeInTheDocument();
        expect(
            screen.getByText(
                'Recorded use is longer than assigned time, so it is shown as 100%.',
            ),
        ).toBeInTheDocument();
    });

    it('shows an error and retries when the user asks again', async () => {
        fetchMock
            .mockResolvedValueOnce(
                jsonResponse(500, { message: 'Server error' }),
            )
            .mockResolvedValueOnce(
                jsonResponse(200, { data: utilizationFixture() }),
            );

        render(<AssetUtilizationSection asset={asset} />);

        expect(
            await screen.findByText('Utilization could not be loaded.'),
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

        expect(await screen.findByText('62.5%')).toBeInTheDocument();
        await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    });

    it('treats a network failure as an error the user can retry', async () => {
        fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));

        render(<AssetUtilizationSection asset={asset} />);

        expect(
            await screen.findByText('Utilization could not be loaded.'),
        ).toBeInTheDocument();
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
