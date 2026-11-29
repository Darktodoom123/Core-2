import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
    BreakGlassDialog,
    DestructiveDialog,
    StandardDialog,
    TempPasswordDialog,
} from '@/components/ui/dialog-classes';

describe('3-class Dialog system & TempPasswordDialog', () => {
    it('renders StandardDialog with gold primary CTA and optional locked reason', () => {
        const onConfirm = vi.fn();

        render(
            <StandardDialog
                open
                onClose={vi.fn()}
                title="Activate dispatch"
                consequence="Dispatch enters scheduled queue."
                confirmLabel="Activate"
                confirmLocked
                confirmLockedReason="Workshop inspection required first."
                onConfirm={onConfirm}
            >
                <p>Ready check content</p>
            </StandardDialog>,
        );

        const activateBtn = screen.getByRole('button', { name: 'Activate' });
        expect(activateBtn).toHaveAttribute('aria-disabled', 'true');
        expect(activateBtn.className).toContain('bg-brand');
        expect(
            screen.getByText('Workshop inspection required first.'),
        ).toBeInTheDocument();

        fireEvent.click(activateBtn);
        expect(onConfirm).not.toHaveBeenCalled();
    });

    it('places DestructiveDialog safe button before Danger button and autofocuses safe action', () => {
        render(
            <DestructiveDialog
                open
                onClose={vi.fn()}
                title="Cancel job"
                consequence="Assigned crew will be released."
                confirmLabel="Cancel job"
                safeLabel="Keep job"
                onConfirm={vi.fn()}
            />,
        );

        const dialog = screen.getByRole('dialog', { name: 'Cancel job' });
        const keepButton = within(dialog).getByRole('button', {
            name: 'Keep job',
        });
        const dangerButton = within(dialog).getByRole('button', {
            name: 'Cancel job',
        });

        expect(keepButton).toHaveFocus();
        expect(dangerButton.className).toContain('bg-danger');
        expect(
            Boolean(
                keepButton.compareDocumentPosition(dangerButton) &
                Node.DOCUMENT_POSITION_FOLLOWING,
            ),
        ).toBe(true);
    });

    it('enforces BreakGlassDialog red top edge, locked confirm until the ID matches, trimmed case-insensitive ID match, and audit note', () => {
        const onConfirm = vi.fn();

        render(
            <BreakGlassDialog
                open
                onClose={vi.fn()}
                title="Safety lockdown"
                consequence="Locks this crane immediately."
                impactItems={[
                    'Stops new dispatch assignments',
                    'Flags active job supervisors',
                ]}
                confirmIdentifier="DEF-CRN-2501"
                confirmLabel="Lock down unit"
                safeLabel="Keep unit active"
                onConfirm={onConfirm}
            />,
        );

        const dialog = screen.getByRole('dialog', { name: 'Safety lockdown' });
        const card = dialog.firstElementChild
            ?.nextElementSibling as HTMLElement;
        expect(card.className).toContain('border-t-danger-solid');
        expect(screen.getByText('This is audited.')).toBeInTheDocument();
        expect(
            screen.getByText('Stops new dispatch assignments'),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Keep unit active' }),
        ).toHaveFocus();

        const submitBtn = screen.getByRole('button', {
            name: 'Lock down unit',
        });

        // v3 FA: the confirm stays locked until the identifier is typed
        expect(submitBtn).toHaveAttribute('aria-disabled', 'true');
        expect(
            screen.getByText(/Lock down unit unlocks once DEF-CRN-2501/),
        ).toBeInTheDocument();
        fireEvent.click(submitBtn);
        expect(onConfirm).not.toHaveBeenCalled();

        const idInput = screen.getByLabelText(/Type identifier to confirm/);
        expect(idInput).toHaveAttribute('autocorrect', 'off');
        expect(idInput).toHaveAttribute('spellcheck', 'false');

        // Trimmed case-insensitive identifier match unlocks it
        fireEvent.change(idInput, {
            target: { value: '  def-crn-2501  ' },
        });
        expect(submitBtn).not.toHaveAttribute('aria-disabled');

        // Reason still required: a single error focuses its field
        fireEvent.click(submitBtn);
        expect(screen.getByLabelText(/Reason/)).toHaveFocus();
        expect(onConfirm).not.toHaveBeenCalled();

        fireEvent.change(screen.getByLabelText(/Reason/), {
            target: { value: 'Hydraulic hose leak observed' },
        });
        fireEvent.click(submitBtn);

        expect(onConfirm).toHaveBeenCalledWith({
            reason: 'Hydraulic hose leak observed',
            typedIdentifier: 'def-crn-2501',
        });
    });

    it('blocks closing TempPasswordDialog until Copy or confirmation checkbox is ticked', async () => {
        const onDone = vi.fn();
        const writeText = vi.fn(async () => undefined);
        Object.defineProperty(navigator, 'clipboard', {
            value: { writeText },
            configurable: true,
        });

        const { rerender } = render(
            <TempPasswordDialog
                open
                accountLabel="elena.morales"
                password="Temp!9876"
                onDone={onDone}
            />,
        );

        expect(
            screen.queryByRole('button', { name: 'Close dialog' }),
        ).toBeNull();
        fireEvent.keyDown(window, { key: 'Escape' });

        const doneButton = screen.getByRole('button', { name: 'Done' });
        expect(doneButton).toHaveAttribute('aria-disabled', 'true');
        fireEvent.click(doneButton);
        expect(onDone).not.toHaveBeenCalled();

        // Copy unlocks Done and announces Copied
        fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
        expect(writeText).toHaveBeenCalledWith('Temp!9876');
        await waitFor(() => {
            expect(screen.getByRole('status')).toHaveTextContent('Copied');
        });
        expect(
            screen.getByRole('button', { name: 'Done' }),
        ).not.toHaveAttribute('aria-disabled', 'true');

        fireEvent.click(screen.getByRole('button', { name: 'Done' }));
        expect(onDone).toHaveBeenCalledTimes(1);

        // Fresh password resets and unlocks via checkbox
        onDone.mockClear();
        rerender(
            <TempPasswordDialog
                open
                accountLabel="rodel.santos"
                password="Temp!1122"
                onDone={onDone}
            />,
        );

        expect(screen.getByRole('button', { name: 'Done' })).toHaveAttribute(
            'aria-disabled',
            'true',
        );
        fireEvent.click(screen.getByLabelText(/I've saved it/));
        fireEvent.click(screen.getByRole('button', { name: 'Done' }));
        expect(onDone).toHaveBeenCalledTimes(1);
    });
});
