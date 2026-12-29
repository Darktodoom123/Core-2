import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { DateTimePicker } from '@/components/ui/date-time-picker';
import {
    formatDisplayValue,
    parsePickerValue,
} from '@/components/ui/date-time-picker/date-time-picker-helpers';

const onChange = vi.fn();

function Picker({ initial = '' }: { initial?: string }) {
    const [value, setValue] = useState(initial);

    return (
        <DateTimePicker
            id="window-start"
            label="Window start"
            value={value}
            onChange={(next) => {
                onChange(next);
                setValue(next);
            }}
        />
    );
}

function openPicker() {
    fireEvent.click(screen.getByRole('button', { name: /Window start/i }));

    return screen.getByRole('dialog', { name: 'Date and time picker' });
}

describe('DateTimePicker', () => {
    it('keeps typed text until it is complete, then applies it', () => {
        onChange.mockClear();
        render(<Picker initial="2026-10-01T08:00" />);
        openPicker();

        const time = screen.getByRole('textbox', { name: 'Time' });

        // "2:30" alone is a valid 02:30, so applying each keystroke would eat the PM.
        for (const typed of ['2', '2:3', '2:30', '2:30 ', '2:30 P']) {
            fireEvent.change(time, { target: { value: typed } });
            expect(time).toHaveValue(typed);
        }

        expect(onChange).not.toHaveBeenCalled();

        fireEvent.change(time, { target: { value: '2:30 PM' } });
        fireEvent.keyDown(time, { key: 'Enter' });
        expect(onChange).toHaveBeenLastCalledWith('2026-10-01T14:30');
    });

    it('applies the typed time and closes on Enter', () => {
        onChange.mockClear();
        render(<Picker initial="2026-10-01T08:00" />);
        openPicker();

        const time = screen.getByRole('textbox', { name: 'Time' });
        time.focus();
        fireEvent.change(time, { target: { value: '21:15' } });
        fireEvent.keyDown(time, { key: 'Enter' });

        const field = screen.getByRole('button', { name: /Window start/i });
        expect(onChange).toHaveBeenLastCalledWith('2026-10-01T21:15');
        expect(field).toHaveAttribute('aria-expanded', 'false');
        expect(field).toHaveTextContent('Oct 1, 2026, 21:15');
        expect(field).toHaveFocus();
    });

    it('selects the time text on focus and on tap, so typing replaces it', () => {
        render(<Picker initial="2026-10-01T09:00" />);
        openPicker();

        const time = screen.getByRole<HTMLInputElement>('textbox', {
            name: 'Time',
        });
        time.focus();
        expect([time.selectionStart, time.selectionEnd]).toEqual([0, 5]);

        time.setSelectionRange(5, 5);
        fireEvent.click(time);
        expect([time.selectionStart, time.selectionEnd]).toEqual([0, 5]);
    });

    it.each(['Hours', 'Minutes'])(
        'selects the %s box on focus, so typing replaces it',
        (name) => {
            render(<Picker initial="2026-10-01T09:00" />);
            openPicker();

            const box = screen.getByRole<HTMLInputElement>('spinbutton', {
                name,
            });
            const select = vi.spyOn(box, 'select');
            box.focus();

            expect(select).toHaveBeenCalled();
        },
    );

    it.each(['09:0017:00', '25:00', 'soon', ''])(
        'never applies the older time when the box holds "%s"',
        (typed) => {
            onChange.mockClear();
            render(<Picker initial="2026-10-01T09:00" />);
            openPicker();
            const time = screen.getByRole('textbox', { name: 'Time' });

            // A tap on Apply leaves the field first, then clicks.
            fireEvent.change(time, { target: { value: typed } });
            fireEvent.blur(time);
            fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

            expect(onChange).not.toHaveBeenCalled();
            expect(time).toHaveValue(typed);
            expect(time).toHaveFocus();
            expect(time).toHaveAttribute('aria-invalid', 'true');
            expect(time).toHaveAccessibleDescription(
                'Enter a time, like 17:00 or 5pm.',
            );
            expect(
                screen.getByRole('button', { name: /Window start/i }),
            ).toHaveAttribute('aria-expanded', 'true');
        },
    );

    it('stays open on Enter when the typed text is not a time', () => {
        onChange.mockClear();
        render(<Picker initial="2026-10-01T08:00" />);
        openPicker();

        const time = screen.getByRole('textbox', { name: 'Time' });
        fireEvent.change(time, { target: { value: '25:00' } });
        fireEvent.keyDown(time, { key: 'Enter' });

        expect(onChange).not.toHaveBeenCalled();
        expect(time).toHaveValue('25:00');
        expect(screen.getByRole('alert')).toHaveTextContent('Enter a time');
        expect(
            screen.getByRole('button', { name: /Window start/i }),
        ).toHaveAttribute('aria-expanded', 'true');
    });

    it('drops the time error as soon as the text is edited', () => {
        render(<Picker initial="2026-10-01T08:00" />);
        openPicker();

        const time = screen.getByRole('textbox', { name: 'Time' });
        fireEvent.change(time, { target: { value: 'soon' } });
        fireEvent.blur(time);
        fireEvent.change(time, { target: { value: '17' } });

        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(time).not.toHaveAttribute('aria-invalid');
    });

    it.each(['1700', '17:00', '5pm'])(
        'applies "%s" on Apply even if the box was not left first',
        (typed) => {
            onChange.mockClear();
            render(<Picker initial="2026-10-01T09:00" />);
            openPicker();

            fireEvent.change(screen.getByRole('textbox', { name: 'Time' }), {
                target: { value: typed },
            });
            fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

            expect(onChange.mock.calls).toEqual([['2026-10-01T17:00']]);
            expect(
                screen.getByRole('button', { name: /Window start/i }),
            ).toHaveTextContent('Oct 1, 2026, 17:00');
        },
    );

    it('forgets rejected text once an empty picker is cancelled', () => {
        render(<Picker />);
        openPicker();
        const time = screen.getByRole('textbox', { name: 'Time' });
        fireEvent.change(time, { target: { value: 'soon' } });
        fireEvent.blur(time);
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        openPicker();

        expect(screen.getByRole('textbox', { name: 'Time' })).toHaveValue('');
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('takes a typed time along when a day is chosen', () => {
        onChange.mockClear();
        render(<Picker initial="2026-10-01T09:00" />);
        openPicker();

        fireEvent.change(screen.getByRole('textbox', { name: 'Time' }), {
            target: { value: '17:00' },
        });
        fireEvent.click(screen.getByRole('gridcell', { name: /October 2,/ }));

        expect(onChange).toHaveBeenLastCalledWith('2026-10-02T17:00');
    });

    it('reads a date without a time as that local day', () => {
        const date = parsePickerValue('2026-10-01');

        expect(date?.getDate()).toBe(1);
        expect(date?.getHours()).toBe(0);
        expect(formatDisplayValue('2026-10-01', false)).toBe('Oct 1, 2026');
    });

    it('clears with its own button and returns focus to the field', () => {
        onChange.mockClear();
        render(<Picker initial="2026-10-01T08:00" />);

        const clear = screen.getByRole('button', { name: 'Clear date' });
        expect(clear.parentElement?.closest('button')).toBeNull();
        fireEvent.click(clear);

        expect(onChange).toHaveBeenCalledWith('');
        expect(
            screen.queryByRole('button', { name: 'Clear date' }),
        ).not.toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: /Window start/i }),
        ).toHaveFocus();
    });

    it.each([
        ['09:00', '2027-03-18T09:00'],
        ['17:00', '2027-03-18T17:00'],
    ])('keeps the chosen date when the %s shortcut is used', (name, value) => {
        render(<Picker initial="2027-03-18T08:00" />);
        const dialog = openPicker();

        fireEvent.click(screen.getByRole('button', { name }));

        expect(onChange).toHaveBeenLastCalledWith(value);
        expect(dialog).toBeInTheDocument();
        expect(screen.getByText('March 2027')).toBeInTheDocument();
    });

    it('stays open for a day, a shortcut, a click outside and the field itself', () => {
        render(<Picker initial="2026-10-01T08:00" />);
        const dialog = openPicker();
        const field = screen.getByRole('button', { name: /Window start/i });

        fireEvent.click(screen.getByRole('button', { name: 'Now' }));
        fireEvent.mouseDown(document.body);
        fireEvent.mouseDown(screen.getByTestId('date-time-picker-backdrop'));
        fireEvent.click(field);

        expect(field).toHaveAttribute('aria-expanded', 'true');
        expect(dialog).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
        expect(field).toHaveAttribute('aria-expanded', 'false');
        expect(field).toHaveFocus();
    });

    it.each(['Cancel', 'Escape'])(
        'puts the earlier value back on %s, even with a time half typed',
        (way) => {
            render(<Picker initial="2026-10-01T08:00" />);
            openPicker();
            fireEvent.click(screen.getByRole('button', { name: '17:00' }));
            expect(onChange).toHaveBeenLastCalledWith('2026-10-01T17:00');

            const time = screen.getByRole('textbox', { name: 'Time' });
            time.focus();
            fireEvent.change(time, { target: { value: '11:15 AM' } });

            if (way === 'Cancel') {
                fireEvent.click(screen.getByRole('button', { name: way }));
            } else {
                fireEvent.keyDown(document, { key: way });
            }

            expect(onChange).toHaveBeenLastCalledWith('2026-10-01T08:00');
            expect(
                screen.getByRole('button', { name: /Window start/i }),
            ).toHaveAttribute('aria-expanded', 'false');
        },
    );

    it('moves focus into the open picker and keeps Tab inside it', () => {
        render(<Picker initial="2026-10-01T08:00" />);

        const dialog = openPicker();
        expect(dialog.contains(document.activeElement)).toBe(true);

        const buttons = Array.from(
            dialog.querySelectorAll<HTMLElement>(
                'button:not([disabled]), input:not([disabled])',
            ),
        );
        const last = buttons[buttons.length - 1];
        last.focus();
        fireEvent.keyDown(last, { key: 'Tab' });
        expect(buttons[0]).toHaveFocus();

        fireEvent.keyDown(buttons[0], { key: 'Tab', shiftKey: true });
        expect(last).toHaveFocus();
    });
});
