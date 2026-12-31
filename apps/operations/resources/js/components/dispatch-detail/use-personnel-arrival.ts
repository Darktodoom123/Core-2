import { router } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';
import type { PersonnelPrefillViewModel } from '@/types/workspace-planning';

/**
 * The person "Assign to a job" sent, taken once. They are then removed from the
 * address and the page, so a refresh or Back cannot tick them again.
 */
export function usePersonnelArrival(
    prefill: PersonnelPrefillViewModel | null | undefined,
    /** Changing the address earlier cancels the lists the page is still loading. */
    listsLoaded: boolean,
) {
    const [arrival] = useState(() => prefill ?? null);
    const taken = useRef(false);

    useEffect(() => {
        if (arrival === null || taken.current || !listsLoaded) {
            return;
        }

        taken.current = true;
        const url = new URL(window.location.href);
        url.searchParams.delete('personnel');
        url.searchParams.delete('assignment_type');
        router.replace?.({
            url: `${url.pathname}${url.search}${url.hash}`,
            props: (current) => ({ ...current, personnel_prefill: null }),
            preserveState: true,
            preserveScroll: true,
            preserveFlash: true,
        });
    }, [arrival, listsLoaded]);

    return arrival;
}
