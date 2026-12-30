import { useEffect, useState } from 'react';
import type { WeeklyFuelSummary } from '@/types/workspace-fuel-weekly';
import type { FuelSourceFilter } from '../fuel-helpers';
import { useFuelWeek } from './use-fuel-week';

const SUMMARY_URL = '/operations/reports/weekly-fuel-summary';

export type WeeklyFuelFailure = 'forbidden' | 'error';

interface ReportState {
    data: WeeklyFuelSummary | null;
    /** The week and source `data` belongs to. */
    dataKey: string | null;
    failure: WeeklyFuelFailure | null;
    /** The last request that was answered. */
    settled: string | null;
}

function summaryUrl(week: string, source: string, page: number): string {
    const params = new URLSearchParams();

    if (week) {
        params.set('date', week);
    }

    if (source !== 'all') {
        params.set('fuel_source', source);
    }

    if (page > 1) {
        params.set('logs_page', String(page));
    }

    const query = params.toString();

    return query ? `${SUMMARY_URL}?${query}` : SUMMARY_URL;
}

async function fetchSummary(
    url: string,
    signal: AbortSignal,
): Promise<WeeklyFuelSummary | 'forbidden'> {
    const response = await fetch(url, {
        signal,
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
    });

    if (response.status === 403) {
        return 'forbidden';
    }

    const payload = response.ok
        ? ((await response.json()) as { data?: WeeklyFuelSummary })
        : null;

    if (!payload?.data) {
        throw new Error('Could not load the fuel summary.');
    }

    return payload.data;
}

/**
 * One week of fuel from the server. Figures of another week or fuel source are
 * never shown, and an answer that arrives after the user moved on is dropped.
 */
export function useWeeklyFuelReport({
    enabled = true,
    fuelSource = 'all',
    revision = 0,
}: {
    enabled?: boolean;
    fuelSource?: FuelSourceFilter;
    /** Changes after an action that can change the totals. */
    revision?: number;
} = {}) {
    const [week, setWeek] = useFuelWeek();
    const [attempt, setAttempt] = useState(0);
    const [logsPage, setLogsPage] = useState({ key: '', page: 1 });
    const [state, setState] = useState<ReportState>({
        data: null,
        dataKey: null,
        failure: null,
        settled: null,
    });

    const key = `${week}|${fuelSource}`;
    const page = logsPage.key === key ? logsPage.page : 1;
    const url = summaryUrl(week, fuelSource, page);
    const request = `${url}#${revision}.${attempt}`;

    useEffect(() => {
        if (!enabled) {
            return;
        }

        const controller = new AbortController();

        fetchSummary(url, controller.signal).then(
            (result) => {
                if (controller.signal.aborted) {
                    return;
                }

                setState(
                    result === 'forbidden'
                        ? {
                              data: null,
                              dataKey: null,
                              failure: 'forbidden',
                              settled: request,
                          }
                        : {
                              data: result,
                              dataKey: key,
                              failure: null,
                              settled: request,
                          },
                );
            },
            () => {
                if (!controller.signal.aborted) {
                    setState((previous) => ({
                        ...previous,
                        failure: 'error',
                        settled: request,
                    }));
                }
            },
        );

        return () => controller.abort();
    }, [enabled, url, key, request]);

    const pending = enabled && state.settled !== request;

    return {
        week,
        setWeek,
        data: state.dataKey === key ? state.data : null,
        pending,
        failure: pending ? null : state.failure,
        logsPage: page,
        setLogsPage: (next: number) => setLogsPage({ key, page: next }),
        retry: () => setAttempt((count) => count + 1),
    };
}

export type WeeklyFuelReportState = ReturnType<typeof useWeeklyFuelReport>;
