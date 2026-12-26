export type TimelineScale = 'week' | 'month' | 'quarter';

/** The value when it is a real YYYY-MM-DD date, so "2026-02-31" or "2026-13-01" is refused. */
export function validDateKey(value: string | null): string | null {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return null;
    }

    const date = new Date(`${value}T00:00:00Z`);

    return !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value
        ? value
        : null;
}

/** Four calendar intervals; labels and lanes share these exact boundaries. */
export function timelineWindow(date: string, scale: TimelineScale) {
    const first = new Date(`${date}T00:00:00`);
    const ticks = [first.getTime()];

    for (let index = 1; index <= 4; index++) {
        const tick = new Date(first);

        if (scale === 'week') {
            tick.setDate(first.getDate() + index * 7);
        } else {
            tick.setDate(1);
            tick.setMonth(
                scale === 'month'
                    ? first.getMonth() + index
                    : Math.floor(first.getMonth() / 3) * 3 + index * 3,
            );
        }

        ticks.push(tick.getTime());
    }

    return { start: ticks[0], end: ticks[4], ticks };
}

/** Where "now" sits in the window, as a percentage, or null when it falls outside. */
export function timelinePosition(
    moment: number,
    start: number,
    end: number,
): number | null {
    if (Number.isNaN(moment) || moment < start || moment > end) {
        return null;
    }

    return ((moment - start) / (end - start)) * 100;
}
