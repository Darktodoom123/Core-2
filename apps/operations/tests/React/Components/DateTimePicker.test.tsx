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

    it('puts the old time back when the typed text is not a time', () => {
        onChange.mockClear();
        render(<Picker initial="2026-10-01T08:00" />);
        openPicker();

        const time = screen.getByRole('textbox', { name: 'Time' });
        fireEvent.change(time, { target: { value: 'soon' } });
        fireEvent.blur(time);

        expect(time).toHaveValue('08:00 AM');
        expect(onChange).not.toHaveBeenCalled();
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
