import { useEffect, useState } from 'react';

export interface ExportEstimate {
    rows: number | null;
    message: { csv: string | null; pdf: string | null };
    date_basis: string;
}

interface Answer {
    url: string;
    estimate: ExportEstimate | null;
    problem: string | null;
    forbidden?: boolean;
}

const UNCHECKED = 'Could not check the size. You can still ask for the file.';

async function fetchEstimate(url: string, signal: AbortSignal) {
    const response = await fetch(url, {
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
        signal,
    });
    const body = await response.json().catch(() => null);

    if (response.status === 403) {
        return {
            estimate: null,
            problem: 'You may not export this report.',
            forbidden: true,
        };
    }

    if (response.status === 422) {
        return { estimate: null, problem: String(body?.message ?? UNCHECKED) };
    }

    return response.ok && body?.date_basis
        ? { estimate: body as ExportEstimate, problem: null }
        : { estimate: null, problem: UNCHECKED };
}

/** How big the file would be, asked again whenever the choice changes. */
export function useExportEstimate(url: string | null) {
    const [answer, setAnswer] = useState<Answer | null>(null);

    useEffect(() => {
        if (url === null) {
            return;
        }

        const controller = new AbortController();
        const timer = window.setTimeout(() => {
            fetchEstimate(url, controller.signal)
                .catch((): Omit<Answer, 'url'> => ({
                    estimate: null,
                    problem: UNCHECKED,
                }))
                .then((result) => {
                    if (!controller.signal.aborted) {
                        setAnswer({ url, ...result });
                    }
                });
        }, 200);

        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [url]);

    const current = url !== null && answer?.url === url ? answer : null;

    return {
        checking: url !== null && current === null,
        estimate: current?.estimate ?? null,
        problem: current?.problem ?? null,
        forbidden: Boolean(current?.forbidden),
    };
}
