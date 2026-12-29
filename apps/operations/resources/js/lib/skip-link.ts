import type { MouseEvent } from 'react';

/**
 * Follows a skip link without writing its target to the address. Pages such as
 * a dispatch keep their open view in the hash, so the plain link would close it.
 */
export function followSkipLink(event: MouseEvent<HTMLAnchorElement>): void {
    const target = document.getElementById(
        event.currentTarget.hash.replace('#', ''),
    );

    if (!target) {
        return;
    }

    event.preventDefault();
    target.focus();
    target.scrollIntoView?.({ block: 'nearest' });
}
