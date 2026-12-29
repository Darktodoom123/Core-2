import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DateTimePicker } from '@/components/ui/date-time-picker';

const onChange = vi.fn();
const desktopWidth = window.innerWidth;

function Picker({ initial = '' }: { initial?: string }) {
    const [value, setValue] = useState(initial);

    return (
        <DateTimePicker
            id="window-end"
            label="Window end"
            value={value}
            onChange={(next) => {
                onChange(next);
                setValue(next);
            }}
        />
    );
}

function open(width: number) {
    window.innerWidth = width;
    fireEvent.click(screen.getByRole('button', { name: /Window end/i }));

    return screen.getByRole('dialog', { name: 'Date and time picker' });
}

const follows = (first: Element, second: Element) =>
    Boolean(
        first.compareDocumentPosition(second) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    );

describe('date and time picker on a phone', () => {
    afterEach(() => {
        window.innerWidth = desktopWidth;
        onChange.mockClear();
    });

    it('puts the time box above the calendar, so it shows without scrolling', () => {
        render(<Picker initial="2026-10-15T08:00" />);
        const dialog = open(390);
        const time = within(dialog).getByRole('textbox', { name: 'Time' });
        const grid = within(dialog).getByRole('grid');

        expect(follows(time, grid)).toBe(true);
        expect(
            follows(grid, within(dialog).getByRole('button', { name: 'Now' })),
        ).toBe(true);
        expect(
            within(dialog).getByTestId('date-time-picker-body').scrollTop,
        ).toBe(0);
    });

    it('keeps day targets 36px high and brings the field up to make room', () => {
        const scrolled = vi.fn();
        Element.prototype.scrollIntoView = scrolled;
        render(<Picker initial="2026-10-15T08:00" />);
        const dialog = open(390);

        expect(
            within(dialog).getByRole('gridcell', { name: /October 15, 2026/ }),
        ).toHaveClass('[@media(pointer:coarse)]:h-9');
        expect(scrolled.mock.contexts).toContain(
            screen.getByRole('button', { name: /Window end/i }),
        );
    });

    it('keeps the time below the calendar on a wide screen', () => {
        render(<Picker initial="2026-10-15T08:00" />);
        const dialog = open(1440);

        expect(
            follows(
                within(dialog).getByRole('grid'),
                within(dialog).getByRole('textbox', { name: 'Time' }),
            ),
        ).toBe(true);
    });

    it('says what Apply will set while the time is being typed', () => {
        render(<Picker initial="2026-10-15T08:00" />);
        const dialog = open(390);
        const time = within(dialog).getByRole('textbox', { name: 'Time' });

        fireEvent.change(time, { target: { value: '2:30 PM' } });
        expect(dialog).toHaveTextContent('Apply will set Oct 15, 2026, 14:30');
        expect(onChange).not.toHaveBeenCalled();

        // Half typed: the footer keeps the last time it could read.
        fireEvent.change(time, { target: { value: 'soon' } });
        expect(dialog).toHaveTextContent('Chosen: Oct 15, 2026, 08:00');
    });

    it('follows a time typed before any day is chosen', () => {
        vi.useFakeTimers({ now: new Date(2026, 9, 15, 7, 0) });
        render(<Picker />);
        const dialog = open(390);

        fireEvent.change(
            within(dialog).getByRole('textbox', { name: 'Time' }),
            { target: { value: '17:00' } },
        );

        expect(dialog).toHaveTextContent('Apply will set Oct 15, 2026, 17:00');
        vi.useRealTimers();
    });
});
