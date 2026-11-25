import { useCallback, useEffect, useReducer, useRef } from 'react';
import type { DvirInspectionViewModel } from '@/types/workspace';

export type FleetDvirScope = 'all' | 'fleet' | 'equipment';
export type FleetDvirStatusFilter =
    'all' | 'needs_attention' | 'pre_trip' | 'post_trip';
export type FleetDvirCategory =
    'all' | 'tower_cranes' | 'mobile_cranes' | 'heavy_equipment' | 'transport';
export type FleetDvirRange = 'all' | '7' | '30' | '90' | '365';

export interface FleetDvirAssetRef {
    id: number;
    code: string;
    name: string;
    kind: string | null;
    subtype: string | null;
}

export interface FleetDvirRecord extends DvirInspectionViewModel {
    asset: FleetDvirAssetRef | null;
}

export interface FleetDvirQuery {
    scope: FleetDvirScope;
    filter: FleetDvirStatusFilter;
    category: FleetDvirCategory;
    range: FleetDvirRange;
    search: string;
}

interface Cursor {
    before_id: number;
    before_completed_at: string;
}

interface FleetDvirResponse {
    data: FleetDvirRecord[];
    meta: { total: number; has_more: boolean; next: Cursor | null };
}

interface FeedState {
    records: FleetDvirRecord[];
    total: number | null;
    next: Cursor | null;
    loading: boolean;
    error: string | null;
}

type FeedAction =
    | { type: 'start' }
    | { type: 'success'; body: FleetDvirResponse; append: boolean }
    | { type: 'error'; message: string };

export const FLEET_DVIR_PAGE_SIZE = 20;
const LOAD_ERROR = 'Unable to load DVIR history. Try again.';

function feedReducer(state: FeedState, action: FeedAction): FeedState {
    switch (action.type) {
        case 'start':
            return { ...state, loading: true, error: null };
        case 'success': {
            const incoming = action.body.data;
            const records = action.append
                ? [
                      ...state.records,
                      ...incoming.filter(
                          (record) =>
                              !state.records.some(
                                  (existing) => existing.id === record.id,
                              ),
                      ),
                  ]
                : incoming;

            return {
                records,
                total: action.body.meta.total,
                next: action.body.meta.next,
                loading: false,
                error: null,
            };
        }
        case 'error':
            return { ...state, loading: false, error: action.message };
    }
}

/** Build the `/operations/dvir-history` query string for a filter set. */
export function fleetDvirParams(
    query: FleetDvirQuery,
    cursor: Cursor | null = null,
): URLSearchParams {
    const params = new URLSearchParams({ limit: String(FLEET_DVIR_PAGE_SIZE) });
    const search = query.search.trim();

    if (query.scope !== 'all') {
        params.set('scope', query.scope);
    }

    if (query.filter !== 'all') {
        params.set('filter', query.filter);
    }

    if (query.category !== 'all') {
        params.set('category', query.category);
    }

    if (query.range !== 'all') {
        params.set('days', query.range);
    }

    if (search !== '') {
        params.set('search', search);
    }

    if (cursor) {
        params.set('before_id', String(cursor.before_id));
        params.set('before_completed_at', cursor.before_completed_at);
    }

    return params;
}

/**
 * Server-paged fleet-wide DVIR log. Every new query replaces the list and
 * aborts the request it supersedes; `loadMore` appends the next cursor page.
 */
export function useFleetDvirLog(query: FleetDvirQuery) {
    const [state, dispatch] = useReducer(feedReducer, {
        records: [],
        total: null,
        next: null,
        loading: true,
        error: null,
    });
    const abortRef = useRef<AbortController | null>(null);

    const load = useCallback(
        async (cursor: Cursor | null) => {
            abortRef.current?.abort();
            const controller = new AbortController();
            abortRef.current = controller;
            dispatch({ type: 'start' });

            try {
                const response = await fetch(
                    `/operations/dvir-history?${fleetDvirParams(query, cursor).toString()}`,
                    {
                        headers: { Accept: 'application/json' },
                        credentials: 'same-origin',
                        signal: controller.signal,
                    },
                );
                const body = (await response.json().catch(() => null)) as
                    FleetDvirResponse | { message?: string } | null;

                if (controller.signal.aborted) {
                    return;
                }

                if (!response.ok || !body || !('data' in body)) {
                    throw new Error(
                        body && 'message' in body && body.message
                            ? body.message
                            : LOAD_ERROR,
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
                        error instanceof Error ? error.message : LOAD_ERROR,
                });
            }
        },
        [query],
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
