import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DispatchAlertBanners } from '@/components/dispatch-detail/dispatch-alert-banners';

describe('DispatchAlertBanners', () => {
    it('shows an error as an alert without a success check', () => {
        const { container } = render(
            <DispatchAlertBanners
                flash={{ tone: 'error', message: 'Crew could not be saved.' }}
                conflictMessage={null}
            />,
        );

        expect(screen.getByRole('alert')).toHaveTextContent(
            'Crew could not be saved.',
        );
        expect(
            container.querySelector('[class*="lucide"][class*="check"]'),
        ).toBe(null);
    });

    it('brings a success message into view, as the page keeps its scroll', async () => {
        const scrollIntoView = vi.fn();
        HTMLElement.prototype.scrollIntoView = scrollIntoView;

        render(
            <DispatchAlertBanners
                flash={{ tone: 'success', message: 'DSP-1 was activated.' }}
                conflictMessage={null}
            />,
        );

        await vi.waitFor(() =>
            expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' }),
        );
        expect(scrollIntoView.mock.instances[0]).toBe(
            screen.getByRole('status'),
        );
    });

    it.each([
        ['warning', 'lucide-triangle-alert'],
        ['info', 'lucide-info'],
        ['success', 'lucide-circle-check'],
    ] as const)('uses the %s icon', (tone, icon) => {
        const { container } = render(
            <DispatchAlertBanners
                flash={{ tone, message: 'Note' }}
                conflictMessage={null}
            />,
        );

        expect(screen.getByRole('status')).toHaveTextContent('Note');
        expect(container.querySelector(`.${icon}`)).not.toBe(null);
    });
});
