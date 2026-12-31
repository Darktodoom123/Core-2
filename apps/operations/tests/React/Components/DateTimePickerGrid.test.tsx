import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Modal } from '@/components/ui';
import { DateTimePicker } from '@/components/ui/date-time-picker';
import { oneHourAfter } from '@/components/ui/date-time-picker/date-time-picker-helpers';
import { placePopover } from '@/components/ui/date-time-picker/date-time-picker-placement';

const onChange = vi.fn();

function Picker({
    initial = '',
    suggestedValue,
}: {
    initial?: string;
    suggestedValue?: string;
}) {
    const [value, setValue] = useState(initial);

    return (
        <DateTimePicker
            id="window-end"
            label="Window end"
            value={value}
            suggestedValue={suggestedValue}
            onChange={(next) => {
                onChange(next);
                setValue(next);
            }}
        />
    );
}

function open() {
    fireEvent.click(screen.getByRole('button', { name: /Window end/i }));

    return screen.getByRole('dialog', { name: 'Date and time picker' });
}

const press = (key: string, options = {}) =>
    fireEvent.keyDown(document.activeElement as Element, { key, ...options });

afterEach(() => onChange.mockClear());

describe('date grid keyboard', () => {
    it('is one Tab stop that starts on the chosen day', () => {
        render(<Picker initial="2026-10-15T08:00" />);
        const dialog = open();
        const grid = within(dialog).getByRole('grid', {
            name: 'October 2026',
        });
        const days = within(grid).getAllByRole('gridcell');

        expect(days.filter((day) => day.tabIndex === 0)).toHaveLength(1);
        const chosen = within(grid).getByRole('gridcell', {
            name: 'Thursday, October 15, 2026',
        });
        expect(chosen).toHaveFocus();
        expect(chosen).toHaveAttribute('aria-selected', 'true');
    });

    it.each([
        ['ArrowRight', 'Friday, October 16, 2026'],
        ['ArrowLeft', 'Wednesday, October 14, 2026'],
        ['ArrowDown', 'Thursday, October 22, 2026'],
        ['ArrowUp', 'Thursday, October 8, 2026'],
        ['Home', 'Sunday, October 11, 2026'],
        ['End', 'Saturday, October 17, 2026'],
        ['PageDown', 'Sunday, November 15, 2026'],
        ['PageUp', 'Tuesday, September 15, 2026'],
    ])('moves with %s without picking yet', (key, name) => {
        render(<Picker initial="2026-10-15T08:00" />);
        open();

        press(key);

        expect(screen.getByRole('gridcell', { name })).toHaveFocus();
        expect(onChange).not.toHaveBeenCalled();
    });

    it('keeps to the last day of a shorter month', () => {
        render(<Picker initial="2026-10-31T08:00" />);
        open();

        press('PageDown');

        expect(
            screen.getByRole('gridcell', {
                name: 'Monday, November 30, 2026',
            }),
        ).toHaveFocus();
    });

    it('picks the day, keeps the time and stays open', () => {
        render(<Picker initial="2026-10-15T08:00" />);
        const dialog = open();

        press('ArrowRight');
        fireEvent.click(document.activeElement as Element);

        expect(onChange).toHaveBeenLastCalledWith('2026-10-16T08:00');
        expect(dialog).toHaveTextContent('Chosen: Oct 16, 2026, 08:00');
        expect(
            screen.getByRole('gridcell', {
                name: 'Friday, October 16, 2026',
            }),
        ).toHaveFocus();
    });

    it('opens over a dialog, and Escape closes only the picker', () => {
        const onClose = vi.fn();
        render(
            <Modal open onClose={onClose} title="Reschedule">
                <Picker initial="2026-10-15T08:00" />
            </Modal>,
        );
        open();
        press('Escape');

        expect(onClose).not.toHaveBeenCalled();
        const field = screen.getByRole('button', { name: /Window end/i });
        expect(field).toHaveAttribute('aria-expanded', 'false');
        expect(field).toHaveFocus();
    });
});

