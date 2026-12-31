import { router } from '@inertiajs/react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DateTimePicker } from '@/components/ui/date-time-picker';
import { DirectDispatchView } from '@/components/workspace/direct-dispatch/direct-dispatch-view';
import { discardDrafts } from '@/hooks/use-kept-draft';

describe('DateTimePicker inside DirectDispatchView', () => {
    beforeEach(() => {
        discardDrafts('');
        (router as unknown as { on?: unknown }).on = vi.fn(() => vi.fn());
    });

    it('closes only the DateTimePicker popover on Escape and restores focus without closing DirectDispatchView', async () => {
        const onClose = vi.fn();

        render(<DirectDispatchView clients={[]} onClose={onClose} />);

        const trigger = screen.getByRole('button', {
            name: /Window start/i,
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
                onBack={onBack}
                onClose={vi.fn()}
            />,
        );

        fireEvent.change(screen.getByLabelText(/Job title/i), {
            target: { value: 'Pier 4 Crane Lift' },
        });

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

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

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        fireEvent.click(screen.getByRole('button', { name: 'Discard draft' }));
        expect(onBack).toHaveBeenCalledTimes(1);
    });

    it('keeps Escape-triggered Discard draft dialog open without self-closing on window propagation', async () => {
        const onClose = vi.fn();

        render(<DirectDispatchView clients={[]} onClose={onClose} />);

        const scopeInput = screen.getByLabelText(/Job title/i);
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

describe('DirectDispatchView layout', () => {
    beforeEach(() => {
        discardDrafts('');
        (router as unknown as { on?: unknown }).on = vi.fn(() => vi.fn());
    });

    it('shows availability where the workflow guide was', () => {
        render(<DirectDispatchView clients={[]} onClose={vi.fn()} />);

        expect(
            screen.queryByText('How dispatches progress'),
        ).not.toBeInTheDocument();
        expect(
            screen.getAllByRole('region', { name: 'Availability' })[0],
        ).toHaveTextContent('Choose a start and end time to see what is free.');
        expect(screen.getAllByRole('status')).toHaveLength(1);
    });
});

describe('DateTimePicker SOS strip clearance', () => {
    afterEach(() => {
        delete document.documentElement.dataset.hasSos;
        document.documentElement.style.removeProperty('--sos-strip-h');
        document.documentElement.style.removeProperty('--sos-strip-offset');
        vi.restoreAllMocks();
    });

    function openNearTopTrigger() {
        render(
            <DateTimePicker
                id="sos-test-picker"
                label="Scheduled start"
                value=""
                onChange={vi.fn()}
            />,
        );
        const trigger = screen.getByRole('button', {
            name: /Scheduled start/i,
        });
        vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
            top: 4,
            bottom: 44,
            left: 16,
            right: 260,
            width: 244,
            height: 40,
            x: 16,
            y: 4,
            toJSON: () => ({}),
        } as DOMRect);
        fireEvent.click(trigger);

        return screen.getByRole('dialog', { name: 'Date and time picker' });
    }

    it('clears desktop --sos-strip-h when data-has-sos="true" is set on documentElement', () => {
        document.documentElement.dataset.hasSos = 'true';
        document.documentElement.style.setProperty('--sos-strip-h', '40px');
        Object.defineProperty(window, 'innerHeight', {
            configurable: true,
            value: 400,
        });

        const dialog = openNearTopTrigger();
        expect(Number.parseFloat(dialog.style.top)).toBeGreaterThanOrEqual(52);
    });

    it('prefers mobile --sos-strip-offset (44px) over --sos-strip-h (24px) when active', () => {
        document.documentElement.dataset.hasSos = 'true';
        document.documentElement.style.setProperty('--sos-strip-h', '24px');
        document.documentElement.style.setProperty(
            '--sos-strip-offset',
            '44px',
        );
        Object.defineProperty(window, 'innerHeight', {
            configurable: true,
            value: 400,
        });

        const dialog = openNearTopTrigger();
        expect(Number.parseFloat(dialog.style.top)).toBeGreaterThanOrEqual(56);
    });

    it('clears the measured #sos-alert-strip height even without CSS custom properties', () => {
        const strip = document.createElement('div');
        strip.id = 'sos-alert-strip';
        strip.dataset.sosPhase = 'escalating';
        vi.spyOn(strip, 'getBoundingClientRect').mockReturnValue({
            top: 0,
            bottom: 44,
            left: 0,
            right: 390,
            width: 390,
            height: 44,
            x: 0,
            y: 0,
            toJSON: () => ({}),
        } as DOMRect);
        document.body.appendChild(strip);
        Object.defineProperty(window, 'innerHeight', {
            configurable: true,
            value: 400,
        });

        try {
            const dialog = openNearTopTrigger();
            expect(Number.parseFloat(dialog.style.top)).toBeGreaterThanOrEqual(
                56,
            );
        } finally {
            strip.remove();
        }
    });
});
