import { router, usePage } from '@inertiajs/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { OperatorRosterViewModel } from '@/types/workspace-dispatch';
import {
    answersQuery,
    cleanSearch,
    readRosterQuery,
    rosterHref,
    rosterQueryKey,
} from './roster-query';
import type { RosterQuery } from './roster-query';

const SEARCH_DELAY_MS = 350;

/**
 * The roster the server cut for the filters in the address. A change asks only
 * for the `operators` prop; the list on screen stays until the matching answer
 * arrives, so a late answer for older filters never replaces it.
 */
export function useOperatorRoster(
    operators: OperatorRosterViewModel | null | undefined,
) {
    const pageUrl = usePage().url;
    const [query, setQuery] = useState(() => readRosterQuery(pageUrl));
    const [searchDraft, setSearchDraft] = useState(query.search);
    const [seenUrl, setSeenUrl] = useState(pageUrl);
    const [pending, setPending] = useState(false);
    const [failed, setFailed] = useState(false);

    if (pageUrl !== seenUrl) {
        const before = readRosterQuery(seenUrl);
        const next = readRosterQuery(pageUrl);
        setSeenUrl(pageUrl);

        // The address catching up with our own request changes nothing; only one
        // that moved by itself (Back, a link) replaces the filters.
        if (
            rosterQueryKey(next) !== rosterQueryKey(before) &&
            rosterQueryKey(next) !== rosterQueryKey(query)
        ) {
            setQuery(next);

            if (next.search !== query.search) {
                setSearchDraft(next.search);
            }
        }
    }

    const fresh =
        operators && answersQuery(operators, query) ? operators : null;
    const [kept, setKept] = useState(fresh);

    if (fresh && fresh !== kept) {
        setKept(fresh);
    }

    const queryRef = useRef(query);
    const sequenceRef = useRef(0);
    const pendingRef = useRef(false);
    const timerRef = useRef<number | undefined>(undefined);
    const askedAgainRef = useRef<string | null>(null);
    const checkedRef = useRef<OperatorRosterViewModel | null | undefined>(
        undefined,
    );

    useEffect(() => {
        queryRef.current = query;
    }, [query]);

    const load = useCallback((next: RosterQuery) => {
        window.clearTimeout(timerRef.current);
        queryRef.current = next;
        pendingRef.current = true;
        const sequence = ++sequenceRef.current;
        setQuery(next);
        setPending(true);
        setFailed(false);

        const fail = () => {
            if (sequence === sequenceRef.current) {
                setFailed(true);
            }
        };

        router.get(
            rosterHref(next, window.location.href),
            {},
            {
                only: ['operators'],
                preserveState: true,
                preserveScroll: true,
                preserveErrors: true,
                replace: true,
                onError: fail,
                onHttpException: () => {
                    fail();

                    return false;
                },
                onNetworkError: () => {
                    fail();

                    return false;
                },
                onFinish: () => {
                    if (sequence === sequenceRef.current) {
                        pendingRef.current = false;
                        setPending(false);
                    }
                },
            },
        );
    }, []);

    // A background refresh started before a filter change answers the old filters.
    useEffect(() => {
        if (checkedRef.current === operators) {
            return;
        }

        checkedRef.current = operators;
        const current = queryRef.current;

        if (!operators || answersQuery(operators, current)) {
            askedAgainRef.current = null;

            return;
        }

        const key = rosterQueryKey(current);

        if (!pendingRef.current && askedAgainRef.current !== key) {
            askedAgainRef.current = key;
            load(current);
        }
    }, [load, operators]);

    useEffect(() => () => window.clearTimeout(timerRef.current), []);

    /** Applies a change on page one, with whatever is typed in the search box. */
    const update = (change: Partial<RosterQuery>) =>
        load({
            ...queryRef.current,
            search: cleanSearch(searchDraft),
            page: 1,
            ...change,
        });

    const changeSearch = (value: string) => {
        setSearchDraft(value);
        window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => {
            const search = cleanSearch(value);

            if (search !== queryRef.current.search) {
                load({ ...queryRef.current, search, page: 1 });
            }
        }, SEARCH_DELAY_MS);
    };

    return {
        query,
        /** The list to show: the answer to the filters, else the last one. */
        roster: fresh ?? kept,
        searchDraft,
        pending,
        failed,
        changeSearch,
        update,
        setPage: (page: number) => update({ page }),
        clear: () => {
            setSearchDraft('');
            load({ ...queryRef.current, search: '', state: 'all', page: 1 });
        },
        retry: () => load(queryRef.current),
    };
}

export type OperatorRosterState = ReturnType<typeof useOperatorRoster>;
