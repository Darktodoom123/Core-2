import { useEffect, useState } from 'react';

export type ReportFailure = 'error' | 'forbidden';

interface Settled<T> {
    request: string;
    data: T | null;
    failure: ReportFailure | null;
}

async function fetchReport<T>(
    url: string,
    signal: AbortSignal,
): Promise<T | 'forbidden'> {
    const response = await fetch(url, {
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
        signal,
    });

    if (response.status === 403) {
        return 'forbidden';
    }

    if (!response.ok) {
        throw new Error(`Report request failed with ${response.status}`);
    }

    const payload = (await response.json()) as { data: T };

    return payload.data;
}

/**
 * One report from the server. Figures of another address are never shown, and
 * an answer that arrives after the person moved on is dropped.
 */
export function useReportData<T>(url: string) {
    const [attempt, setAttempt] = useState(0);
    const [settled, setSettled] = useState<Settled<T> | null>(null);
    const request = `${url}#${attempt}`;

    useEffect(() => {
        const controller = new AbortController();
        const settle = (data: T | null, failure: ReportFailure | null) => {
            if (!controller.signal.aborted) {
                setSettled({ request, data, failure });
            }
        };

        fetchReport<T>(url, controller.signal).then(
            (result) =>
                result === 'forbidden'
                    ? settle(null, 'forbidden')
                    : settle(result as T, null),
            () => settle(null, 'error'),
        );

        return () => controller.abort();
    }, [url, request]);

    const current = settled?.request === request ? settled : null;

    return {
        data: current?.data ?? null,
        failure: current?.failure ?? null,
        loading: current === null,
        reload: () => setAttempt((count) => count + 1),
    };
}