describe('suggested value', () => {
    it('opens an empty end one hour after the start and applies it as shown', () => {
        render(<Picker suggestedValue={oneHourAfter('2027-03-18T22:30')} />);
        const dialog = open();

        expect(
            screen.getByRole('gridcell', { name: 'Thursday, March 18, 2027' }),
        ).toHaveFocus();
        // The field is still empty, so nothing is called chosen yet.
        expect(dialog).toHaveTextContent('Apply will set Mar 18, 2027, 23:30');
        expect(dialog).not.toHaveTextContent('Chosen');
        expect(onChange).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
        expect(onChange).toHaveBeenCalledWith('2027-03-18T23:30');
    });

    it('leaves the field empty when it is cancelled', () => {
        render(<Picker suggestedValue="2027-03-18T23:30" />);
        open();
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        expect(onChange).not.toHaveBeenCalled();
    });

    it('is ignored once there is a value', () => {
        render(
            <Picker
                initial="2026-10-15T08:00"
                suggestedValue="2027-03-18T23:30"
            />,
        );
        open();
        expect(screen.getByText('October 2026')).toBeInTheDocument();
    });

    it('says when nothing is chosen yet', () => {
        render(<Picker />);
        expect(open()).toHaveTextContent('Nothing chosen yet');
        expect(oneHourAfter('')).toBeUndefined();
    });
});

describe('popup layout', () => {
    it('keeps the footer outside the part that scrolls', () => {
        render(<Picker initial="2026-10-15T08:00" />);
        const dialog = open();
        const body = within(dialog).getByTestId('date-time-picker-body');

        expect(body).toHaveClass('overflow-y-auto');
        expect(body).toContainElement(within(dialog).getByRole('grid'));

        for (const name of ['Apply', 'Clear', 'Cancel']) {
            expect(body).not.toContainElement(
                within(dialog).getByRole('button', { name }),
            );
        }

        expect(body).not.toHaveTextContent('Chosen:');
    });

    const place = (
        top: number,
        viewport: { width: number; height: number },
        extra: { left?: number; width?: number; sosOffset?: number } = {},
    ) => {
        const left = extra.left ?? 300;
        const width = extra.width ?? 290;
        const trigger = {
            top,
            bottom: top + 44,
            left,
            right: left + width,
        };
        const box = placePopover({
            trigger,
            viewport,
            naturalHeight: 520,
            sosOffset: extra.sosOffset ?? 0,
        });
        const coversField =
            box.top < trigger.bottom &&
            box.top + box.maxHeight > trigger.top &&
            box.left < trigger.right &&
            box.left + box.width > trigger.left;

        return { ...box, coversField };
    };

    it.each([
        ['desktop, high', 120, { width: 1440, height: 900 }, {}],
        ['desktop, middle', 430, { width: 1440, height: 900 }, {}],
        ['desktop, low', 800, { width: 1440, height: 900 }, {}],
        [
            'phone, middle',
            430,
            { width: 390, height: 844 },
            { left: 40, width: 310, sosOffset: 44 },
        ],
        [
            'phone, low',
            640,
            { width: 390, height: 844 },
            { left: 40, width: 310, sosOffset: 44 },
        ],
    ])(
        'never covers the field, the SOS strip or the edge: %s',
        (_, top, viewport, extra) => {
            const box = place(top, viewport, extra);

            expect(box.coversField).toBe(false);
            expect(box.top).toBeGreaterThanOrEqual(
                ('sosOffset' in extra ? extra.sosOffset : 0) + 12,
            );
            expect(box.top + box.maxHeight).toBeLessThanOrEqual(
                viewport.height - 12,
            );
            expect(box.left).toBeGreaterThanOrEqual(12);
            expect(box.left + box.width).toBeLessThanOrEqual(
                viewport.width - 12,
            );
            expect(box.maxHeight).toBeGreaterThanOrEqual(320);
        },
    );
});
