import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ScheduleBoardMonthView } from '@/components/workspace/schedule-board-month-view';
import type { DispatchJobViewModel } from '@/types/workspace';

function makeMonthJob(id: number): DispatchJobViewModel {
    return {
        id,
        reference: `DSP-M-${String(id).padStart(2, '0')}`,
        title: `Lift job ${id}`,
        client: 'Harbor Logistics',
        site: 'Berth 3',
        status: { value: 'scheduled', label: 'Scheduled' },
        priority: { value: 'routine', label: 'Routine' },
        scheduled_start: '2026-11-18T08:00:00',
        scheduled_end: '2026-11-18T12:00:00',
        site_notes: null,
        source: null,
        personnel_assignments: [],
        asset_assignments: [],
        requirements: [],
        version: 1,
        updated_at: '2026-11-18T08:00:00',
    };
}

describe('ScheduleBoardMonthView 3-chip cap and popover', () => {
    it('caps day cell chips at 3, opens a non-modal +N more popover with all jobs, and restores focus on Escape', async () => {
        const onSelectJob = vi.fn();
        const jobs = [1, 2, 3, 4, 5].map(makeMonthJob);

        render(
            <ScheduleBoardMonthView
                jobs={jobs}
                selectedDate="2026-11-18"
                onSelectDate={vi.fn()}
                onSelectJob={onSelectJob}
                category="all"
                conflictsOnly={false}
                derivedConflicts={[]}
            />,
        );

        expect(
            screen.getByRole('button', {
                name: 'Open dispatch DSP-M-01: Lift job 1',
            }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', {
                name: 'Open dispatch DSP-M-03: Lift job 3',
            }),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole('button', {
                name: 'Open dispatch DSP-M-04: Lift job 4',
            }),
        ).not.toBeInTheDocument();

        const trigger = screen.getByRole('button', { name: '+2 more' });
        expect(trigger).toHaveAttribute('aria-expanded', 'false');
        expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');

        fireEvent.click(trigger);

        const dialog = screen.getByRole('dialog');
        expect(dialog).toHaveAttribute('aria-modal', 'false');
        expect(trigger).toHaveAttribute('aria-expanded', 'true');
        expect(
            screen.getAllByRole('button', {
                name: 'Open dispatch DSP-M-05: Lift job 5',
            }),
        ).toHaveLength(1);

        fireEvent.keyDown(document, { key: 'Escape' });

        await waitFor(() => {
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });
        expect(trigger).toHaveAttribute('aria-expanded', 'false');
        await waitFor(() => {
            expect(document.activeElement).toBe(trigger);
        });

        fireEvent.click(trigger);
        fireEvent.click(
            screen.getByRole('button', {
                name: 'Open dispatch DSP-M-05: Lift job 5',
            }),
        );
        expect(onSelectJob).toHaveBeenCalledWith(5);
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
});
