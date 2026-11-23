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

    it('opens Class B DestructiveDialog without window.confirm when leaving a dirty direct dispatch draft', async () => {
        const confirmSpy = vi.spyOn(window, 'confirm');
        const onBack = vi.fn();

        render(
            <DirectDispatchView
                clients={[]}
                capabilities={{ create_client: false }}
                onBack={onBack}
                onClose={vi.fn()}
            />,
        );

        fireEvent.change(screen.getByLabelText(/Dispatch title \/ scope/i), {
            target: { value: 'Pier 4 Crane Lift' },
        });

        fireEvent.click(screen.getByRole('button', { name: 'Back to intake' }));

        expect(confirmSpy).not.toHaveBeenCalled();

        const dialog = screen.getByRole('dialog', {
            name: 'Discard direct dispatch draft?',
        });
        expect(dialog).toBeInTheDocument();

        const safeButton = screen.getByRole('button', { name: 'Keep editing' });
        expect(safeButton).toHaveFocus();
        fireEvent.click(safeButton);

        await waitFor(() => {
            expect(
                screen.queryByRole('dialog', {
                    name: 'Discard direct dispatch draft?',
                }),
            ).not.toBeInTheDocument();
        });
        expect(onBack).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Back to intake' }));
        fireEvent.click(screen.getByRole('button', { name: 'Discard draft' }));
        expect(onBack).toHaveBeenCalledTimes(1);
    });

    it('keeps Escape-triggered Discard draft dialog open without self-closing on window propagation', async () => {
        const onClose = vi.fn();

        render(
            <DirectDispatchView
                clients={[]}
                capabilities={{ create_client: false }}
                onClose={onClose}
            />,
        );

        const scopeInput = screen.getByLabelText(/Dispatch title \/ scope/i);
        fireEvent.change(scopeInput, {
            target: { value: 'Dirty Escape Guard' },
        });
        scopeInput.focus();

        fireEvent.keyDown(scopeInput, {
            key: 'Escape',
            bubbles: true,
            cancelable: true,
        });

        await waitFor(() => {
            expect(
                screen.getByRole('dialog', {
                    name: 'Discard direct dispatch draft?',
                }),
            ).toBeInTheDocument();
        });
        expect(onClose).not.toHaveBeenCalled();

        // A second Escape closes only the confirmation dialog via Modal.
        fireEvent.keyDown(window, {
            key: 'Escape',
            bubbles: true,
            cancelable: true,
        });

        await waitFor(() => {
            expect(
                screen.queryByRole('dialog', {
                    name: 'Discard direct dispatch draft?',
                }),
            ).not.toBeInTheDocument();
        });
        expect(onClose).not.toHaveBeenCalled();
    });
});
