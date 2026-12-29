import {
    isValidLocalDateKey,
    localDateKey,
    dateFromLocalKey,
} from '@/lib/date-utils';
import type {
    OperatorRosterViewModel,
    OperatorStateFilter,
} from '@/types/workspace-dispatch';

export interface RosterQuery {
    search: string;
    state: OperatorStateFilter;
    /** Y-m-d; null is today, whatever day that is. */
    date: string | null;
    page: number;
}

export const SEARCH_MAX_LENGTH = 80;

const STATES: ReadonlyArray<OperatorStateFilter> = [
    'all',
    'blocked',
    'ready',
    'check',
    'unavailable',
];

/** The server drops what it cannot use, so the same rules apply here. */
export function cleanSearch(value: string): string {
    return value.trim().slice(0, SEARCH_MAX_LENGTH).trim();
}

export function cleanDate(value: string | null): string | null {
    const isDay =
        value !== null &&
        /^20\d{2}-\d{2}-\d{2}$/.test(value) &&
        isValidLocalDateKey(value) &&
        localDateKey(dateFromLocalKey(value)) === value;

    return isDay ? value : null;
}

export function readRosterQuery(url: string): RosterQuery {
    const at = url.indexOf('?');
    const params = new URLSearchParams(
        at === -1 ? '' : url.slice(at).split('#')[0],
    );
    const state = params.get('operator_state') as OperatorStateFilter;
    const page = Number(params.get('operator_page'));

    return {
        search: cleanSearch(params.get('operator_search') ?? ''),
        state: STATES.includes(state) ? state : 'all',
        date: cleanDate(params.get('operator_date')),
        page: Number.isInteger(page) && page > 1 && page <= 100000 ? page : 1,
    };
}

/** The given address with the roster filters written into it. */
export function rosterHref(query: RosterQuery, href: string): string {
    const url = new URL(href);
    const values: Record<string, string | null> = {
        operator_search: query.search || null,
        operator_state: query.state === 'all' ? null : query.state,
        operator_date: query.date,
        operator_page: query.page > 1 ? String(query.page) : null,
    };

    Object.entries(values).forEach(([name, value]) => {
        if (value === null) {
            url.searchParams.delete(name);
        } else {
            url.searchParams.set(name, value);
        }
    });

    return `${url.pathname}${url.search}${url.hash}`;
}

const OPEN_PERSON = 'operator_open';

/** The person whose details cover the list, so Back can close them. */
export function readOpenPerson(url: string): number | null {
    const id = Number(
        new URL(url, 'http://local').searchParams.get(OPEN_PERSON),
    );

    return Number.isInteger(id) && id > 0 ? id : null;
}

export function openPersonHref(id: number | null, href: string): string {
    const url = new URL(href);

    if (id === null) {
        url.searchParams.delete(OPEN_PERSON);
    } else {
        url.searchParams.set(OPEN_PERSON, String(id));
    }

    return `${url.pathname}${url.search}${url.hash}`;
}

export function rosterQueryKey(query: RosterQuery): string {
    return [query.search, query.state, query.date, query.page].join('|');
}

/** Whether this list is the answer to these filters and not to older ones. */
export function answersQuery(
    roster: OperatorRosterViewModel,
    query: RosterQuery,
): boolean {
    const { meta } = roster;

    return (
        (meta.search ?? '') === query.search &&
        (meta.state ?? 'all') === query.state &&
        (query.date === null ? meta.is_today : meta.date === query.date) &&
        meta.current_page === Math.min(query.page, meta.last_page)
    );
}
