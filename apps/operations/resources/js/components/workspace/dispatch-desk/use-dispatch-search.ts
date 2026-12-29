import { useEffect, useMemo, useReducer, useRef } from 'react';
import { dateFromLocalKey, startOfWeekLocalDate } from '@/lib/date-utils';
import type { DispatchJobViewModel } from '@/types/workspace';
import type { DispatchDeskUrlState } from './types';

interface DispatchSearchPage {
    jobs: DispatchJobViewModel[];
    total: number;
    current_page: number;
    last_page: number;
    per_page: number;
    /** Calendar only: more dispatches exist than the server sent. */
    truncated?: boolean;
    attention_total: number;
    needs_assignment_total: number;
    stage_counts?: {
        dispatched: number;
        en_route: number;
        arrived: number;
        working: number;
    };
    desk_counts?: {
        in_progress: number;
        needs_attention: number;
    };
}

interface DispatchSearchState {
    result: { key: string; page: DispatchSearchPage } | null;
    error: { key: string; message: string } | null;
    pending: boolean;
    retry: number;
}

type DispatchSearchAction =
    | { type: 'FETCH_START' }
    | { type: 'FETCH_SUCCESS'; key: string; page: DispatchSearchPage }
    | { type: 'FETCH_ERROR'; key: string; message: string }
    | { type: 'FETCH_CANCELLED' }
    | { type: 'RETRY' };

function dispatchSearchReducer(
    state: DispatchSearchState,
    action: DispatchSearchAction,
): DispatchSearchState {
    switch (action.type) {
        case 'FETCH_START':
            return { ...state, pending: true, error: null };
        case 'FETCH_SUCCESS':
            return {
                ...state,
                pending: false,
                error: null,
                result: { key: action.key, page: action.page },
            };
        case 'FETCH_ERROR':
            return {
                ...state,
                pending: false,
                error: { key: action.key, message: action.message },
            };
        case 'FETCH_CANCELLED':
            return state.pending ? { ...state, pending: false } : state;
        case 'RETRY':
            return { ...state, error: null, retry: state.retry + 1 };
    }
}

/** The list's "Needs attention" filter covers every date, like the header count. */
export function attentionSpansAllDates(
    state: Pick<DispatchDeskUrlState, 'attentionOnly' | 'view' | 'mode'>,
): boolean {
    return (
        state.attentionOnly &&
        state.view === 'schedule' &&
        state.mode === 'list'
    );
}

/** A month board draws whole weeks, so it needs up to six of them. */
const MONTH_BOARD_DAYS = 42;
const DAY_MS = 86_400_000;

function boardWindow(state: DispatchDeskUrlState): { start: Date; end: Date } {
    const period = state.mode === 'list' ? 'day' : state.period;
    const start = dateFromLocalKey(
        period === 'week' ? startOfWeekLocalDate(state.date) : state.date,
    );

    if (period === 'month') {
        start.setDate(1);
        start.setDate(1 - ((start.getDay() + 6) % 7));

        // Counted in hours, not local days: the server allows 42 days exactly.
        return {
            start,
            end: new Date(start.getTime() + MONTH_BOARD_DAYS * DAY_MS),
        };
    }

    const end = new Date(start);
    end.setDate(end.getDate() + (period === 'week' ? 7 : 1));

    return { start, end };
}

/**
 * A board asks for every dispatch of its days and filters them itself, so a
 * filter never makes a unit or a person look free.
 */
function calendarParams(state: DispatchDeskUrlState): string {
    const { start, end } = boardWindow(state);

    return new URLSearchParams({
        view: 'schedule',
        calendar: '1',
        ends_after: start.toISOString(),
        starts_before: end.toISOString(),
    }).toString();
}

