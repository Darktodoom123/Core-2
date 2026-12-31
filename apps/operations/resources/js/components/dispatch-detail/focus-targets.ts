import type { NextAction } from './next-action';

/**
 * Focuses the job page's main action. It is rendered once for wide screens and
 * once for the phone bar; a hidden one refuses focus, so the next is tried.
 */
export function focusPrimaryAction(kind?: NextAction['kind']): void {
    const selector = kind
        ? `[data-primary-action="${kind}"]`
        : '[data-primary-action]';

    for (const button of document.querySelectorAll<HTMLElement>(selector)) {
        button.focus();

        if (document.activeElement === button) {
            return;
        }
    }
}

/** Focuses the heading of a card, so reading carries on from there. */
export function focusCardHeading(cardId: string): void {
    const heading = document.querySelector<HTMLElement>(`#${cardId} h2`);

    if (heading) {
        heading.tabIndex = -1;
        heading.focus();
        heading.scrollIntoView?.({ block: 'nearest' });
    }
}

export const EQUIPMENT_SEARCH_ID = 'equipment-candidates-search';

/** Past the rest of the people, to where equipment is searched. */
export function focusEquipmentSearch(): void {
    document.getElementById(EQUIPMENT_SEARCH_ID)?.focus();
}
