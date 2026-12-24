import { useCallback, useEffect, useRef, useState } from 'react';
import { isIncomingQueuePage } from './incoming-work-helpers';
import type {
    IncomingFilter,
    IncomingQueuePage,
} from './incoming-work-helpers';

/**
 * Loads one server page of incoming Core 1 work with server-side type/search
 * filtering before pagination (FR-DSP-001 / FR-DSP-050). `refreshKey` changes
 * whenever workspace props reload, refreshing converted orders automatically.
 */
export function useIncomingQueue({
    refreshKey,
    focusServiceRequestId,
    type = 'all',
    search = '',
    includeDispatched = false,
    onTotalChange,
}: {
    refreshKey: unknown;
    focusServiceRequestId?: number | null;
    type?: IncomingFilter;
    search?: string;
    includeDispatched?: boolean;
    onTotalChange?: (total: number) => void;
}) {
    const [debouncedSearch, setDebouncedSearch] = useState(search.trim());
    const filterKey = `${type}|${debouncedSearch}|${includeDispatched ? '1' : '0'}`;
    const [pageState, setPageState] = useState({ page: 1, filterKey });
    const page = pageState.filterKey === filterKey ? pageState.page : 1;
    const setPage = useCallback(
        (nextPage: number) => setPageState({ page: nextPage, filterKey }),
        [filterKey],
    );
    const [retry, setRetry] = useState(0);
    const [result, setResult] = useState<IncomingQueuePage | null>(null);
    const [pending, setPending] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const onTotalChangeRef = useRef(onTotalChange);

    useEffect(() => {
        onTotalChangeRef.current = onTotalChange;
    }, [onTotalChange]);

    useEffect(() => {
        const trimmed = search.trim();

        if (trimmed === debouncedSearch) {
            return;
        }

        const delay = trimmed === '' ? 0 : 250;
        const timer = window.setTimeout(() => {
            setDebouncedSearch(trimmed);
        }, delay);

        return () => window.clearTimeout(timer);
    }, [search, debouncedSearch]);

    useEffect(() => {
        const controller = new AbortController();

        const load = async () => {
            setPending(true);
            setError(null);

            try {
                const params = new URLSearchParams({ page: String(page) });

                if (type !== 'all') {
                    params.set('type', type);
                }

                if (debouncedSearch !== '') {
                    params.set('search', debouncedSearch);
                }

                if (includeDispatched) {
                    params.set('include_dispatched', '1');
                }

                if (focusServiceRequestId) {
                    params.set(
                        'focus_service_request_id',
                        String(focusServiceRequestId),
                    );
                }

                const response = await fetch(
                    `/operations/dispatch-desk/incoming?${params}`,
                    {
                        credentials: 'same-origin',
                        headers: { Accept: 'application/json' },
                        signal: controller.signal,
                    },
                );

                if (!response.ok) {
                    throw new Error('Incoming queue failed');
                }

                const body: unknown = await response.json();

                if (!isIncomingQueuePage(body)) {
                    throw new Error('Incoming queue response was invalid');
                }

                if (!controller.signal.aborted) {
                    setResult(body);
                    onTotalChangeRef.current?.(
                        body.counts?.total ?? body.total,
                    );

                    if (body.current_page !== page) {
                        setPage(body.current_page);
                    }
                }
            } catch {
                if (!controller.signal.aborted) {
                    setError(
                        "Couldn't load the orders from Core 1. Try again.",
                    );
                }
            } finally {
                if (!controller.signal.aborted) {
                    setPending(false);
                }
            }
        };

        void load();

        return () => controller.abort();
    }, [
        page,
        setPage,
        type,
        debouncedSearch,
        includeDispatched,
        retry,
        refreshKey,
        focusServiceRequestId,
    ]);

    return {
        page,
        setPage,
        result,
        pending,
        error,
        retry: () => setRetry((value) => value + 1),
    };
}
