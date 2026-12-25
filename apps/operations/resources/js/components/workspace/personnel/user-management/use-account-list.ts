import { useCallback, useEffect, useState } from 'react';
import { accountQuery, requestJson } from './account-helpers';
import type { AccountIndexResponse, AccountPaginator } from './account-types';

export function useAccountList(search: string, role: string, status: string) {
    const [result, setResult] = useState<AccountPaginator | null>(null);
    const [activeSystemAdministrators, setActiveSystemAdministrators] =
        useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [page, setPage] = useState(1);
    const [reloadKey, setReloadKey] = useState(0);

    const refresh = useCallback(() => {
        setReloadKey((current) => current + 1);
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        let active = true;
        const delay = search.trim() ? 250 : 0;

        const timer = window.setTimeout(() => {
            setLoading(true);
            setError(null);

            void requestJson<AccountIndexResponse>(
                accountQuery(search, role, status, page),
                'GET',
                undefined,
                controller.signal,
            )
                .then((response) => {
                    if (!active) {
                        return;
                    }

                    setResult(response.data);
                    setActiveSystemAdministrators(
                        response.active_system_administrators,
                    );
                    setError(null);
                })
                .catch((requestError: unknown) => {
                    if (!active || controller.signal.aborted) {
                        return;
                    }

                    setError(
                        requestError instanceof Error
                            ? requestError.message
                            : 'The account list could not be loaded.',
                    );
                })
                .finally(() => {
                    if (active) {
                        setLoading(false);
                    }
                });
        }, delay);

        return () => {
            active = false;
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [page, reloadKey, role, search, status]);

    return {
        result,
        activeSystemAdministrators,
        loading,
        error,
        page,
        setPage,
        refresh,
    };
}
