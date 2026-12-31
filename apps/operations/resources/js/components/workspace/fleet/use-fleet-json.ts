import { useEffect, useState } from 'react';

export type FleetJson<T> =
    | { status: 'loading' }
    | { status: 'error'; httpStatus: number | null; retry: () => void }
    | { status: 'ready'; data: T };

type Answer<T> = { url: string } & (
    { failed: true; httpStatus: number | null } | { failed: false; data: T }
);

/**
 * Reads one JSON answer for the open unit or view. An answer is only ever
 * shown for the URL that asked for it, so a slow reply about the previous
 * unit is dropped. Change `refreshKey` to ask again for the same URL.
 */
export function useFleetJson<T>(
    url: string,
    isValid: (body: unknown) => body is T,
    refreshKey: string = '',
): FleetJson<T> {
    const [answer, setAnswer] = useState<Answer<T> | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        const controller = new AbortController();

        const load = async (): Promise<Answer<T>> => {
            try {
                const response = await fetch(url, {
                    headers: { Accept: 'application/json' },
                    credentials: 'same-origin',
                    signal: controller.signal,
                });
                // A refusal may come without a JSON body; its status still counts.
                const body: unknown = await response.json().catch(() => null);

                return response.ok && isValid(body)
                    ? { url, failed: false, data: body }
                    : { url, failed: true, httpStatus: response.status };
            } catch {
                return { url, failed: true, httpStatus: null };
            }
        };

        void load().then((next) => {
            if (!controller.signal.aborted) {
                setAnswer(next);
            }
        });

        return () => controller.abort();
    }, [url, isValid, refreshKey, attempt]);

    if (answer === null || answer.url !== url) {
        return { status: 'loading' };
    }

    if (answer.failed) {
        return {
            status: 'error',
            httpStatus: answer.httpStatus,
            retry: () => {
                setAnswer(null);
                setAttempt((count) => count + 1);
            },
        };
    }

    return { status: 'ready', data: answer.data };
}
