import { router } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';
import {
    defaultFilter,
    FUEL_PROPS,
    fuelUrl,
    readFuelUrl,
} from './fuel-helpers';
import type { FuelStatusFilter, FuelTab, FuelUrlState } from './fuel-helpers';

const SEARCH_DELAY_MS = 350;

function currentHref(): string {
    return typeof window === 'undefined'
        ? 'http://localhost/'
        : window.location.href;
}

/**
 * The fuel view lives in the URL (tab, stage, search, page and the open
 * request), so a reload or a shared link shows the same list. Stage, search
 * and page are applied by the server, so counts and totals cover every
 * request; opening a request only rewrites the URL.
 */
export function useFuelQuery() {
    const [state, setState] = useState<FuelUrlState>(() =>
        readFuelUrl(currentHref()),
    );
    const [searchDraft, setSearchDraft] = useState(state.search);
    const [pending, setPending] = useState(false);
    const stateRef = useRef(state);
    const searchTimer = useRef<number | undefined>(undefined);

    const load = (next: FuelUrlState) => {
        window.clearTimeout(searchTimer.current);
        stateRef.current = next;
        setState(next);
        setSearchDraft(next.search);
        router.get(
            fuelUrl(next, currentHref()),
            {},
            {
                only: FUEL_PROPS,
                preserveState: true,
                preserveScroll: true,
                replace: true,
                onStart: () => setPending(true),
                onFinish: () => setPending(false),
            },
        );
    };

    useEffect(() => () => window.clearTimeout(searchTimer.current), []);

    // Search once typing stops; the server matches across every request.
    const changeSearch = (value: string) => {
        setSearchDraft(value);
        window.clearTimeout(searchTimer.current);
        searchTimer.current = window.setTimeout(() => {
            if (value.trim() !== stateRef.current.search.trim()) {
                load({
                    ...stateRef.current,
                    search: value,
                    page: 1,
                    requestId: null,
                });
            }
        }, SEARCH_DELAY_MS);
    };

    // A client-side replace keeps Inertia's page URL in step, so a live
    // refresh (which restores that URL) keeps the open request.
    const selectRequest = (requestId: number | null) => {
        const next = { ...stateRef.current, requestId };
        stateRef.current = next;
        setState(next);
        router.replace({
            url: fuelUrl(next, currentHref()),
            preserveScroll: true,
            preserveState: true,
        });
    };

    return {
        state,
        searchDraft,
        pending,
        changeSearch,
        selectRequest,
        setStatus: (status: FuelStatusFilter) =>
            load({ ...stateRef.current, status, page: 1, requestId: null }),
        setTab: (tab: FuelTab, status: FuelStatusFilter = defaultFilter(tab)) =>
            load({
                ...stateRef.current,
                tab,
                status,
                page: 1,
                requestId: null,
            }),
        setPage: (page: number) =>
            load({ ...stateRef.current, page, requestId: null }),
        clearFilters: () =>
            load({
                ...stateRef.current,
                status: defaultFilter(stateRef.current.tab),
                search: '',
                page: 1,
                requestId: null,
            }),
    };
}
