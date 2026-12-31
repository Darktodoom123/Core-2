export function formatDateTime(
    value: string | null,
    emptyLabel = 'Not scheduled',
    timeZone?: string,
): string {
    if (value === null) {
        return emptyLabel;
    }

    return new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone,
    }).format(new Date(value));
}

export function formatDate(value: string | null, emptyLabel = 'N/A'): string {
    if (value === null || !value) {
        return emptyLabel;
    }

    try {
        return new Intl.DateTimeFormat(undefined, {
            dateStyle: 'medium',
        }).format(new Date(value));
    } catch {
        return value;
    }
}

export function humanize(value: string): string {
    return value.replaceAll('_', ' ');
}

export function formatCurrency(amount: number): string {
    return new Intl.NumberFormat('en-PH', {
        style: 'currency',
        currency: 'PHP',
    }).format(amount);
}

export function formatResourceCount(
    crewCount: number,
    assetCount: number,
): string {
    const parts: string[] = [];

    if (crewCount > 0) {
        parts.push(`${crewCount} crew`);
    }

    if (assetCount > 0) {
        parts.push(`${assetCount} ${assetCount === 1 ? 'asset' : 'assets'}`);
    }

    if (parts.length === 0) {
        return 'selected';
    }

    return parts.join(' & ');
}

const dayFormatter = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
});

/** "Thu 8 Oct": weekday, day and month, never a numeric day and month. */
export function formatDay(date: Date): string {
    return dayFormatter.format(date);
}

/** "16:02" in local time. */
export function clockTime(date: Date): string {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/**
 * An unambiguous work window: "Thu 8 Oct, 13:42–17:42", or
 * "Thu 8 Oct, 22:00 – Fri 9 Oct, 06:00" when it crosses midnight.
 */
export function formatWorkWindow(
    start: string | null,
    end: string | null,
): string {
    if (start === null) {
        return 'Not scheduled';
    }

    const from = new Date(start);
    const to = end === null ? null : new Date(end);

    if (Number.isNaN(from.getTime())) {
        return 'Not scheduled';
    }

    const fromDay = dayFormatter.format(from);

    if (to === null || Number.isNaN(to.getTime())) {
        return `${fromDay}, ${clockTime(from)}`;
    }

    const toDay = dayFormatter.format(to);

    return fromDay === toDay
        ? `${fromDay}, ${clockTime(from)}–${clockTime(to)}`
        : `${fromDay}, ${clockTime(from)} – ${toDay}, ${clockTime(to)}`;
}

function dayKey(date: Date): string {
    return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

/**
 * "Today, 12:40", "Yesterday, 09:15" or "Thu 8 Oct, 12:40"; the year is
 * added when it is not this year. Never a numeric day and month.
 */
export function formatWhen(
    value: string | null | undefined,
    now: Date = new Date(),
): string {
    if (!value) {
        return 'Not recorded';
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return 'Not recorded';
    }

    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);

    const day =
        dayKey(date) === dayKey(now)
            ? 'Today'
            : dayKey(date) === dayKey(yesterday)
              ? 'Yesterday'
              : date.getFullYear() === now.getFullYear()
                ? formatDay(date)
                : `${formatDay(date)} ${date.getFullYear()}`;

    return `${day}, ${clockTime(date)}`;
}
