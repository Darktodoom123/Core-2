import { useEffect, useState } from 'react';
import { localDateTimeToIso } from '@/lib/date-utils';
import type { DispatchAvailabilityViewModel } from '@/types/workspace';

const DEBOUNCE_MS = 400;
const DAY_MS = 86_400_000;
/** The longest window the server answers for. */
export const AVAILABILITY_MAX_DAYS = 31;

export type AvailabilityState =
    | { status: 'no_window' | 'wrong_order' | 'too_long' | 'loading' }
    | { status: 'error'; retry: () => void }
    | { status: 'ready'; data: DispatchAvailabilityViewModel };

type Answer = { key: string } & (
    | { data: DispatchAvailabilityViewModel; failed: false }
    | { data: null; failed: true }
);

function isAvailability(
    payload: unknown,
): payload is { data: DispatchAvailabilityViewModel } {
    const data = (payload as { data?: Partial<DispatchAvailabilityViewModel> })
        ?.data;

    return (
        typeof data?.personnel === 'object' &&
        data.personnel !== null &&
        typeof data.assets === 'object' &&
        data.assets !== null
    );
}

function windowProblem(
    start: string,
    end: string,
): 'no_window' | 'wrong_order' | 'too_long' | null {
    const length = Date.parse(end) - Date.parse(start);

    if (Number.isNaN(length)) {
        return 'no_window';
    }

    if (length <= 0) {
        return 'wrong_order';
    }

    return length > AVAILABILITY_MAX_DAYS * DAY_MS ? 'too_long' : null;
}

/**
 * Who and what is free in a time window (contract: GET dispatch-availability).
 * It only informs: it reserves nothing and the form never waits for it. Waits
 * for the typing to stop, and an answer to an older window is never shown.
 */
export function useDispatchAvailability({
    start,
    end,
    enabled = true,
    excludeJobId,
}: {
    /** Local "YYYY-MM-DDTHH:mm", as the date pickers give it. */
    start: string;
    end: string;
    enabled?: boolean;
    /** The dispatch being moved: its own crew and units count as free. */
    excludeJobId?: number;
}): AvailabilityState {
    const problem = windowProblem(start, end);
    const key =
        enabled && problem === null
            ? new URLSearchParams({
                  starts_at: localDateTimeToIso(start),
                  ends_at: localDateTimeToIso(end),
                  ...(excludeJobId === undefined
                      ? {}
                      : { exclude_job: String(excludeJobId) }),
              }).toString()
            : null;
    const [answer, setAnswer] = useState<Answer | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        if (key === null) {
            return;
        }

        const controller = new AbortController();
        const timer = window.setTimeout(async () => {
            try {
                const response = await fetch(
                    `/operations/dispatch-availability?${key}`,
                    {
                        credentials: 'same-origin',
                        headers: { Accept: 'application/json' },
                        signal: controller.signal,
                    },
                );

                if (!response.ok) {
                    throw new Error(`Availability failed (${response.status})`);
                }

                const payload: unknown = await response.json();

                if (!isAvailability(payload)) {
                    throw new Error('Unexpected availability response');
                }

                if (!controller.signal.aborted) {
                    setAnswer({ key, data: payload.data, failed: false });
                }
            } catch {
                if (!controller.signal.aborted) {
                    setAnswer({ key, data: null, failed: true });
                }
            }
        }, DEBOUNCE_MS);

        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [attempt, key]);

    if (problem !== null) {
        return { status: problem };
    }

    if (answer === null || answer.key !== key) {
        return { status: 'loading' };
    }

    if (answer.failed) {
        return {
            status: 'error',
            retry: () => {
                setAnswer(null);
                setAttempt((current) => current + 1);
            },
        };
    }

    return { status: 'ready', data: answer.data };
}
