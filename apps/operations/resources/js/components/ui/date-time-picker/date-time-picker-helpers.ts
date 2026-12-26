export interface DateTimePickerProps {
    id?: string;
    label?: string;
    value?: string; // YYYY-MM-DDTHH:mm or YYYY-MM-DD HH:mm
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

export const DAYS_OF_WEEK = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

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

export function formatTimeText(
    hours: number,
    minutes: number,
    period: 'AM' | 'PM',
): string {
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')} ${period}`;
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

// Display format string: "Aug 2, 2026, 05:00 PM"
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
            options.hour12 = true;
        }
        return new Intl.DateTimeFormat('en-US', options).format(date);
    } catch {
        return value;
    }
}

// Parse freeform user time input like "2:30 pm", "14:30", "9am", "1700", "08:15"
export function parseTimeString(
    raw: string,
): { hours: number; minutes: number; ampm: 'AM' | 'PM' } | null {
    const str = raw.trim().toLowerCase();
    if (!str) return null;

    // Pattern 1: 14:30 or 02:30 or 2:30 or 2:30pm or 2:30 am
    const matchTime = str.match(/^(\d{1,2}):(\d{2})(?:\s*([ap]\.?m\.?))?$/);
    if (matchTime) {
        let h = parseInt(matchTime[1], 10);
        const m = parseInt(matchTime[2], 10);
        const period = matchTime[3];

        if (m < 0 || m > 59) return null;

        if (period) {
            const isPm = period.startsWith('p');
            if (h < 1 || h > 12) return null;
            return { hours: h, minutes: m, ampm: isPm ? 'PM' : 'AM' };
        } else {
            if (h >= 0 && h <= 23) {
                const isPm = h >= 12;
                let h12 = h % 12;
                if (h12 === 0) h12 = 12;
                return { hours: h12, minutes: m, ampm: isPm ? 'PM' : 'AM' };
            }
        }
    }

    // Pattern 2: 9am, 5pm, 12pm
    const matchSimpleHr = str.match(/^(\d{1,2})\s*([ap]\.?m\.?)$/);
    if (matchSimpleHr) {
        const h = parseInt(matchSimpleHr[1], 10);
        const isPm = matchSimpleHr[2].startsWith('p');
        if (h >= 1 && h <= 12) {
            return { hours: h, minutes: 0, ampm: isPm ? 'PM' : 'AM' };
        }
    }

    // Pattern 3: 4-digit military 1430 -> 14:30
    const matchMilitary = str.match(/^(\d{2})(\d{2})$/);
    if (matchMilitary) {
        const h = parseInt(matchMilitary[1], 10);
        const m = parseInt(matchMilitary[2], 10);
        if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
            const isPm = h >= 12;
            let h12 = h % 12;
            if (h12 === 0) h12 = 12;
            return { hours: h12, minutes: m, ampm: isPm ? 'PM' : 'AM' };
        }
    }

    return null;
}
