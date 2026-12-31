export const FUEL_WEEK_PARAM = 'fuel_week';

const FIRST_WEEK = '2000-01-01';

/** Today's date in Manila as `Y-m-d`, the calendar the fuel week follows. */
export function manilaToday(now: Date = new Date()): string {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Manila',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(now);
}

export function addDays(date: string, days: number): string {
    const value = new Date(`${date}T00:00:00Z`);
    value.setUTCDate(value.getUTCDate() + days);

    return value.toISOString().slice(0, 10);
}

/** Monday and Sunday of the week holding a `Y-m-d` date; '' is the current week. */
export function fuelWeekRange(week: string): { start: string; end: string } {
    const date = week || manilaToday();
    const day = new Date(`${date}T00:00:00Z`).getUTCDay();
    const start = addDays(date, -((day + 6) % 7));

    return { start, end: addDays(start, 6) };
}

/** A real calendar date that is not in the future. */
export function isFuelWeekDate(value: string): boolean {
    return (
        /^\d{4}-\d{2}-\d{2}$/.test(value) &&
        !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
        addDays(value, 0) === value &&
        value >= FIRST_WEEK &&
        value <= manilaToday()
    );
}

/** The date that picks the week in a URL; '' is the current week. */
export function readFuelWeek(href: string): string {
    const value =
        new URL(href, 'http://localhost').searchParams.get(FUEL_WEEK_PARAM) ??
        '';

    return isFuelWeekDate(value) ? value : '';
}

export function fuelWeekUrl(week: string, href: string): string {
    const url = new URL(href, 'http://localhost');

    if (week) {
        url.searchParams.set(FUEL_WEEK_PARAM, week);
    } else {
        url.searchParams.delete(FUEL_WEEK_PARAM);
    }

    return `${url.pathname}${url.search}${url.hash}`;
}

/** Opens a request beside the weekly summary it was picked from. */
export function fuelRequestHref(requestId: number, week: string): string {
    const params = new URLSearchParams({
        view: 'fuel',
        fuel_tab: 'consumption',
        ...(week ? { [FUEL_WEEK_PARAM]: week } : {}),
        fuel_request: String(requestId),
    });

    return `/?${params.toString()}`;
}
