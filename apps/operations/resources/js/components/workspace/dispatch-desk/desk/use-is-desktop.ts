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

/** Resource coverage is a desktop view; a phone gets the list instead. */
export function useIsDesktop(): boolean {
    return useSyncExternalStore(
        subscribeToDesktop,
        () =>
            typeof window.matchMedia !== 'function' ||
            window.matchMedia(DESKTOP_QUERY).matches,
        () => true,
    );
}
