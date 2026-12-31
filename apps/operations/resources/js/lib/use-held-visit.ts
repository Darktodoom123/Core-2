import type { PendingVisit } from '@inertiajs/core';
import { router } from '@inertiajs/react';
import { useCallback, useRef, useState } from 'react';

interface BeforeVisitEvent {
    preventDefault: () => void;
    detail: { visit: PendingVisit };
}

/**
 * A visit that would lose unsaved work waits here while the app asks. Saying
 * yes sends the very same visit again, with its method, data and callbacks.
 */
export function useHeldVisit() {
    const [held, setHeld] = useState<PendingVisit | null>(null);
    const isReplayingRef = useRef(false);

    const hold = useCallback((event: BeforeVisitEvent) => {
        event.preventDefault();
        setHeld(event.detail.visit);
    }, []);
    const isReplaying = useCallback(() => isReplayingRef.current, []);
    const stay = useCallback(() => setHeld(null), []);
    const leave = useCallback(() => {
        if (!held) {
            return;
        }

        setHeld(null);
        // The guards see this visit again, synchronously, and let it through.
        isReplayingRef.current = true;
        router.visit(held.url, held);
        isReplayingRef.current = false;
    }, [held]);

    return { isAsking: held !== null, hold, isReplaying, stay, leave };
}
