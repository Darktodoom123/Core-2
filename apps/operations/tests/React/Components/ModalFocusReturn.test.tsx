import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Modal } from '@/components/ui/modal';

function Harness({ removeTriggerOnClose }: { removeTriggerOnClose: boolean }) {
    const [open, setOpen] = useState(false);
    const [triggerShown, setTriggerShown] = useState(true);

    return (
        <main tabIndex={-1} aria-label="Workspace">
            {triggerShown && (
                <button type="button" onClick={() => setOpen(true)}>
                    Cancel dispatch…
                </button>
            )}
            <Modal
                open={open}
                onClose={() => {
                    if (removeTriggerOnClose) {
                        setTriggerShown(false);
                    }

                    setOpen(false);
                }}
                title="Cancel dispatch"
            >
                <p>Body</p>
            </Modal>
        </main>
    );
}

describe('Modal focus return & v3 SOS safety', () => {
    it('returns focus to the button that opened it', () => {
        render(<Harness removeTriggerOnClose={false} />);
        const trigger = screen.getByRole('button', {
            name: 'Cancel dispatch…',
        });

        trigger.focus();
        fireEvent.click(trigger);
        fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));

        expect(trigger).toHaveFocus();
    });

    it('falls back to the main region when the opener no longer exists', () => {
        render(<Harness removeTriggerOnClose />);
        const trigger = screen.getByRole('button', {
            name: 'Cancel dispatch…',
        });

        trigger.focus();
        fireEvent.click(trigger);
        fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));

        expect(
            screen.queryByRole('button', { name: 'Cancel dispatch…' }),
        ).not.toBeInTheDocument();
        expect(screen.getByRole('main', { name: 'Workspace' })).toHaveFocus();
    });

    it('keeps dialog overlay and backdrop below the SOS strip with v3 elevation', () => {
        render(
            <Modal open onClose={vi.fn()} title="Assign crane">
                <button type="button">Assign</button>
            </Modal>,
        );

        const dialog = screen.getByRole('dialog', { name: 'Assign crane' });
        expect(dialog.className).toContain(
            'top-[var(--sos-strip-offset,var(--sos-strip-h,0px))]',
        );

        const backdrop = dialog.firstElementChild as HTMLElement;
        expect(backdrop.className).toContain(
            'top-[var(--sos-strip-offset,var(--sos-strip-h,0px))]',
        );

        const card = backdrop.nextElementSibling as HTMLElement;
        expect(card.className).toContain('shadow-(--shadow-modal)');
        expect(card.className).toContain('rounded-xl');
        // v3 dialogs: #DCE2E9 card border, #0F172A scrim at 45% with no blur.
        expect(card.className).toContain('border-line');
        expect(backdrop.className).toContain('bg-(--scrim)');
        expect(backdrop.className).not.toContain('backdrop-blur');
    });

    it('adds a Go to active SOS link first in DOM when #sos-alert-strip is active without stealing initial focus', () => {
        const onSkipToSos = vi.fn();

        render(
            <>
                <aside id="sos-alert-strip">
                    <button type="button">Acknowledge SOS</button>
                </aside>
                <Modal
                    open
                    onClose={vi.fn()}
                    title="Release asset"
                    onSkipToSos={onSkipToSos}
                >
                    <button type="button" autoFocus>
                        Confirm release
                    </button>
                </Modal>
            </>,
        );

        expect(
            screen.getByRole('button', { name: 'Confirm release' }),
        ).toHaveFocus();

        const skipLink = screen.getByRole('link', { name: 'Go to active SOS' });
        expect(skipLink).toHaveAttribute('href', '#sos-alert-strip');

        fireEvent.click(skipLink);

        expect(onSkipToSos).toHaveBeenCalledTimes(1);
        expect(
            screen.getByRole('button', { name: 'Acknowledge SOS' }),
        ).toHaveFocus();
    });

    it('hides close button and ignores Esc and backdrop when non-dismissable', () => {
        const onClose = vi.fn();

        render(
            <Modal
                open
                onClose={onClose}
                title="Temporary password"
                closeOnEscape={false}
                closeOnBackdrop={false}
            >
                <p>Secret</p>
            </Modal>,
        );

        expect(
            screen.queryByRole('button', { name: 'Close dialog' }),
        ).toBeNull();

        fireEvent.keyDown(window, { key: 'Escape' });
        const dialog = screen.getByRole('dialog');
        fireEvent.click(dialog.firstElementChild as HTMLElement);

        expect(onClose).not.toHaveBeenCalled();
    });
});
