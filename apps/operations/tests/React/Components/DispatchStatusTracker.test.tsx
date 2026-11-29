import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { displayChoice } from '@/components/workspace/dispatch-desk/desk-toolbar';
import {
    DispatchStatusTracker,
    trackerIndex,
} from '@/components/workspace/dispatch-status-tracker';

describe('dispatch status tracker', () => {
    it('places every lifecycle status on the seven steps', () => {
        expect(
            [
                'draft',
                'pending_approval',
                'scheduled',
                'dispatched',
                'accepted',
                'en_route',
                'arrived',
                'working',
                'completed',
                'cancelled',
            ].map(trackerIndex),
        ).toEqual([0, 0, 1, 2, 2, 3, 4, 5, 6, null]);
    });

    it('marks done steps and the current step for screen readers', () => {
        render(
            <DispatchStatusTracker status="en_route" statusLabel="En route" />,
        );
        const list = screen.getByRole('list', {
            name: 'Dispatch progress: step 4 of 7, En route',
        });
        const steps = within(list).getAllByRole('listitem');

        expect(steps).toHaveLength(7);
        expect(steps[3]).toHaveAttribute('aria-current', 'step');
        expect(steps[2]).toHaveTextContent('Dispatched, done');
        expect(steps[4]).not.toHaveTextContent('done');
    });

    it('shows a completed dispatch with every step done', () => {
        render(
            <DispatchStatusTracker
                status="completed"
                statusLabel="Completed"
            />,
        );

        const steps = screen.getAllByRole('listitem');

        expect(steps.every((step) => step.textContent?.includes('done'))).toBe(
            true,
        );
        expect(
            steps.some((step) => step.getAttribute('aria-current') === 'step'),
        ).toBe(false);
    });

    it('gives a cancelled dispatch no position and names its status', () => {
        render(
            <DispatchStatusTracker
                status="cancelled"
                statusLabel="Cancelled"
            />,
        );

        expect(
            screen.getByRole('list', { name: 'Dispatch progress: Cancelled' }),
        ).toBeInTheDocument();
        expect(screen.getByText('Cancelled')).toBeInTheDocument();
    });
});

describe('schedule display choice', () => {
    it('reads List, Day, Week and Month from the desk mode and period', () => {
        expect(displayChoice('list', 'week')).toBe('list');
        expect(displayChoice('calendar', 'day')).toBe('day');
        expect(displayChoice('calendar', 'month')).toBe('month');
        expect(displayChoice('resources', 'week')).toBeNull();
    });
});
