import { useSyncExternalStore } from 'react';

const DESKTOP_QUERY = '(min-width: 1024px)';

function subscribeToDesktop(onChange: () => void): () => void {
    if (typeof window.matchMedia !== 'function') {
        return () => {};
    }

    const query = window.matchMedia(DESKTOP_QUERY);
    query.addEventListener('change', onChange);

    return () => query.removeEventListener('change', onChange);
}

/** Calendar and coverage are desktop views; phones always get the list. */
export function useIsDesktop(): boolean {
    return useSyncExternalStore(
        subscribeToDesktop,
        () =>
            typeof window.matchMedia !== 'function' ||
            window.matchMedia(DESKTOP_QUERY).matches,
        () => true,
    );
}
