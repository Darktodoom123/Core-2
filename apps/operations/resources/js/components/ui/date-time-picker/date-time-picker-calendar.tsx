import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { DAYS_OF_WEEK, MONTH_NAMES } from './date-time-picker-helpers';
import type { DateTimePickerState } from './use-date-time-picker';

export function DateTimePickerCalendar({
    picker,
}: {
    picker: DateTimePickerState;
}) {
    const {
        viewYear,
        viewMonth,
        selectedDate,
        handlePrevMonth,
        handleNextMonth,
        calendarGrid,
        handleSelectDay,
        todayDate,
        isSameDay,
    } = picker;

    return (
        <>
            {/* Month Header Navigation */}
            <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-semibold text-ink">
                    {MONTH_NAMES[viewMonth]} {viewYear}
                </span>
                <div className="flex items-center gap-1">
                    <button
                        type="button"
                        onClick={handlePrevMonth}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-line text-ink-soft hover:bg-surface-subtle hover:text-ink transition-colors"
                        aria-label="Previous month"
                    >
                        <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                        type="button"
                        onClick={handleNextMonth}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-line text-ink-soft hover:bg-surface-subtle hover:text-ink transition-colors"
                        aria-label="Next month"
                    >
                        <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                </div>
            </div>
            {/* Calendar Grid Header */}
            <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-ink-soft mb-0.5">
                {DAYS_OF_WEEK.map((d) => (
                    <div key={d} className="py-0.5">
                        {d}
                    </div>
                ))}
            </div>
            {/* Days Grid */}
            <div className="grid grid-cols-7 gap-0.5 text-center text-xs">
                {calendarGrid.map((item, idx) => {
                    const isSelected =
                        selectedDate && isSameDay(selectedDate, item.date);
                    const isToday = isSameDay(todayDate, item.date);

                    return (
                        <button
                            key={idx}
                            type="button"
                            onClick={() => handleSelectDay(item.date)}
                            className={cn(
                                'relative flex h-7 w-7 items-center justify-center rounded-md font-medium transition-colors mx-auto text-xs',
                                item.month !== 'current' && 'text-ink-soft/40',
                                item.month === 'current' &&
                                    !isSelected &&
                                    'text-ink hover:bg-surface-subtle',
                                isToday &&
                                    !isSelected &&
                                    'font-bold text-brand-strong ring-1 ring-brand-strong/40',
                                isSelected &&
                                    'bg-brand text-brand-contrast font-semibold shadow-sm',
                            )}
                        >
                            {item.day}
                        </button>
                    );
                })}
            </div>
        </>
    );
}
