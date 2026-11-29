import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useRef, useState } from 'react';
import { describe, expect, it } from 'vitest';
import { useFocusTrap } from '@/hooks/use-focus-trap';

function Trap({ active }: { active: boolean }) {
    const ref = useRef<HTMLDivElement>(null);
    useFocusTrap(ref, active);

    if (!active) {
        return null;
    }

    return (
        <div ref={ref} tabIndex={-1}>
            {/* autoFocus runs while mounting, before the trap's effect. */}
            <button type="button" autoFocus>
                Cancel
            </button>
            <button type="button">Confirm</button>
        </div>
    );
}

function Harness({ removeTrigger = false }: { removeTrigger?: boolean }) {
    const [open, setOpen] = useState(false);

    return (
        <div>
            <main tabIndex={-1} aria-label="Page">
                {!(removeTrigger && open) && (
                    <button type="button" onClick={() => setOpen(true)}>
                        Delete credential
                    </button>
                )}
            </main>
            <button type="button" onClick={() => setOpen(false)}>
                Outside close
            </button>
            <Trap active={open} />
        </div>
    );
}

describe('useFocusTrap', () => {
    it('returns focus to the opener even when the dialog autofocuses its own button', async () => {
        render(<Harness />);

        const opener = screen.getByRole('button', {
            name: 'Delete credential',
        });
        opener.focus();
        fireEvent.click(opener);
        expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();

        fireEvent.click(screen.getByRole('button', { name: 'Outside close' }));

        await waitFor(() => expect(opener).toHaveFocus());
        expect(document.activeElement).not.toBe(document.body);
    });

    it('wraps Tab and Shift+Tab inside the container', () => {
        render(<Harness />);

        const opener = screen.getByRole('button', {
            name: 'Delete credential',
        });
        opener.focus();
        fireEvent.click(opener);

        const cancel = screen.getByRole('button', { name: 'Cancel' });
        const confirm = screen.getByRole('button', { name: 'Confirm' });

        confirm.focus();
        fireEvent.keyDown(window, { key: 'Tab' });
        expect(cancel).toHaveFocus();

        fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
        expect(confirm).toHaveFocus();
    });

    it('falls back to main, not body, when the opener is gone', async () => {
        render(<Harness removeTrigger />);

        const opener = screen.getByRole('button', {
            name: 'Delete credential',
        });
        opener.focus();
        fireEvent.click(opener);

        fireEvent.click(screen.getByRole('button', { name: 'Outside close' }));

        await waitFor(() =>
            expect(screen.getByRole('main', { name: 'Page' })).toHaveFocus(),
        );
    });
});
