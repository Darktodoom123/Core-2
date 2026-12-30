import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useCloseForSos } from '@/hooks/use-aside-for-sos';
import { focusableWithin } from '@/hooks/use-focus-trap';
import { useOverlayLayer } from '@/hooks/use-overlay-stack';
import {
    formatTimeText,
    getSosStripOffset,
    parsePickerValue,
    parseTimeString,
    toLocalISOString,
} from './date-time-picker-helpers';
import { addMonths, dayKey } from './date-time-picker-grid';
import { placePopover } from './date-time-picker-placement';
import type { DateTimePickerProps } from './date-time-picker-helpers';

/** Used until the popup has been measured. */
const ESTIMATED_HEIGHT = 520;

/** Below this width the popup is short, so the time box leads it. */
const PHONE_WIDTH = 640;

export function useDateTimePicker({
    id,
    label,
    value = '',
    suggestedValue,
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
    const bodyRef = useRef<HTMLDivElement>(null);
    const calendarRef = useRef<HTMLDivElement>(null);
    const monthLabelId = useId();
    /** The next render puts focus on the active day. */
    const focusDayRef = useRef(false);
    const [isNarrow, setIsNarrow] = useState(false);
    /** The first focus on a phone must not scroll the time box away. */
    const keepTopRef = useRef(false);
    const [isMounted, setIsMounted] = useState(false);
    /** The value to go back to when the picker is cancelled. */
    const valueAtOpenRef = useRef(value);
    const isLeavingRef = useRef(false);

    const [coords, setCoords] = useState<{
        top: number;
        left: number;
        width: number;
        maxHeight: number;
        sosOffset: number;
    }>({
        top: 0,
        left: 0,
        width: 330,
        maxHeight: 520,
        sosOffset: 0,
    });

    useEffect(() => {
        setIsMounted(true);
    }, []);

    // Initial parsing from `value`
    const parsedDate = parsePickerValue(value);
    const isValidDate = parsedDate !== null;

    const currentDate = parsedDate ?? new Date();

    /** The day the grid is on; its month is the one shown. */
    const [activeDate, setActiveDate] = useState(currentDate);

    const [selectedDate, setSelectedDate] = useState<Date | null>(
        isValidDate ? currentDate : null,
    );

    // Time states
    const [hours, setHours] = useState(
        isValidDate ? currentDate.getHours() : 9,
    );
    const [minutes, setMinutes] = useState(
        isValidDate ? Math.floor(currentDate.getMinutes() / 5) * 5 : 0,
    );

    // Freeform manual time input string state
    const [manualTimeInput, setTimeText] = useState('');
    /** The time box holds text that is no time, and the person has left it. */
    const [isTimeRejected, setIsTimeRejected] = useState(false);
    const timeInputRef = useRef<HTMLInputElement>(null);
    const timeErrorId = useId();
    const errorId = id ? `${id}-error` : undefined;

    const setManualTimeInput = (text: string) => {
        setTimeText(text);
        setIsTimeRejected(false);
    };

    const showDate = (date: Date) => {
        setSelectedDate(date);
        setActiveDate(date);
        setHours(date.getHours());
        setMinutes(date.getMinutes());
        setManualTimeInput(
            formatTimeText(date.getHours(), date.getMinutes()),
        );
    };

    // Synchronize internal state when `value` changes externally
    useEffect(() => {
        const date = parsePickerValue(value);

        if (date) {
            showDate(date);
        } else if (!value) {
            setSelectedDate(null);
            setManualTimeInput('');
        }
    }, [value]);

    const updatePosition = () => {
        if (!triggerRef.current) {
            return;
        }

        const sosOffset = getSosStripOffset();
        const popover = popoverRef.current;
        const body = bodyRef.current;
        // What the popup needs without scrolling: its body in full plus the
        // footer and borders around it.
        const naturalHeight =
            popover && body && popover.offsetHeight > 0
                ? popover.offsetHeight - body.offsetHeight + body.scrollHeight
                : ESTIMATED_HEIGHT;

        setCoords({
            ...placePopover({
                trigger: triggerRef.current.getBoundingClientRect(),
                viewport: {
                    width: window.innerWidth,
                    height: window.innerHeight,
                },
                naturalHeight,
                sosOffset,
            }),
            sosOffset,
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

    const openPicker = () => {
        if (isOpen) {
            return;
        }

        valueAtOpenRef.current = value;
        isLeavingRef.current = false;
        const shown = parsePickerValue(value || suggestedValue || '');

        if (shown) {
            showDate(shown);
        } else {
            setSelectedDate(null);
            setManualTimeInput('');
            setActiveDate(new Date());
        }

        focusDayRef.current = true;
        const narrow = window.innerWidth < PHONE_WIDTH;
        setIsNarrow(narrow);
        keepTopRef.current = narrow;

        if (narrow) {
            // Leaves the most room below the field; the SOS strip stays clear.
            triggerRef.current?.scrollIntoView?.({ block: 'start' });
        }

        updatePosition();
        setIsOpen(true);
    };

    // The popover is modal: it takes focus and is the top layer, so a dialog behind
    // it does not pull Tab back.
    useOverlayLayer(isOpen);

    useEffect(() => {
        if (isOpen && !isNarrow && bodyRef.current && calendarRef.current) {
            // In a short popup the calendar matters more than the shortcuts.
            bodyRef.current.scrollTop =
                calendarRef.current.offsetTop - bodyRef.current.offsetTop;
        }
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen || !focusDayRef.current) {
            return;
        }

        focusDayRef.current = false;
        const day = calendarRef.current?.querySelector<HTMLElement>(
            `[data-day="${dayKey(activeDate)}"]`,
        );
        day?.focus({ preventScroll: true });

        if (keepTopRef.current) {
            keepTopRef.current = false;

            return;
        }

        day?.scrollIntoView?.({ block: 'nearest' });
    }, [activeDate, isOpen]);

    const closeAndRefocus = () => {
        setIsOpen(false);
        triggerRef.current?.focus();
    };

    /** Takes what the footer shows, also a suggestion nobody touched. */
    const applyAndClose = () => {
        const outcome = commitManualTime();

        if (outcome === 'invalid') {
            timeInputRef.current?.focus();

            return;
        }

        if (outcome === 'unchanged' && !value && selectedDate) {
            onChange(toLocalISOString(selectedDate, includeTime));
        }

        // Losing focus must not apply the typed time a second time.
        isLeavingRef.current = true;
        closeAndRefocus();
    };

    /** Escape and Cancel put back what was there before the picker opened. */
    const cancelAndRefocus = () => {
        // Leaving the time field must not apply what is typed in it.
        isLeavingRef.current = true;

        if (value !== valueAtOpenRef.current) {
            onChange(valueAtOpenRef.current);
        }

        closeAndRefocus();
    };
    useCloseForSos(() => setIsOpen(false));

    const cancelRef = useRef(cancelAndRefocus);

    useEffect(() => {
        cancelRef.current = cancelAndRefocus;
    });

    const handlePopoverKeyDown = (
        event: ReactKeyboardEvent<HTMLDivElement>,
    ) => {
        if (event.key !== 'Tab') {
            return;
        }

        const items = focusableWithin(popoverRef.current);
        const active = document.activeElement;
        const leavingStart =
            event.shiftKey &&
            (active === items[0] || active === popoverRef.current);
        const leavingEnd = !event.shiftKey && active === items.at(-1);

        if (leavingStart || leavingEnd) {
            event.preventDefault();
            (leavingStart ? items.at(-1) : items[0])?.focus();
        }
    };

    // Escape cancels the picker before parent dialogs/views receive it, and restore focus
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
            cancelRef.current();
        };

        document.addEventListener('keydown', handleEscape, true);

        return () => {
            document.removeEventListener('keydown', handleEscape, true);
        };
    }, [isOpen]);

    const handlePrevMonth = () => setActiveDate(addMonths(activeDate, -1));
    const handleNextMonth = () => setActiveDate(addMonths(activeDate, 1));

    /** Moves the grid to a day without choosing it. */
    const moveToDay = (date: Date) => {
        focusDayRef.current = true;
        setActiveDate(date);
    };

    // Update parent onChange with selected date and current time
    const commitValue = (baseDate: Date, h: number, m: number) => {
        const result = new Date(baseDate);
        result.setHours(h, m, 0, 0);
        setSelectedDate(result);
        setActiveDate(result);
        setManualTimeInput(formatTimeText(h, m));
        onChange(toLocalISOString(result, includeTime));
    };

    const handleSelectDay = (gridDate: Date) => {
        focusDayRef.current = true;
        // A time typed but not yet applied goes with the day.
        const typed = parseTimeString(manualTimeInput);
        commitValue(
            gridDate,
            typed?.hours ?? hours,
            typed?.minutes ?? minutes,
        );
    };

    const handleTimeChange = (newHour: number, newMin: number) => {
        const clampedHour = Math.max(0, Math.min(23, newHour || 0));
        const clampedMin = Math.max(0, Math.min(59, newMin || 0));
        setHours(clampedHour);
        setMinutes(clampedMin);
        const base = selectedDate || new Date();
        commitValue(base, clampedHour, clampedMin);
    };

    /**
     * Applies typed time such as "14:30" or "2:30 pm" once typing is done. "2:30" is
     * already a valid time on the way to "2:30 PM", so it cannot be applied per key.
     * Text that is no time stays in the box with an error beside it.
     */
    const commitManualTime = (): 'applied' | 'unchanged' | 'invalid' => {
        if (isLeavingRef.current) {
            return 'unchanged';
        }

        const currentText = selectedDate
            ? formatTimeText(hours, minutes)
            : '';

        if (manualTimeInput === currentText) {
            return 'unchanged';
        }

        const parsed = parseTimeString(manualTimeInput);

        if (!parsed) {
            setIsTimeRejected(true);

            return 'invalid';
        }

        handleTimeChange(parsed.hours, parsed.minutes);

        return 'applied';
    };

    /**
     * Quick presets. A time on its own keeps the chosen day; only a preset that
     * names a day (now, in an hour, tomorrow) changes it.
     */
    const handlePreset = (
        preset: 'now' | 'time-9' | 'time-17' | 'plus-1h' | 'tomorrow-9',
    ) => {
        const now = new Date();
        let target = new Date();

        if (preset === 'now') {
            target = now;
        } else if (preset === 'time-9') {
            target = new Date(selectedDate ?? now);
            target.setHours(9, 0, 0, 0);
        } else if (preset === 'time-17') {
            target = new Date(selectedDate ?? now);
            target.setHours(17, 0, 0, 0);
        } else if (preset === 'plus-1h') {
            target = new Date(now.getTime() + 60 * 60 * 1000);
        } else if (preset === 'tomorrow-9') {
            target.setDate(target.getDate() + 1);
            target.setHours(9, 0, 0, 0);
        }

        showDate(target);
        onChange(toLocalISOString(target, includeTime));
    };

    const handleClear = () => {
        setSelectedDate(null);
        setManualTimeInput('');
        onChange('');

        if (!isOpen) {
            triggerRef.current?.focus();
        }
    };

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
        isNarrow,
        openPicker,
        triggerRef,
        popoverRef,
        bodyRef,
        calendarRef,
        monthLabelId,
        isMounted,
        coords,
        activeDate,
        selectedDate,
        hours,
        minutes,
        manualTimeInput,
        setManualTimeInput,
        isTimeRejected,
        timeInputRef,
        timeErrorId,
        errorId,
        handlePrevMonth,
        handleNextMonth,
        moveToDay,
        handleSelectDay,
        handleTimeChange,
        commitManualTime,
        applyAndClose,
        cancelAndRefocus,
        handlePopoverKeyDown,
        handlePreset,
        handleClear,
    };
}

export type DateTimePickerState = ReturnType<typeof useDateTimePicker>;
