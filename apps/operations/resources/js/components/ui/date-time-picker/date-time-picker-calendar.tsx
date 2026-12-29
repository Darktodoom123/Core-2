import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';
import { dayForKey, dayKey, isSameDay, monthWeeks } from './date-time-picker-grid';
import { DAYS_OF_WEEK, MONTH_NAMES } from './date-time-picker-helpers';
import type { DateTimePickerState } from './use-date-time-picker';

const DAY_NAME = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
});
const NAV_BUTTON =
    'flex h-7 w-7 items-center justify-center rounded-lg border border-line text-ink-soft transition-colors hover:bg-surface-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-focus-ring [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11';

export function DateTimePickerCalendar({
    picker,
}: {
    picker: DateTimePickerState;
}) {
    const {
        activeDate,
        selectedDate,
        handlePrevMonth,
        handleNextMonth,
        moveToDay,
        handleSelectDay,
        calendarRef,
        monthLabelId,
        isNarrow,
    } = picker;
    const today = new Date();

    const handleGridKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        const next = dayForKey(activeDate, event.key);

        if (!next || event.altKey || event.ctrlKey || event.metaKey) {
            return;
        }

        event.preventDefault();
        moveToDay(next);
    };

    return (
        <div ref={calendarRef}>
            <div className="mb-2 flex items-center justify-between">
                <span
                    id={monthLabelId}
                    aria-live="polite"
                    className="text-sm font-semibold text-ink"
                >
                    {MONTH_NAMES[activeDate.getMonth()]}{' '}
                    {activeDate.getFullYear()}
                </span>
                <div className="flex items-center gap-1">
                    <button
                        type="button"
                        onClick={handlePrevMonth}
                        className={NAV_BUTTON}
                        aria-label="Previous month"
                    >
                        <ChevronLeft
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                        />
                    </button>
                    <button
                        type="button"
                        onClick={handleNextMonth}
                        className={NAV_BUTTON}
                        aria-label="Next month"
                    >
                        <ChevronRight
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                        />
                    </button>
                </div>
            </div>
            <div
                role="grid"
                aria-labelledby={monthLabelId}
                onKeyDown={handleGridKeyDown}
                className="space-y-0.5 text-center text-xs"
            >
                <div
                    role="row"
                    className="grid grid-cols-7 font-semibold text-ink-soft"
                >
                    {DAYS_OF_WEEK.map(({ short, name }) => (
                        <span
                            key={name}
                            role="columnheader"
                            aria-label={name}
                            className="py-0.5"
                        >
                            {short}
                        </span>
                    ))}
                </div>
                {monthWeeks(activeDate).map((week) => (
                    <div
                        key={dayKey(week[0])}
                        role="row"
                        className="grid grid-cols-7 gap-0.5"
                    >
                        {week.map((date) => (
                            <DayButton
                                key={dayKey(date)}
                                date={date}
                                isActive={isSameDay(date, activeDate)}
                                isInMonth={
                                    date.getMonth() === activeDate.getMonth()
                                }
                                isSelected={
                                    selectedDate !== null &&
                                    isSameDay(date, selectedDate)
                                }
                                isToday={isSameDay(date, today)}
                                isNarrow={isNarrow}
                                onSelect={() => handleSelectDay(date)}
                            />
                        ))}
                    </div>
                ))}
            </div>
        </div>
    );
}

function DayButton({
    date,
    isActive,
    isInMonth,
    isSelected,
    isToday,
    isNarrow,
    onSelect,
}: {
    date: Date;
    isActive: boolean;
    isInMonth: boolean;
    isSelected: boolean;
    isToday: boolean;
    isNarrow: boolean;
    onSelect: () => void;
}) {
    return (
        <button
            type="button"
            role="gridcell"
            data-day={dayKey(date)}
            aria-label={DAY_NAME.format(date)}
            aria-selected={isSelected}
            aria-current={isToday ? 'date' : undefined}
            tabIndex={isActive ? 0 : -1}
            onClick={onSelect}
            className={cn(
                'flex h-7 w-full items-center justify-center rounded-md text-xs font-medium transition-colors focus:outline-2 focus:outline-offset-1 focus:outline-focus-ring',
                // Shorter rows on a phone, so the month and the time both fit.
                isNarrow
                    ? '[@media(pointer:coarse)]:h-9'
                    : '[@media(pointer:coarse)]:h-11',
                !isSelected && 'hover:bg-surface-subtle',
                !isSelected && (isInMonth ? 'text-ink' : 'text-muted'),
                isToday &&
                    !isSelected &&
                    'font-bold text-brand-strong ring-1 ring-brand-strong/40',
                isSelected &&
                    'bg-brand font-semibold text-brand-contrast shadow-sm',
            )}
        >
            {date.getDate()}
        </button>
    );
}
