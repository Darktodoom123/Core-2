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
    /**
     * Back returns to the previous filter or page instead of leaving the list.
     * Refining a search stays one step.
     */
    stepPerChange?: boolean;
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
    stepPerChange = false,
}: ServerListOptions<S>) {
    const pageUrl = usePage().url;
    const [state, setState] = useState<S>(() => read(resolvePageHref(pageUrl)));
    const [searchDraft, setSearchDraft] = useState(state.search);
    const [pending, setPending] = useState(false);
    const stateRef = useRef(state);
    const readRef = useRef(read);
    const lastPageUrlRef = useRef(pageUrl);
    const searchTimer = useRef<number | undefined>(undefined);
    /** The load the server has not answered yet. */
    const loadingRef = useRef<{ replace: boolean } | null>(null);
    /** Waits for that load, so its answer cannot undo it. */
    const afterLoadRef = useRef<(() => void) | null>(null);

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

    const load = (next: S, replace = !stepPerChange) => {
        window.clearTimeout(searchTimer.current);
        afterLoadRef.current = null;
        stateRef.current = next;
        setState(next);
        setSearchDraft(next.search);
        const visit = { replace };
        router.get(
            write(next, currentHref()),
            {},
            {
                only: props,
                preserveState: true,
                preserveScroll: true,
                replace,
                onStart: () => {
                    loadingRef.current = visit;
                    setPending(true);
                },
                onFinish: ({ completed }) => {
                    setPending(false);

                    if (loadingRef.current !== visit) {
                        return;
                    }

                    const afterLoad = afterLoadRef.current;
                    loadingRef.current = null;
                    afterLoadRef.current = null;

                    if (completed) {
                        afterLoad?.();
                    }
                },
            },
        );
    };

    /** Applies a change to the current state and reloads page one. */
    const update = (change: Partial<S>, replace?: boolean) =>
        load(
            { ...stateRef.current, page: 1, selectedId: null, ...change },
            replace,
        );

    useEffect(
        () => () => {
            window.clearTimeout(searchTimer.current);
            afterLoadRef.current = null;
        },
        [],
    );

    const changeSearch = (value: string) => {
        setSearchDraft(value);
        window.clearTimeout(searchTimer.current);
        searchTimer.current = window.setTimeout(() => {
            if (value.trim() === stateRef.current.search.trim()) {
                return;
            }

            // A search still loading has no history step yet, so only the
            // address says whether there is one to rewrite.
            const committed = readRef.current(currentHref()).search.trim();

            update(
                { search: value } as Partial<S>,
                !stepPerChange || committed !== '',
            );
        }, SEARCH_DELAY_MS);
    };

    // A client-side replace keeps Inertia's page URL in step, so a live
    // refresh (which restores that URL) keeps what is shown.
    const remember = (
        change: Partial<S>,
        /** Given to add a history entry for this address instead of rewriting. */
        step?: (url: string) => string,
        /** Runs once the address is the current history entry. */
        onSuccess?: () => void,
    ) => {
        const next = { ...stateRef.current, ...change };
        const loading = loadingRef.current;

        // The answer still to come carries the address it was asked with, and
        // would undo this change. A new step waits for it; a rewrite asks again.
        if (loading && step) {
            afterLoadRef.current = () => remember(change, step, onSuccess);

            return;
        }

        if (loading) {
            load(next, loading.replace);

            return;
        }

        stateRef.current = next;
        setState(next);
        const url = write(next, currentHref());

        router[step ? 'push' : 'replace']({
            url: step ? step(url) : url,
            preserveScroll: true,
            preserveState: true,
            onSuccess,
        });
    };

    return {
        state,
        current: () => stateRef.current,
        searchDraft,
        pending,
        changeSearch,
        select: (selectedId: number | null) =>
            remember({ selectedId } as Partial<S>),
        remember,
        /** `replace` rewrites this history step instead of adding one. */
        update: (change: Partial<S>, replace?: boolean) =>
            update(change, replace),
        setPage: (page: number) => update({ page } as Partial<S>),
    };
}
