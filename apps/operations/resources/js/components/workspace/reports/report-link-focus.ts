import type { MouseEvent } from 'react';

/*
 * A link to a report replaces the page that held it, and with it the focus. The
 * report it opens takes the focus on its heading.
 */
let asked: string | null = null;

/** For `onClick` of a link to a report; a new tab keeps its own focus. */
export function followReportLink(href: string) {
    return (event: MouseEvent) => {
        if (
            event.button === 0 &&
            !event.metaKey &&
            !event.ctrlKey &&
            !event.shiftKey
        ) {
            asked = href;
        }
    };
}

/** The link followed, once. */
export function takeReportLink(): string | null {
    const href = asked;
    asked = null;

    return href;
}