export function dispatchSearchParams(state: DispatchDeskUrlState): string {
    if (state.view === 'schedule' && state.mode === 'calendar') {
        return calendarParams(state);
    }

    const params = new URLSearchParams({
        view: state.view,
        q: state.query,
        source: state.source,
        page: String(state.page),
    });

    if (state.attentionOnly && state.view === 'schedule') {
        params.set('attention', '1');
    }

    if (state.delayedOnly && state.view === 'in-progress') {
        params.set('delayed', '1');
    }

    if (state.stage !== null && state.view === 'in-progress') {
        params.set('stage', state.stage);
    }

    if (state.outcome !== 'all' && state.view === 'history') {
        params.set('outcome', state.outcome);
    }

    if (state.needsAssignmentOnly && state.view === 'schedule') {
        params.set('needs_assignment', '1');
    }

    if (state.view === 'schedule' && !attentionSpansAllDates(state)) {
        const { start, end } = boardWindow(state);

        params.set('ends_after', start.toISOString());
        params.set('starts_before', end.toISOString());
    }

    return params.toString();
}

export function useDispatchSearch(
    state: DispatchDeskUrlState,
    initialJobs: DispatchJobViewModel[],
    refreshing: boolean,
) {
    const key = dispatchSearchParams(state);
    const enabled =
        state.view !== 'incoming' &&
        !(state.view === 'schedule' && state.mode === 'resources');
    const [searchState, dispatch] = useReducer(dispatchSearchReducer, {
        result: null,
        error: null,
        pending: false,
        retry: 0,
    });
    const { result, error, pending, retry } = searchState;
    const lastLoadedKey = useRef<string | null>(null);

    useEffect(() => {
        if (!enabled || refreshing) {
            dispatch({ type: 'FETCH_CANCELLED' });

            return;
        }

        const controller = new AbortController();
        const timer = window.setTimeout(async () => {
            dispatch({ type: 'FETCH_START' });

            try {
                const response = await fetch(
                    `/operations/dispatch-desk/jobs?${key}`,
                    {
                        credentials: 'same-origin',
                        headers: { Accept: 'application/json' },
                        signal: controller.signal,
                    },
                );

                if (!response.ok) {
                    throw new Error('Search failed');
                }

                const page: DispatchSearchPage = await response.json();

                if (
                    !Array.isArray(page.jobs) ||
                    !Number.isInteger(page.total) ||
                    !Number.isInteger(page.attention_total) ||
                    !Number.isInteger(page.needs_assignment_total)
                ) {
                    throw new Error('Invalid search results');
                }

                if (!controller.signal.aborted) {
                    lastLoadedKey.current = key;
                    dispatch({ type: 'FETCH_SUCCESS', key, page });
                }
            } catch {
                if (!controller.signal.aborted) {
                    dispatch({
                        type: 'FETCH_ERROR',
                        key,
                        message:
                            lastLoadedKey.current === key
                                ? 'The list could not be refreshed, so it may be out of date. Retry to refresh it.'
                                : 'The full list could not load, so some dispatches may be missing. Retry to load them all.',
                    });
                }
            } finally {
                if (controller.signal.aborted) {
                    dispatch({ type: 'FETCH_CANCELLED' });
                }
            }
        }, 250);

        return () => {
            window.clearTimeout(timer);
            controller.abort();
            dispatch({ type: 'FETCH_CANCELLED' });
        };
    }, [enabled, key, refreshing, retry]);

    const page = result?.key === key && enabled ? result.page : null;
    const matchingError = error?.key === key ? error.message : null;
    const jobs = page?.jobs ?? initialJobs;
    // Keep the initial operational snapshot for resource/conflict context; a search
    // page must never imply that resources outside that page have no commitments.
    const contextJobs = useMemo(
        () =>
            Array.from(
                new Map(
                    [...initialJobs, ...jobs].map((job) => [job.id, job]),
                ).values(),
            ),
        [initialJobs, jobs],
    );

    return {
        jobs,
        contextJobs,
        page,
        pending:
            enabled && !refreshing && (pending || (!page && !matchingError)),
        error: enabled ? matchingError : null,
        retry: () => {
            dispatch({ type: 'RETRY' });
        },
    };
}
