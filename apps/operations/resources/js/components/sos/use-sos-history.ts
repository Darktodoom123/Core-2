import { useEffect, useEffectEvent, useState } from 'react';
import type { PaginationMeta, SosIncidentViewModel } from '@/types/workspace';

const SEARCH_DELAY_MS = 300;

export type SosHistoryOutcome = 'all' | 'active' | 'resolved' | 'cancelled';
export type SosHistoryCounts = Record<SosHistoryOutcome, number>;
export type SosHistoryFailure = 'error' | 'forbidden';

export interface SosHistoryFilters {
    search: string;
    outcome: SosHistoryOutcome;
    /** Manila days on which SOS was pressed. */
    from: string;
    to: string;
}

interface Payload {
    data: SosIncidentViewModel[];
    meta: PaginationMeta;
    counts: SosHistoryCounts;
}

interface Settled {
    request: string;
    list: string;
    payload: Payload | null;
    failure: SosHistoryFailure | null;
}

const NO_FILTERS: SosHistoryFilters = {
    search: '',
    outcome: 'all',
    from: '',
    to: '',
};

const isReversed = ({ from, to }: SosHistoryFilters) =>
    from !== '' && to !== '' && to < from;

function historyParams(query: SosHistoryFilters, includeOpen: boolean) {
    const params = new URLSearchParams({ scope: 'history' });
    const values = {
        include_open: includeOpen ? '1' : '',
        search: query.search,
        outcome: query.outcome === 'all' ? '' : query.outcome,
        from: query.from,
        to: query.to,
    };

    Object.entries(values).forEach(([key, value]) => {
        if (value !== '') {
            params.set(key, value);
        }
    });

    return params;
}

async function fetchHistory(
    url: string,
    signal: AbortSignal,
): Promise<Payload | 'forbidden'> {
    const response = await fetch(url, {
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
        signal,
    });

    if (response.status === 403) {
        return 'forbidden';
    }

    if (!response.ok) {
        throw new Error(`SOS history failed with ${response.status}`);
    }

    return (await response.json()) as Payload;
}

/** Changes when a live or closed incident does, so the list is asked for again. */
export function sosRevision(
    live: ReadonlyArray<SosIncidentViewModel>,
    closed: ReadonlyArray<SosIncidentViewModel>,
): string {
    return [
        ...live.map(
            (incident) =>
                `${incident.id}:${incident.status.value}:${incident.repeat_count ?? 0}`,
        ),
        ...closed.map((incident) => incident.id),
    ].join(',');
}

/** What the person typed and picked, and what of it the server is asked. */
function useHistoryFilters() {
    const [filters, setFilters] = useState(NO_FILTERS);
    const [query, setQuery] = useState({ ...NO_FILTERS, page: 1 });

    useEffect(() => {
        const timer = setTimeout(() => {
            const search = filters.search.trim();

            setQuery((current) =>
                current.search === search
                    ? current
                    : { ...current, search, page: 1 },
            );
        }, SEARCH_DELAY_MS);

        return () => clearTimeout(timer);
    }, [filters.search]);

    const change = (changes: Partial<SosHistoryFilters>) => {
        const next = { ...filters, ...changes };
        setFilters(next);

        if (!isReversed(next)) {
            setQuery({ ...next, search: next.search.trim(), page: 1 });
        }
    };

    return {
        filters,
        query,
        change,
        reversed: isReversed(filters),
        setSearch: (search: string) =>
            setFilters((current) => ({ ...current, search })),
        reset: () => {
            setFilters(NO_FILTERS);
            setQuery({ ...NO_FILTERS, page: 1 });
        },
        setPage: (page: number) =>
            setQuery((current) => ({ ...current, page })),
    };
}

/** The newest answer for one address; rows of the same list stay while it is asked again. */
function useHistoryAnswer(
    url: string,
    list: string,
    request: string,
    onAnswer: (payload: Payload) => boolean,
) {
    const [settled, setSettled] = useState<Settled | null>(null);
    const answered = useEffectEvent(onAnswer);

    useEffect(() => {
        const controller = new AbortController();
        const settle = (
            payload: Payload | null,
            failure: SosHistoryFailure | null,
        ) => setSettled({ request, list, payload, failure });

        fetchHistory(url, controller.signal).then(
            (result) => {
                if (controller.signal.aborted) {
                    return;
                }

                if (result === 'forbidden') {
                    settle(null, 'forbidden');
                } else if (answered(result)) {
                    settle(result, null);
                }
            },
            () => {
                if (!controller.signal.aborted) {
                    settle(null, 'error');
                }
            },
        );

        return () => controller.abort();
    }, [url, list, request]);

    const current =
        settled?.list === list &&
        (settled.request === request || !settled.failure)
            ? settled
            : null;

    return {
        current,
        counts: settled?.payload?.counts,
        pending: settled?.request !== request,
    };
}

/**
 * The SOS history as the server searches, counts and pages it. An answer that
 * arrives after the person moved on is dropped.
 */
export function useSosHistory({
    includeOpen = false,
    revision,
}: {
    includeOpen?: boolean;
    revision: string;
}) {
    const { query, setPage, ...controls } = useHistoryFilters();
    const [attempt, setAttempt] = useState(0);
    const [total, setTotal] = useState<number>();

    const params = historyParams(query, includeOpen);
    const list = params.toString();

    if (query.page > 1) {
        params.set('page', String(query.page));
    }

    const url = `/operations/sos-incidents?${params.toString()}`;
    const unfiltered = !query.search && !query.from && !query.to;

    const { current, counts, pending } = useHistoryAnswer(
        url,
        list,
        `${url}#${attempt}#${revision}`,
        (payload) => {
            if (unfiltered) {
                setTotal(payload.counts.all);
            }

            // The page emptied, for example when an incident was reopened.
            if (payload.meta.current_page > payload.meta.last_page) {
                setPage(payload.meta.last_page);

                return false;
            }

            return true;
        },
    );

    return {
        ...controls,
        rows: current?.payload?.data ?? [],
        meta: current?.payload?.meta,
        counts,
        total,
        page: query.page,
        filtered: !unfiltered || query.outcome !== 'all',
        loading: current === null,
        pending,
        failure: current?.failure ?? null,
        setPage,
        retry: () => setAttempt((count) => count + 1),
    };
}

export type SosHistory = ReturnType<typeof useSosHistory>;
