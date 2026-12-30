import { usePage } from '@inertiajs/react';
import { useEffect } from 'react';
import type { WorkspaceFlash } from '@/types/workspace';

const STORE = 'core2.flash-shown';
const KEPT = 50;

function read(): string[] {
    try {
        const ids: unknown = JSON.parse(sessionStorage.getItem(STORE) ?? '[]');

        return Array.isArray(ids) ? ids.map(String) : [];
    } catch {
        return [];
    }
}

const shown = new Set<string>(read());
/** Said already: by an earlier document, or before Back or Forward. */
const spent = new Set<string>(shown);

function remember(id: string): void {
    shown.add(id);

    try {
        sessionStorage.setItem(STORE, JSON.stringify([...shown].slice(-KEPT)));
    } catch {
        // Without storage the message is still said once per document.
    }
}

window.addEventListener('popstate', (event) => {
    // A link within the page has no state: its message is still in front.
    if (event.state !== null) {
        shown.forEach((id) => spent.add(id));
    }
});

/** The page's message, or none when the browser's history hands an old one back. */
export function useFlash(): WorkspaceFlash | null {
    const flash =
        (usePage().props as { flash?: WorkspaceFlash | null }).flash ?? null;
    const id = flash?.id;

    useEffect(() => {
        if (id && !spent.has(id)) {
            remember(id);
        }
    }, [id]);

    return id && spent.has(id) ? null : flash;
}
