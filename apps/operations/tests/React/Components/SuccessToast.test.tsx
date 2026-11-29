import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    SuccessToast,
    successToastDuration,
    successToastKey,
} from '@/components/workspace/success-toast';
import type { WorkspaceFlash } from '@/types/workspace';

const flash = (message: string): WorkspaceFlash => ({
    tone: 'success',
    message,
});

describe('SuccessToast', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('stays long enough to read: at least five seconds plus time per word', () => {
        expect(successToastDuration('Saved.')).toBe(5060);
        expect(
            successToastDuration('Dispatch cancelled and crew released.'),
        ).toBe(5300);
    });

    it('is still visible after the old four-second limit and then dismisses itself', () => {
        render(<SuccessToast flash={flash('Profile saved.')} />);

        act(() => {
            vi.advanceTimersByTime(4500);
        });
        expect(screen.getByRole('status')).toHaveTextContent('Profile saved.');

        act(() => {
            vi.advanceTimersByTime(1000);
        });
        expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('pauses while the pointer is over it and resumes afterwards', () => {
        render(<SuccessToast flash={flash('Profile saved.')} />);
        const toast = screen.getByRole('status');

        act(() => {
            vi.advanceTimersByTime(3000);
        });
        fireEvent.mouseEnter(toast);
        act(() => {
            vi.advanceTimersByTime(20000);
        });
        expect(screen.getByRole('status')).toBeInTheDocument();

        fireEvent.mouseLeave(toast);
        act(() => {
            vi.advanceTimersByTime(2250);
        });
        expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('pauses while keyboard focus is inside it', () => {
        render(<SuccessToast flash={flash('Profile saved.')} />);

        fireEvent.focus(
            screen.getByRole('button', { name: 'Dismiss success message' }),
        );
        act(() => {
            vi.advanceTimersByTime(20000);
        });
        expect(screen.getByRole('status')).toBeInTheDocument();
    });

    it('gives each flash its own key, even when the message repeats', () => {
        const first = flash('Status saved.');
        const second = flash('Status saved.');

        expect(successToastKey(first)).toBe(successToastKey(first));
        expect(successToastKey(second)).not.toBe(successToastKey(first));
    });

    it('extends duration to at least 10 seconds when an Undo action is present and hides while a modal dialog is open', async () => {
        const onUndo = vi.fn();
        expect(successToastDuration('Archived.', true)).toBeGreaterThanOrEqual(
            10_000,
        );

        render(
            <div>
                <SuccessToast
                    flash={flash('Dispatch archived.')}
                    action={{ label: 'Undo', onClick: onUndo }}
                />
            </div>,
        );

        expect(
            screen.getByRole('region', { name: 'Notifications' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Undo' }),
        ).toBeInTheDocument();

        const modalMarker = document.createElement('div');
        modalMarker.setAttribute('data-modal-dialog', 'true');
        await act(async () => {
            document.body.appendChild(modalMarker);
            vi.advanceTimersByTime(300);
        });
        expect(screen.queryByRole('status')).not.toBeInTheDocument();

        await act(async () => {
            modalMarker.remove();
            vi.advanceTimersByTime(300);
        });
        expect(screen.getByRole('status')).toHaveTextContent(
            'Dispatch archived.',
        );

        fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
        expect(onUndo).toHaveBeenCalledTimes(1);
    });
});
