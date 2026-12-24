import { useCallback, useEffect, useReducer, useRef } from 'react';

/** Opaque keyset cursor returned by the server as `meta.next`. */
export type FeedCursor = Record<string, string | number>;

export interface CursorFeedResponse<T> {
    data: T[];
    meta: {
        total: number;
        has_more: boolean;
        next: FeedCursor | null;
        [key: string]: unknown;
    };
}

interface FeedState<T> {
    records: T[];
    total: number | null;
    next: FeedCursor | null;
    meta: CursorFeedResponse<T>['meta'] | null;
    loading: boolean;
    error: string | null;
}

type FeedAction<T> =
    | { type: 'start' }
    | { type: 'success'; body: CursorFeedResponse<T>; append: boolean }
    | { type: 'error'; message: string };

const LOAD_ERROR = 'Unable to load records. Try again.';

function feedReducer<T extends { id: number }>(
    state: FeedState<T>,
    action: FeedAction<T>,
): FeedState<T> {
    switch (action.type) {
        case 'start':
            return { ...state, loading: true, error: null };
        case 'success': {
            const seen = new Set(state.records.map((record) => record.id));
            const records = action.append
                ? [
                      ...state.records,
                      ...action.body.data.filter(
                          (record) => !seen.has(record.id),
                      ),
                  ]
                : action.body.data;

            return {
                records,
                total: action.body.meta.total,
                next: action.body.meta.next,
                meta: action.body.meta,
                loading: false,
                error: null,
            };
        }
        case 'error':
            return { ...state, loading: false, error: action.message };
    }
}

/**
 * A server-paged JSON list. `params` must be memoised: each new value replaces
 * the list and aborts the request it supersedes; `loadMore` appends the next
 * cursor page.
 */
export function useCursorFeed<T extends { id: number }>(
    endpoint: string,
    params: URLSearchParams,
    errorMessage: string = LOAD_ERROR,
) {
    const [state, dispatch] = useReducer(feedReducer<T>, {
        records: [],
        total: null,
        next: null,
        meta: null,
        loading: true,
        error: null,
    });
    const abortRef = useRef<AbortController | null>(null);

    const load = useCallback(
        async (cursor: FeedCursor | null) => {
            abortRef.current?.abort();
            const controller = new AbortController();
            abortRef.current = controller;
            dispatch({ type: 'start' });

            const query = new URLSearchParams(params);
            Object.entries(cursor ?? {}).forEach(([key, value]) =>
                query.set(key, String(value)),
            );

            try {
                const response = await fetch(
                    `${endpoint}?${query.toString()}`,
                    {
                        headers: { Accept: 'application/json' },
                        credentials: 'same-origin',
                        signal: controller.signal,
                    },
                );
                const body = (await response.json().catch(() => null)) as
                    CursorFeedResponse<T> | { message?: string } | null;

                if (controller.signal.aborted) {
                    return;
                }

                if (!response.ok || !body || !('data' in body)) {
                    throw new Error(
                        body && 'message' in body && body.message
                            ? body.message
                            : errorMessage,
                    );
                }

                dispatch({ type: 'success', body, append: cursor !== null });
            } catch (error) {
                if (controller.signal.aborted) {
                    return;
                }

                dispatch({
                    type: 'error',
                    message:
                        error instanceof Error ? error.message : errorMessage,
                });
            }
        },
        [endpoint, params, errorMessage],
    );

    useEffect(() => {
        void load(null);
    }, [load]);

    useEffect(() => () => abortRef.current?.abort(), []);

    return {
        ...state,
        reload: () => void load(null),
        loadMore: () => {
            if (state.next) {
                void load(state.next);
            }
        },
    };
}
