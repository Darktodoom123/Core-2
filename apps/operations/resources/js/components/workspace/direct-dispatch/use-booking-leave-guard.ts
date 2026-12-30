import { router } from '@inertiajs/react';
import { useEffect } from 'react';
import type { RefObject } from 'react';
import { useHeldVisit } from '@/lib/use-held-visit';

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
}) {
    const { isAsking, hold, isReplaying, stay, leave } = useHeldVisit();

    useEffect(() => {
        const removeInertiaListener = router.on('before', (event) => {
            if (
                !isDirty ||
                isReplaying() ||
                submittingRef.current ||
                !losesMemory(event.detail.visit.url)
            ) {
                return;
            }

            hold(event);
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
    }, [hold, isDirty, isReplaying, message, submittingRef]);

    return {
        isAsking,
        stay,
        discardAndLeave: () => {
            onDiscard();
            leave();
        },
    };
}
