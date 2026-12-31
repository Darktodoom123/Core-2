import { router } from '@inertiajs/react';
import { useCallback, useRef, useState } from 'react';
import type { ResourceTab } from './resource-picker.helpers';

export const CANDIDATES_PER_PAGE = 25;

/** The longest search the server accepts. */
export const CANDIDATE_SEARCH_MAX = 80;

export interface CandidateFilters {
    type: string;
    search: string;
    page: number;
    eligibleOnly: boolean;
}

/** Errors about the search itself; others stay on the page from an earlier save. */
const FILTER_FIELDS = [
    'resource',
    'type',
    'search',
    'page',
    'per_page',
    'eligible_only',
];

function candidateProp(resource: ResourceTab): string {
    return resource === 'personnel'
        ? 'personnel_candidates'
        : 'asset_candidates';
}

export function candidateFilterKey(filters: CandidateFilters): string {
    return JSON.stringify([
        filters.type,
        filters.search.trim(),
        filters.page,
        filters.eligibleOnly,
    ]);
}

/**
 * Asks the server for one page of people or units. Only the latest question
 * counts, and one that could not be answered is said, never shown as a result.
 */
export function useCandidateSearch(resource: ResourceTab) {
    const [loading, setLoading] = useState(false);
    const [failed, setFailed] = useState(false);
    const [answeredKey, setAnsweredKey] = useState<string | null>(null);
    const current = useRef<{ id: number; cancel: (() => void) | null }>({
        id: 0,
        cancel: null,
    });

    const cancel = useCallback(() => {
        const { id, cancel: cancelVisit } = current.current;
        current.current = { id: id + 1, cancel: null };
        cancelVisit?.();
    }, []);

    /** Puts the plain first page back for the next reader, after this one has gone. */
    const restore = useCallback(() => {
        cancel();
        router.reload({
            only: [candidateProp(resource)],
            data: { resource, page: 1, per_page: CANDIDATES_PER_PAGE },
            preserveUrl: true,
            preserveErrors: true,
        });
    }, [cancel, resource]);

    const load = useCallback(
        (filters: CandidateFilters) => {
            cancel();
            const { id } = current.current;
            const isLatest = () => current.current.id === id;
            const settle = (hasFailed: boolean) => {
                if (isLatest()) {
                    setFailed(hasFailed);
                    setAnsweredKey(
                        hasFailed ? null : candidateFilterKey(filters),
                    );
                }
            };

            setLoading(true);
            router.reload({
                only: [candidateProp(resource)],
                data: {
                    resource,
                    type: filters.type === 'all' ? undefined : filters.type,
                    search: filters.search.trim() || undefined,
                    page: filters.page,
                    per_page: CANDIDATES_PER_PAGE,
                    eligible_only: filters.eligibleOnly,
                },
                preserveUrl: true,
                preserveErrors: true,
                onCancelToken: ({ cancel: cancelVisit }) => {
                    if (isLatest()) {
                        current.current = { id, cancel: cancelVisit };
                    }
                },
                onSuccess: () => settle(false),
                onError: (errors) =>
                    settle(FILTER_FIELDS.some((field) => field in errors)),
                onHttpException: () => {
                    settle(true);

                    return false;
                },
                onNetworkError: () => {
                    settle(true);

                    return false;
                },
                onFinish: () => {
                    if (isLatest()) {
                        current.current = { id, cancel: null };
                        setLoading(false);
                    }
                },
            });
        },
        [cancel, resource],
    );

    return { loading, failed, answeredKey, load, cancel, restore };
}
