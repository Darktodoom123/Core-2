import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TodayAgenda } from '@/components/dashboards/today/today-agenda';
import type { DispatchJobViewModel } from '@/types/workspace';

const now = new Date(2026, 10, 13, 14, 0).getTime();

const job = {
    id: 1,
    reference: 'DSP-1',
    title: 'Lift 1',
    client: 'Arcwell',
    site: 'Pier 4',
    status: { value: 'scheduled', label: 'Scheduled' },
    priority: { value: 'routine', label: 'Routine' },
    scheduled_start: new Date(2026, 10, 13, 15, 0).toISOString(),
    scheduled_end: new Date(2026, 10, 13, 18, 0).toISOString(),
    personnel_assignments: [],
    asset_assignments: [],
} as unknown as DispatchJobViewModel;

describe('TodayAgenda', () => {
    afterEach(cleanup);

    it('pairs the Now label with text that flips with the theme', () => {
        render(
            <TodayAgenda
                today={{
                    jobs: [job],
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

        // bg-ink turns near-white in dark mode, so fixed white text vanishes.
        const label = screen.getByText(/^Now /);
        expect(label).toHaveClass('bg-ink', 'text-surface');
        expect(label).not.toHaveClass('text-white');
    });
});
