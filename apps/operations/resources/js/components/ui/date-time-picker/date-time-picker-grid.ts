export function isSameDay(a: Date, b: Date): boolean {
    return (
        a.getFullYear() === b.getFullYear() &&
        a.getMonth() === b.getMonth() &&
        a.getDate() === b.getDate()
    );
}

/** The day as `YYYY-MM-DD`, local. */
export function dayKey(date: Date): string {
    const pad = (part: number) => part.toString().padStart(2, '0');

    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function addDays(date: Date, days: number): Date {
    return new Date(
        date.getFullYear(),
        date.getMonth(),
        date.getDate() + days,
    );
}

/** The same day in another month, or that month's last day when it is shorter. */
export function addMonths(date: Date, months: number): Date {
    const lastDay = new Date(
        date.getFullYear(),
        date.getMonth() + months + 1,
        0,
    );

    return new Date(
        lastDay.getFullYear(),
        lastDay.getMonth(),
        Math.min(date.getDate(), lastDay.getDate()),
    );
}

/** Where a key moves the active day (ARIA date grid pattern), if anywhere. */
export function dayForKey(date: Date, key: string): Date | null {
    switch (key) {
        case 'ArrowLeft':
            return addDays(date, -1);
        case 'ArrowRight':
            return addDays(date, 1);
        case 'ArrowUp':
            return addDays(date, -7);
        case 'ArrowDown':
            return addDays(date, 7);
        case 'Home':
            return addDays(date, -date.getDay());
        case 'End':
            return addDays(date, 6 - date.getDay());
        case 'PageUp':
            return addMonths(date, -1);
        case 'PageDown':
            return addMonths(date, 1);
        default:
            return null;
    }
}

/** Six weeks, Sunday first, that hold the month of `date`. */
export function monthWeeks(date: Date): Date[][] {
    const first = new Date(date.getFullYear(), date.getMonth(), 1);
    const start = addDays(first, -first.getDay());

    return Array.from({ length: 6 }, (_, week) =>
        Array.from({ length: 7 }, (_day, day) =>
            addDays(start, week * 7 + day),
        ),
    );
}
