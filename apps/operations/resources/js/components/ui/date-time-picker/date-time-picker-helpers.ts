export interface DateTimePickerProps {
    id?: string;
    label?: string;
    value?: string; // YYYY-MM-DDTHH:mm or YYYY-MM-DD HH:mm
    /** Where an empty picker opens; Apply takes it, Cancel leaves the field empty. */
    suggestedValue?: string;
    onChange: (value: string) => void;
    error?: string;
    required?: boolean;
    optional?: boolean;
    disabled?: boolean;
    placeholder?: string;
    className?: string;
    includeTime?: boolean;
    showPresets?: boolean;
}

export const MONTH_NAMES = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
];

export const DAYS_OF_WEEK = [
    { short: 'Su', name: 'Sunday' },
    { short: 'Mo', name: 'Monday' },
    { short: 'Tu', name: 'Tuesday' },
    { short: 'We', name: 'Wednesday' },
    { short: 'Th', name: 'Thursday' },
    { short: 'Fr', name: 'Friday' },
    { short: 'Sa', name: 'Saturday' },
];

function parseCssPx(value: string): number {
    const parsed = Number.parseFloat(value);

    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function getSosStripOffset(): number {
    if (typeof document === 'undefined') {
        return 0;
    }

    const strip = document.getElementById('sos-alert-strip');
    const isFixedStrip =
        strip !== null && strip.dataset.sosPhase !== 'collapsed';
    const rectHeight = isFixedStrip
        ? Math.max(0, strip.getBoundingClientRect().height)
        : 0;

    const sosHost =
        document.querySelector<HTMLElement>('[data-has-sos="true"]') ??
        (isFixedStrip ? document.documentElement : null);

    if (!sosHost) {
        return rectHeight;
    }

    const styles = getComputedStyle(sosHost);
    const stripOffset = parseCssPx(
        styles.getPropertyValue('--sos-strip-offset'),
    );
    const stripHeight = parseCssPx(styles.getPropertyValue('--sos-strip-h'));
    const cssOffset = stripOffset || stripHeight;

    return Math.max(rectHeight, cssOffset);
}

/**
 * Reads a picker value as local time. A bare YYYY-MM-DD would otherwise be parsed
 * as UTC midnight, which is the day before in time zones behind UTC.
 */
export function parsePickerValue(value: string): Date | null {
    if (!value) {
        return null;
    }

    const date = new Date(
        /^\d{4}-\d{2}-\d{2}$/.test(value)
            ? `${value}T00:00`
            : value.replace(' ', 'T'),
    );

    return isNaN(date.getTime()) ? null : date;
}

/** "14:30", the clock the rest of the app reads. */
export function formatTimeText(hours: number, minutes: number): string {
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
}

// Format date into YYYY-MM-DDTHH:mm
export function toLocalISOString(date: Date, includeTime = true): string {
    const pad = (n: number) => n.toString().padStart(2, '0');
    const y = date.getFullYear();
    const m = pad(date.getMonth() + 1);
    const d = pad(date.getDate());
    if (!includeTime) {
        return `${y}-${m}-${d}`;
    }
    const hh = pad(date.getHours());
    const mm = pad(date.getMinutes());
    return `${y}-${m}-${d}T${hh}:${mm}`;
}

/** The suggested end of a window that starts at `start`, if there is a start. */
export function oneHourAfter(start: string): string | undefined {
    const date = parsePickerValue(start);

    return date
        ? toLocalISOString(new Date(date.getTime() + 60 * 60 * 1000))
        : undefined;
}

// Display format string: "Aug 2, 2026, 17:00"
export function formatDisplayValue(value: string, includeTime = true): string {
    if (!value) return '';
    try {
        const date = parsePickerValue(value);
        if (!date) return value;
        const options: Intl.DateTimeFormatOptions = {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
        };
        if (includeTime) {
            options.hour = '2-digit';
            options.minute = '2-digit';
            options.hourCycle = 'h23';
        }
        return new Intl.DateTimeFormat('en-US', options).format(date);
    } catch {
        return value;
    }
}

/** Reads typed time such as "14:30", "1430", "2:30 pm" or "9am". */
export function parseTimeString(
    raw: string,
): { hours: number; minutes: number } | null {
    const match = raw
        .trim()
        .toLowerCase()
        .match(/^(\d{1,2}?)(?::?(\d{2}))?(?:\s*([ap])\.?m\.?)?$/);

    if (!match) {
        return null;
    }

    const [, hourText, minuteText, period] = match;
    const hours = Number(hourText);
    const minutes = Number(minuteText ?? '0');
    // A bare number is not yet a time; an "am"/"pm" hour runs from 1 to 12.
    const hasTime = minuteText !== undefined || period !== undefined;
    const isHourValid = period ? hours >= 1 && hours <= 12 : hours <= 23;

    if (!hasTime || !isHourValid || minutes > 59) {
        return null;
    }

    return {
        hours: period ? (hours % 12) + (period === 'p' ? 12 : 0) : hours,
        minutes,
    };
}
