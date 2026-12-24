import { router, usePage } from '@inertiajs/react';
import { useCallback, useEffect, useRef, useState } from 'react';

const SEARCH_DELAY_MS = 350;

/** The parts of a list view every server-filtered list keeps in its URL. */
export interface ServerListState {
    search: string;
    page: number;
    /** The open record; opening one only rewrites the URL. */
    selectedId: number | null;
}

export interface ServerListOptions<S extends ServerListState> {
    /** Reads the list state from a URL; unknown values fall back to defaults. */
    read: (href: string) => S;
    /** The given URL with the list state written into it. */
    write: (state: S, href: string) => string;
    /** The page props a filter, search or page change reloads. */
    props: string[];
}

function currentHref(): string {
    return typeof window === 'undefined'
        ? 'http://localhost/'
        : window.location.href;
}

function resolvePageHref(pageUrl: string | undefined): string {
    if (!pageUrl || pageUrl.trim() === '') {
        return currentHref();
    }

    const origin =
        typeof window === 'undefined'
            ? 'http://localhost'
            : window.location.origin;

    return new URL(pageUrl, origin).toString();
}

function shallowEqualState<S extends ServerListState>(
    left: S,
    right: S,
): boolean {
    const leftKeys = Object.keys(left) as Array<keyof S>;
    const rightKeys = Object.keys(right) as Array<keyof S>;

    if (leftKeys.length !== rightKeys.length) {
        return false;
    }

    return leftKeys.every((key) => Object.is(left[key], right[key]));
}

/**
 * A list whose filters, search and page live in the URL and are applied by
 * the server, so counts and ranges cover every record and a reload or shared
 * link shows the same list. Search waits until typing stops.
 */
export function useServerListQuery<S extends ServerListState>({
    read,
    write,
    props,
}: ServerListOptions<S>) {
    const pageUrl = usePage().url;
    const [state, setState] = useState<S>(() => read(resolvePageHref(pageUrl)));
    const [searchDraft, setSearchDraft] = useState(state.search);
    const [pending, setPending] = useState(false);
    const stateRef = useRef(state);
    const readRef = useRef(read);
    const lastPageUrlRef = useRef(pageUrl);
    const searchTimer = useRef<number | undefined>(undefined);

    useEffect(() => {
        readRef.current = read;
    }, [read]);

    const syncFromHref = useCallback((href: string) => {
        const next = readRef.current(href);

        if (shallowEqualState(stateRef.current, next)) {
            return;
        }

        window.clearTimeout(searchTimer.current);
        stateRef.current = next;
        setState(next);
        setSearchDraft(next.search);
    }, []);

    useEffect(() => {
        if (pageUrl === lastPageUrlRef.current) {
            return;
        }

        lastPageUrlRef.current = pageUrl;
        syncFromHref(resolvePageHref(pageUrl));
    }, [pageUrl, syncFromHref]);

    useEffect(() => {
        if (typeof window === 'undefined') {
            return;
        }

        const handlePopState = () => {
            syncFromHref(window.location.href);
        };

        window.addEventListener('popstate', handlePopState);

        return () => window.removeEventListener('popstate', handlePopState);
    }, [syncFromHref]);

    const load = (next: S) => {
        window.clearTimeout(searchTimer.current);
        stateRef.current = next;
        setState(next);
        setSearchDraft(next.search);
        router.get(
            write(next, currentHref()),
            {},
            {
                only: props,
                preserveState: true,
                preserveScroll: true,
                replace: true,
                onStart: () => setPending(true),
                onFinish: () => setPending(false),
            },
        );
    };

    /** Applies a change to the current state and reloads page one. */
    const update = (change: Partial<S>) =>
        load({ ...stateRef.current, page: 1, selectedId: null, ...change });

    useEffect(() => () => window.clearTimeout(searchTimer.current), []);

    const changeSearch = (value: string) => {
        setSearchDraft(value);
        window.clearTimeout(searchTimer.current);
        searchTimer.current = window.setTimeout(() => {
            if (value.trim() !== stateRef.current.search.trim()) {
                update({ search: value } as Partial<S>);
            }
        }, SEARCH_DELAY_MS);
    };

    // A client-side replace keeps Inertia's page URL in step, so a live
    // refresh (which restores that URL) keeps the open record.
    const select = (selectedId: number | null) => {
        const next = { ...stateRef.current, selectedId };
        stateRef.current = next;
        setState(next);
        router.replace({
            url: write(next, currentHref()),
            preserveScroll: true,
            preserveState: true,
        });
    };

    return {
        state,
        current: () => stateRef.current,
        searchDraft,
        pending,
        changeSearch,
        select,
        update,
        setPage: (page: number) => update({ page } as Partial<S>),
    };
}
