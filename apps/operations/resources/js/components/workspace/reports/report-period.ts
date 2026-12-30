import {
    addDays,
    manilaToday,
} from '@/components/workspace/fuel/weekly/fuel-week';
import { REVERSED_DAYS_MESSAGE } from '@/lib/export-copy';

export interface ReportDays {
    from: string;
    to: string;
}

/** The chosen days; `all` lists every record and keeps this week for exports. */
export interface ReportPeriodValue extends ReportDays {
    all: boolean;
}

export type PeriodPreset =
    'this_week' | 'last_week' | 'this_month' | 'last_month' | 'own';

export const PERIOD_PRESETS: ReadonlyArray<readonly [PeriodPreset, string]> = [
    ['this_week', 'This week'],
    ['last_week', 'Last week'],
    ['this_month', 'This month'],
    ['last_month', 'Last month'],
    ['own', 'Own dates'],
];

const MAX_DAYS = 366;

const toUtc = (day: string) => new Date(`${day}T00:00:00Z`);

export function weekOf(day: string): ReportDays {
    const from = addDays(day, -((toUtc(day).getUTCDay() + 6) % 7));

    return { from, to: addDays(from, 6) };
}

function monthOf(day: string): ReportDays {
    const date = toUtc(day);
    const last = new Date(
        Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
    );

    return {
        from: `${day.slice(0, 7)}-01`,
        to: last.toISOString().slice(0, 10),
    };
}

export function presetRange(
    preset: Exclude<PeriodPreset, 'own'>,
    today: string = manilaToday(),
): ReportDays {
    switch (preset) {
        case 'this_week':
            return weekOf(today);
        case 'last_week':
            return weekOf(addDays(today, -7));
        case 'this_month':
            return monthOf(today);
        case 'last_month':
            return monthOf(addDays(monthOf(today).from, -1));
    }
}

export function presetOf(
    days: ReportDays,
    today: string = manilaToday(),
): PeriodPreset {
    const match = (
        ['this_week', 'last_week', 'this_month', 'last_month'] as const
    ).find((preset) => {
        const range = presetRange(preset, today);

        return range.from === days.from && range.to === days.to;
    });

    return match ?? 'own';
}

function isDay(value: string): boolean {
    return (
        /^\d{4}-\d{2}-\d{2}$/.test(value) &&
        !Number.isNaN(toUtc(value).getTime()) &&
        addDays(value, 0) === value
    );
}

/** Why these days cannot make a report, or null when they can. */
export function rangeProblem(from: string, to: string): string | null {
    if (!from || !to) {
        return 'Choose both the first and the last day.';
    }

    if (!isDay(from) || !isDay(to)) {
        return 'Choose valid days.';
    }

    if (to < from) {
        return REVERSED_DAYS_MESSAGE;
    }

    return to > addDays(from, MAX_DAYS - 1)
        ? `Choose at most ${MAX_DAYS} days.`
        : null;
}

/**
 * The days in the address. Without any, this week; `days=all` and a link
 * straight to one record show every date.
 */
export function readReportPeriod(
    href: string,
    today: string = manilaToday(),
): ReportPeriodValue {
    const params = new URL(href, 'http://localhost').searchParams;

    for (const [fromKey, toKey] of [
        ['from', 'to'],
        ['report_from', 'report_to'],
    ]) {
        const from = params.get(fromKey) ?? '';
        const to = params.get(toKey) ?? '';

        if (params.get('days') !== 'all' && !rangeProblem(from, to)) {
            return { from, to, all: false };
        }
    }

    const all =
        params.get('days') === 'all' ||
        (!params.has('report') &&
            (params.has('job_report') || params.has('job_id')));

    return { ...weekOf(today), all };
}

export function reportPeriodUrl(
    period: ReportPeriodValue,
    href: string,
): string {
    const url = new URL(href, 'http://localhost');

    ['from', 'to', 'days', 'report_from', 'report_to'].forEach((key) =>
        url.searchParams.delete(key),
    );

    if (period.all) {
        url.searchParams.set('days', 'all');
    } else {
        url.searchParams.set('from', period.from);
        url.searchParams.set('to', period.to);
    }

    return `${url.pathname}${url.search}${url.hash}`;
}

/** "Dec 21 – Dec 27, 2026", as the server writes it. */
export function periodLabel(from: string, to: string): string {
    const day = (value: string, withYear: boolean) =>
        new Intl.DateTimeFormat('en-US', {
            timeZone: 'UTC',
            month: 'short',
            day: 'numeric',
            ...(withYear ? { year: 'numeric' } : {}),
        }).format(toUtc(value));

    return from === to
        ? day(from, true)
        : `${day(from, from.slice(0, 4) !== to.slice(0, 4))} – ${day(to, true)}`;
}
