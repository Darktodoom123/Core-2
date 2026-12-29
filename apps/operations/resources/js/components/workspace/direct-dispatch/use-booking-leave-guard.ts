import { router } from '@inertiajs/react';
import { useEffect } from 'react';
import type { RefObject } from 'react';

/** The unfinished booking lives in memory: only these visits lose it. */
function losesMemory(url: URL): boolean {
    return (
        url.origin !== window.location.origin ||
        /\/logout\/?$/.test(url.pathname)
    );
}

export function useBookingLeaveGuard({
    isDirty,
    submittingRef,
    message,
    onDiscard,
}: {
    isDirty: boolean;
    submittingRef: RefObject<boolean>;
    message: string;
    onDiscard: () => void;
}): void {
    useEffect(() => {
        const removeInertiaListener = router.on('before', (event) => {
            if (
                !isDirty ||
                submittingRef.current ||
                !losesMemory(event.detail.visit.url)
            ) {
                return;
            }

            if (!window.confirm(message)) {
                event.preventDefault();

                return;
            }

            onDiscard();
        });

        const handleBeforeUnload = (event: BeforeUnloadEvent) => {
            if (!isDirty) {
                return;
            }

            event.preventDefault();
            event.returnValue = message;
        };

        window.addEventListener('beforeunload', handleBeforeUnload);

        return () => {
            removeInertiaListener();
            window.removeEventListener('beforeunload', handleBeforeUnload);
        };
    }, [isDirty, message, onDiscard, submittingRef]);
}
