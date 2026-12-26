import { useEffect, useRef, useState } from 'react';
import {
    getSosStripOffset,
    parseTimeString,
    toLocalISOString,
} from './date-time-picker-helpers';
import type { DateTimePickerProps } from './date-time-picker-helpers';

export function useDateTimePicker({
    id,
    label,
    value = '',
    onChange,
    error,
    required,
    optional,
    disabled,
    placeholder = 'Select date & time...',
    className,
    includeTime = true,
    showPresets = includeTime,
}: DateTimePickerProps) {
    const [isOpen, setIsOpen] = useState(false);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const popoverRef = useRef<HTMLDivElement>(null);
    const [isMounted, setIsMounted] = useState(false);

    const [coords, setCoords] = useState<{
        top: number;
        left: number;
        width: number;
        maxHeight: number;
    }>({
        top: 0,
        left: 0,
        width: 330,
        maxHeight: 520,
    });

    useEffect(() => {
        setIsMounted(true);
    }, []);

    // Initial parsing from `value`
    const parsedDate = value
        ? new Date(value.includes('T') ? value : value.replace(' ', 'T'))
        : null;
    const isValidDate = parsedDate && !isNaN(parsedDate.getTime());

    const currentDate = isValidDate ? parsedDate : new Date();

    const [viewYear, setViewYear] = useState(currentDate.getFullYear());
    const [viewMonth, setViewMonth] = useState(currentDate.getMonth());

    const [selectedDate, setSelectedDate] = useState<Date | null>(
        isValidDate ? currentDate : null,
    );

    // Time states
    const [hours, setHours] = useState(
        isValidDate ? currentDate.getHours() % 12 || 12 : 9,
    );
    const [minutes, setMinutes] = useState(
        isValidDate ? Math.floor(currentDate.getMinutes() / 5) * 5 : 0,
    );
    const [ampm, setAmPm] = useState<'AM' | 'PM'>(
        isValidDate && currentDate.getHours() >= 12 ? 'PM' : 'AM',
    );

    // Freeform manual time input string state
    const [manualTimeInput, setManualTimeInput] = useState('');
    const errorId = id ? `${id}-error` : undefined;

    // Synchronize internal state when `value` changes externally
    useEffect(() => {
        if (value) {
            const d = new Date(
                value.includes('T') ? value : value.replace(' ', 'T'),
            );
            if (!isNaN(d.getTime())) {
                setSelectedDate(d);
                setViewYear(d.getFullYear());
                setViewMonth(d.getMonth());
                const h12 = d.getHours() % 12 || 12;
                const m = d.getMinutes();
                const period = d.getHours() >= 12 ? 'PM' : 'AM';
                setHours(h12);
                setMinutes(m);
                setAmPm(period);
                setManualTimeInput(
                    `${h12.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')} ${period}`,
                );
            }
        } else {
            setSelectedDate(null);
            setManualTimeInput('');
        }
    }, [value]);

    // Recalculate screen bounds so popover is ALWAYS 100% inside visible screen
    const updatePosition = () => {
        if (!triggerRef.current) {
            return;
        }

        const rect = triggerRef.current.getBoundingClientRect();
        const popoverHeight = popoverRef.current?.offsetHeight || 460;
        const viewportHeight = window.innerHeight;
        const viewportWidth = window.innerWidth;
        const popoverWidth = Math.min(330, Math.max(0, viewportWidth - 24));
        const sosOffset = getSosStripOffset();
        const minTop = sosOffset + 12;

        const spaceBelow = viewportHeight - rect.bottom - 12;
        const spaceAbove = rect.top - minTop;

        let placeTop = false;

        if (spaceBelow < popoverHeight && spaceAbove > spaceBelow) {
            placeTop = true;
        }

        let computedTop: number;

        if (placeTop) {
            computedTop = Math.max(minTop, rect.top - popoverHeight - 8);
        } else {
            computedTop = Math.min(
                rect.bottom + 8,
                viewportHeight - popoverHeight - 12,
            );
        }

        let computedLeft = rect.left;

        if (computedLeft + popoverWidth > viewportWidth - 12) {
            computedLeft = viewportWidth - popoverWidth - 12;
        }

        if (computedLeft < 12) {
            computedLeft = 12;
        }

        setCoords({
            top: Math.max(minTop, computedTop),
            left: computedLeft,
            width: popoverWidth,
            maxHeight: Math.min(
                popoverHeight,
                Math.max(0, viewportHeight - minTop - 12),
            ),
        });
    };

    // Update position when opened or on resize/scroll
    useEffect(() => {
        if (isOpen) {
            updatePosition();
            const timer = setTimeout(updatePosition, 10);
            window.addEventListener('resize', updatePosition);
            window.addEventListener('scroll', updatePosition, true);
            return () => {
                clearTimeout(timer);
                window.removeEventListener('resize', updatePosition);
                window.removeEventListener('scroll', updatePosition, true);
            };
        }
    }, [isOpen]);

    // Handle outside click to close popover
    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            const target = event.target as Node;
            if (
                triggerRef.current &&
                !triggerRef.current.contains(target) &&
                popoverRef.current &&
                !popoverRef.current.contains(target)
            ) {
                setIsOpen(false);
            }
        }
        if (isOpen) {
            document.addEventListener('mousedown', handleClickOutside);
        }
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [isOpen]);

    // Close popover on Escape before parent dialogs/views receive it, and restore focus
    useEffect(() => {
        if (!isOpen) {
            return;
        }

        const handleEscape = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') {
                return;
            }

            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            setIsOpen(false);
            triggerRef.current?.focus();
        };

        document.addEventListener('keydown', handleEscape, true);

        return () => {
            document.removeEventListener('keydown', handleEscape, true);
        };
    }, [isOpen]);

    // Month Navigation
    const handlePrevMonth = () => {
        if (viewMonth === 0) {
            setViewMonth(11);
            setViewYear((y) => y - 1);
        } else {
            setViewMonth((m) => m - 1);
        }
    };

    const handleNextMonth = () => {
        if (viewMonth === 11) {
            setViewMonth(0);
            setViewYear((y) => y + 1);
        } else {
            setViewMonth((m) => m + 1);
        }
    };

    // Calculate calendar grid days
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
    const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();

    const calendarGrid: Array<{
        day: number;
        month: 'prev' | 'current' | 'next';
        date: Date;
    }> = [];

    // Prev month padding
    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
        const d = prevMonthDays - i;
        const prevMonth = viewMonth === 0 ? 11 : viewMonth - 1;
        const prevYear = viewMonth === 0 ? viewYear - 1 : viewYear;
        calendarGrid.push({
            day: d,
            month: 'prev',
            date: new Date(prevYear, prevMonth, d),
        });
    }

    // Current month days
    for (let d = 1; d <= daysInMonth; d++) {
        calendarGrid.push({
            day: d,
            month: 'current',
            date: new Date(viewYear, viewMonth, d),
        });
    }

    // Next month padding
    const remainingSlots = 42 - calendarGrid.length;
    for (let d = 1; d <= remainingSlots; d++) {
        const nextMonth = viewMonth === 11 ? 0 : viewMonth + 1;
        const nextYear = viewMonth === 11 ? viewYear + 1 : viewYear;
        calendarGrid.push({
            day: d,
            month: 'next',
            date: new Date(nextYear, nextMonth, d),
        });
    }

    // Update parent onChange with selected date and current time
    const commitValue = (
        baseDate: Date,
        h: number,
        m: number,
        period: 'AM' | 'PM',
    ) => {
        const result = new Date(baseDate);
        let actualHour = h % 12;
        if (period === 'PM') actualHour += 12;
        result.setHours(actualHour, m, 0, 0);
        setSelectedDate(result);
        setManualTimeInput(
            `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')} ${period}`,
        );
        onChange(toLocalISOString(result, includeTime));
    };

    const handleSelectDay = (gridDate: Date) => {
        commitValue(gridDate, hours, minutes, ampm);
        if (!includeTime) {
            setIsOpen(false);
        }
    };

    const handleTimeChange = (
        newHour: number,
        newMin: number,
        newAmPm: 'AM' | 'PM',
    ) => {
        const clampedHour = Math.max(1, Math.min(12, newHour || 12));
        const clampedMin = Math.max(0, Math.min(59, newMin || 0));
        setHours(clampedHour);
        setMinutes(clampedMin);
        setAmPm(newAmPm);
        const base = selectedDate || new Date();
        commitValue(base, clampedHour, clampedMin, newAmPm);
    };

    // Handle manual time input typing e.g. "14:30" or "2:30 pm"
    const handleManualTimeInputChange = (rawText: string) => {
        setManualTimeInput(rawText);
        const parsed = parseTimeString(rawText);
        if (parsed) {
            setHours(parsed.hours);
            setMinutes(parsed.minutes);
            setAmPm(parsed.ampm);
            const base = selectedDate || new Date();
            commitValue(base, parsed.hours, parsed.minutes, parsed.ampm);
        }
    };

    // Quick Presets for Date + Time
    const handlePreset = (
        preset: 'now' | 'today-9' | 'today-17' | 'plus-1h' | 'tomorrow-9',
    ) => {
        const now = new Date();
        let target = new Date();

        if (preset === 'now') {
            target = now;
        } else if (preset === 'today-9') {
            target.setHours(9, 0, 0, 0);
        } else if (preset === 'today-17') {
            target.setHours(17, 0, 0, 0);
        } else if (preset === 'plus-1h') {
            target = new Date(now.getTime() + 60 * 60 * 1000);
        } else if (preset === 'tomorrow-9') {
            target.setDate(target.getDate() + 1);
            target.setHours(9, 0, 0, 0);
        }

        setViewYear(target.getFullYear());
        setViewMonth(target.getMonth());
        setSelectedDate(target);
        const h12 = target.getHours() % 12 || 12;
        const m = target.getMinutes();
        const period = target.getHours() >= 12 ? 'PM' : 'AM';
        setHours(h12);
        setMinutes(m);
        setAmPm(period);
        setManualTimeInput(
            `${h12.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')} ${period}`,
        );

        onChange(toLocalISOString(target, includeTime));
    };

    // Quick Presets for Date-Only selection
    const handleDatePreset = (
        preset: 'today' | 'yesterday' | 'start-of-month' | '30-days-ago',
    ) => {
        const target = new Date();

        if (preset === 'yesterday') {
            target.setDate(target.getDate() - 1);
        } else if (preset === 'start-of-month') {
            target.setDate(1);
        } else if (preset === '30-days-ago') {
            target.setDate(target.getDate() - 30);
        }

        setViewYear(target.getFullYear());
        setViewMonth(target.getMonth());
        setSelectedDate(target);
        onChange(toLocalISOString(target, false));
        setIsOpen(false);
    };

    const handleClear = () => {
        setSelectedDate(null);
        setManualTimeInput('');
        onChange('');
        setIsOpen(false);
    };

    const todayDate = new Date();
    const isSameDay = (d1: Date, d2: Date) =>
        d1.getFullYear() === d2.getFullYear() &&
        d1.getMonth() === d2.getMonth() &&
        d1.getDate() === d2.getDate();

    return {
        id,
        label,
        value,
        onChange,
        error,
        required,
        optional,
        disabled,
        placeholder,
        className,
        includeTime,
        showPresets,
        isOpen,
        setIsOpen,
        triggerRef,
        popoverRef,
        isMounted,
        setIsMounted,
        coords,
        setCoords,
        parsedDate,
        isValidDate,
        currentDate,
        viewYear,
        setViewYear,
        viewMonth,
        setViewMonth,
        selectedDate,
        setSelectedDate,
        hours,
        setHours,
        minutes,
        setMinutes,
        ampm,
        setAmPm,
        manualTimeInput,
        setManualTimeInput,
        errorId,
        updatePosition,
        handlePrevMonth,
        handleNextMonth,
        daysInMonth,
        firstDayOfWeek,
        prevMonthDays,
        calendarGrid,
        remainingSlots,
        commitValue,
        handleSelectDay,
        handleTimeChange,
        handleManualTimeInputChange,
        handlePreset,
        handleDatePreset,
        handleClear,
        todayDate,
        isSameDay,
    };
}

export type DateTimePickerState = ReturnType<typeof useDateTimePicker>;
