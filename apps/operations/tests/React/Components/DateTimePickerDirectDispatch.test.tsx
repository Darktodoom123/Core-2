import { router } from '@inertiajs/react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DirectDispatchView } from '@/components/workspace/direct-dispatch/direct-dispatch-view';

describe('DateTimePicker inside DirectDispatchView', () => {
    beforeEach(() => {
        (router as unknown as { on?: unknown }).on = vi.fn(() => vi.fn());
    });

    it('closes only the DateTimePicker popover on Escape and restores focus without closing DirectDispatchView', async () => {
        const onClose = vi.fn();

        render(
            <DirectDispatchView
                clients={[]}
                capabilities={{ create_client: false }}
                onClose={onClose}
            />,
        );

        const trigger = screen.getByRole('button', {
            name: /Scheduled start/i,
        });

        fireEvent.click(trigger);

        const pickerDialog = screen.getByRole('dialog', {
            name: 'Date and time picker',
        });
        expect(pickerDialog).toBeInTheDocument();
        expect(trigger).toHaveAttribute('aria-expanded', 'true');

        fireEvent.keyDown(document, {
            key: 'Escape',
            bubbles: true,
            cancelable: true,
        });

        expect(trigger).toHaveAttribute('aria-expanded', 'false');
        expect(trigger).toHaveFocus();
        expect(onClose).not.toHaveBeenCalled();

        await waitFor(() => {
            expect(
                screen.queryByRole('dialog', { name: 'Date and time picker' }),
            ).not.toBeInTheDocument();
        });

        fireEvent.keyDown(document, {
            key: 'Escape',
            bubbles: true,
            cancelable: true,
        });

        expect(onClose).toHaveBeenCalledTimes(1);
    });
});
