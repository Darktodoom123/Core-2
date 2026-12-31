import { useCallback, useEffect, useState } from 'react';
import type { DispatchJobViewModel } from '@/types/workspace';

interface DispatchDeskPage {
    jobs: DispatchJobViewModel[];
    total: number;
    truncated?: boolean;
}

export type TodayDispatchesStatus = 'loading' | 'ready' | 'error' | 'forbidden';

export interface TodayDispatches {
    status: TodayDispatchesStatus;
    jobs: DispatchJobViewModel[];
    /** Server total for today's window, including undated preparation drafts. */
    total: number;
    truncated: boolean;
    refreshing: boolean;
    loadedAt: number | null;
    /** Set when the latest request failed; earlier data may still be shown. */
    error: string | null;
    retry: () => void;
}

interface TodayDispatchesState {
    status: TodayDispatchesStatus;
    jobs: DispatchJobViewModel[];
    total: number;
    truncated: boolean;
    refreshing: boolean;
    loadedAt: number | null;
    error: string | null;
    /** The day the loaded jobs belong to. */
    loadedDay: number | null;
}

class ScheduleAccessDenied extends Error {}

/** Today waits for this answer before it lists anything to press. */
const ANSWER_LIMIT_MS = 15_000;

const SCHEDULE_ERROR =
    "Today's schedule could not be loaded. Other dashboard data is unaffected.";

function isDispatchDeskPage(value: unknown): value is DispatchDeskPage {
    if (typeof value !== 'object' || value === null) {
        return false;
    }

    const page = value as Partial<DispatchDeskPage>;

    return Array.isArray(page.jobs) && Number.isInteger(page.total);
}

function todayScheduleUrl(start: Date, end: Date): string {
    const params = new URLSearchParams({
        view: 'schedule',
        calendar: '1',
        source: 'all',
        ends_after: start.toISOString(),
        starts_before: end.toISOString(),
    });

    return `/operations/dispatch-desk/jobs?${params.toString()}`;
}

async function fetchTodaySchedule(
    dayStart: number,
    signal: AbortSignal,
): Promise<Pick<TodayDispatchesState, 'jobs' | 'total' | 'truncated'>> {
    const start = new Date(dayStart);
    const end = new Date(dayStart);
    end.setDate(end.getDate() + 1);

    const response = await fetch(todayScheduleUrl(start, end), {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
        signal,
    });

    if (response.status === 401 || response.status === 403) {
        throw new ScheduleAccessDenied();
    }

    if (!response.ok) {
        throw new Error(`Schedule request failed (${response.status})`);
    }

    const payload: unknown = await response.json();

    if (!isDispatchDeskPage(payload)) {
        throw new Error('Unexpected schedule response');
    }

    return {
        jobs: payload.jobs,
        total: payload.total,
        truncated: payload.truncated === true,
    };
}

/**
 * Loads today's (browser-local) dispatch window from the same server query the
 * dispatch desk Day view uses, so counts respect visibility and permissions.
 */
export function useTodayDispatches({
    dayStart,
    enabled,
    refreshKey,
}: {
    dayStart: number;
    enabled: boolean;
    refreshKey: string | null | undefined;
}): TodayDispatches {
    const [attempt, setAttempt] = useState(0);
    const [state, setState] = useState<TodayDispatchesState>(() => ({
        status: enabled ? 'loading' : 'forbidden',
        jobs: [],
        total: 0,
        truncated: false,
        refreshing: false,
        loadedAt: null,
        error: null,
        loadedDay: null,
    }));

    useEffect(() => {
        if (!enabled) {
            return;
        }

        const controller = new AbortController();
        let limit: number | undefined;
        const timer = window.setTimeout(() => {
            const request = new AbortController();
            const stop = () => request.abort();
            controller.signal.addEventListener('abort', stop);
            limit = window.setTimeout(stop, ANSWER_LIMIT_MS);

            // Another day's jobs say nothing about this one.
            const hasThisDay = (current: TodayDispatchesState) =>
                current.status === 'ready' && current.loadedDay === dayStart;

            setState((current) => ({
                ...current,
                status: hasThisDay(current) ? 'ready' : 'loading',
                refreshing: hasThisDay(current),
            }));

            fetchTodaySchedule(dayStart, request.signal)
                .then((result) => {
                    if (controller.signal.aborted) {
                        return;
                    }

                    setState({
                        status: 'ready',
                        ...result,
                        refreshing: false,
                        loadedAt: Date.now(),
                        error: null,
                        loadedDay: dayStart,
                    });
                })
                .catch((error: unknown) => {
                    if (controller.signal.aborted) {
                        return;
                    }

                    setState((current) =>
                        error instanceof ScheduleAccessDenied
                            ? {
                                  ...current,
                                  status: 'forbidden',
                                  jobs: [],
                                  total: 0,
                                  refreshing: false,
                                  error: null,
                              }
                            : {
                                  ...current,
                                  status: hasThisDay(current)
                                      ? 'ready'
                                      : 'error',
                                  refreshing: false,
                                  error: SCHEDULE_ERROR,
                              },
                    );
                })
                .finally(() => window.clearTimeout(limit));
        }, 0);

        return () => {
            window.clearTimeout(timer);
            window.clearTimeout(limit);
            controller.abort();
        };
    }, [attempt, dayStart, enabled, refreshKey]);

    const retry = useCallback(() => setAttempt((value) => value + 1), []);

    const { loadedDay, ...loaded } = state;
    const isOtherDay = loaded.status === 'ready' && loadedDay !== dayStart;

    return {
        ...loaded,
        ...(isOtherDay || loaded.status === 'error'
            ? { jobs: [], total: 0, truncated: false }
            : {}),
        status: !enabled ? 'forbidden' : isOtherDay ? 'loading' : loaded.status,
        retry,
    };
}
