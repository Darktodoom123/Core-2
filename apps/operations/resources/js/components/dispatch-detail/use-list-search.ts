import { useCallback, useEffect, useRef, useState } from 'react';
import { useKeptDraft } from '@/hooks/use-kept-draft';
import type { CandidatePageViewModel } from '@/types/workspace';
import type { ResourceTab } from './resource-picker.helpers';
import type { ReviewCandidates } from './use-assignment-draft';
import { candidateFilterKey, useCandidateSearch } from './use-candidate-search';
import type { CandidateFilters } from './use-candidate-search';
import { useReapplyAfterRefresh } from './use-reapply-after-refresh';

/**
 * A list is taken off the page while it is loaded anew, so with a `draftKey`
 * the filters are kept outside it.
 */
function useListFilters(draftKey: string | undefined, initialType: string) {
    const initial: CandidateFilters = {
        type: initialType,
        search: '',
        page: 1,
        eligibleOnly: false,
    };
    const local = useState(initial);
    const kept = useKeptDraft(draftKey ?? 'filters-not-kept', initial);
    const [filters, setFilters] = draftKey ? kept : local;
    /** Any change of filter starts again at the first page. */
    const change = (patch: Partial<CandidateFilters>) =>
        setFilters({ ...filters, page: 1, ...patch });

    return [filters, change] as const;
}

function isFiltered({ type, search, page, eligibleOnly }: CandidateFilters) {
    return type !== 'all' || search.trim() !== '' || page > 1 || eligibleOnly;
}

/** The filters of one list on the assign view and the search that follows them. */
export function useListSearch<T>({
    resource,
    draftKey,
    initialType,
    candidates,
    page,
    onFreshList,
}: {
    resource: ResourceTab;
    draftKey?: string;
    initialType: string;
    candidates: T[];
    page?: CandidatePageViewModel<T>;
    onFreshList?: ReviewCandidates<T>;
}) {
    const [filters, change] = useListFilters(draftKey, initialType);
    const { loading, failed, answeredKey, load, cancel } =
        useCandidateSearch(resource);
    const search = useCallback(() => load(filters), [filters, load]);
    const needsFreshList = useRef(onFreshList !== undefined);
    const initialLoad = useRef(true);

    useReapplyAfterRefresh(resource, () => {
        if (isFiltered(filters)) {
            load(filters);
        }
    });

    useEffect(() => {
        if (
            !onFreshList ||
            !needsFreshList.current ||
            answeredKey !== candidateFilterKey(filters)
        ) {
            return;
        }

        needsFreshList.current = false;
        const isWholeList =
            !filters.search.trim() &&
            !filters.eligibleOnly &&
            page?.pagination.last_page === 1;
        onFreshList(candidates, isWholeList ? filters.type : null);
    }, [answeredKey, candidates, filters, onFreshList, page]);

    useEffect(() => {
        if (initialLoad.current) {
            initialLoad.current = false;

            // The page on hand holds everyone.
            if (!isFiltered(filters) && !needsFreshList.current) {
                return;
            }
        }

        const timeout = window.setTimeout(search, 275);

        return () => {
            window.clearTimeout(timeout);
            cancel();
        };
    }, [cancel, filters, search]);

    return { filters, change, loading, failed, search };
}
