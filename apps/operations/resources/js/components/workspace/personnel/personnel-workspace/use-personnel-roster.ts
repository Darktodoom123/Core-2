import { useCallback, useEffect, useState } from 'react';
import { requestJson } from '@/components/workspace/personnel/user-management/account-helpers';
import type {
    CredentialStatusFilter,
    PersonnelRoster,
} from './personnel-credential-types';

const SEARCH_DELAY_MS = 250;

/**
 * One page of the credentials table from the server, which searches and counts
 * over everyone. `changed` is the page's own user list: a new one means a
 * credential or profile was saved, so the page is read again.
 */
export function usePersonnelRoster(changed: unknown) {
    const [searchQuery, setSearch] = useState('');
    const [statusFilter, setStatus] = useState<CredentialStatusFilter>('all');
    const [page, setPage] = useState(1);
    const [roster, setRoster] = useState<PersonnelRoster | null>(null);
    const [answeredFor, setAnsweredFor] = useState('');
    const [rosterLoading, setLoading] = useState(true);
    const [rosterError, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);

    const setSearchQuery = useCallback((value: string) => {
        setSearch(value);
        setPage(1);
    }, []);
    const setStatusFilter = useCallback((value: CredentialStatusFilter) => {
        setStatus(value);
        setPage(1);
    }, []);
    const retryRoster = useCallback(() => setAttempt((count) => count + 1), []);

    const question = `${statusFilter}:${searchQuery.trim()}`;

    useEffect(() => {
        const controller = new AbortController();
        const timer = window.setTimeout(
            () => {
                setLoading(true);
                const query = new URLSearchParams({
                    search: searchQuery.trim(),
                    status: statusFilter,
                    page: String(page),
                });

                requestJson<PersonnelRoster>(
                    `/operations/personnel-credentials?${query}`,
                    'GET',
                    undefined,
                    controller.signal,
                )
                    .then((response) => {
                        if (!controller.signal.aborted) {
                            setRoster(response);
                            setAnsweredFor(question);
                            setError(null);
                            setLoading(false);
                        }
                    })
                    .catch(() => {
                        if (!controller.signal.aborted) {
                            setError('Credentials could not be loaded.');
                            setLoading(false);
                        }
                    });
            },
            searchQuery.trim() ? SEARCH_DELAY_MS : 0,
        );

        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [searchQuery, statusFilter, question, page, attempt, changed]);

    return {
        searchQuery,
        setSearchQuery,
        statusFilter,
        setStatusFilter,
        setPage,
        roster,
        /** The rows still belong to an earlier search or filter. */
        rosterOutdated: answeredFor !== question,
        rosterLoading,
        rosterError,
        retryRoster,
    };
}
