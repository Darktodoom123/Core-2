import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { isSosVisitUnderWay } from '@/lib/sos-visit';

const FOCUSABLE_SELECTOR =
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Elements that own their own keyboard handling (a nested dialog or open menu). */
const NESTED_OVERLAY_SELECTOR = '[role="dialog"], [role="menu"], dialog[open]';

export interface UseFocusTrapOptions {
    /** Element that receives focus back on close; defaults to whatever had focus on open. */
    returnFocusTo?: HTMLElement | null;
    /** Element to focus first; otherwise `[autofocus]`/`[data-autofocus]`, then the first focusable. */
    initialFocusRef?: RefObject<HTMLElement | null>;
    /** Focusables matching this selector are skipped when choosing initial focus. */
    skipInitialSelector?: string;
    /** When given, Tab is only trapped while this returns true (the top overlay layer). */
    isActive?: () => boolean;
}

/*
 * The element focused before the current one. A dialog whose button uses
 * `autoFocus` takes focus while it mounts, before any effect runs, so reading
 * `document.activeElement` on open would record the dialog's own button as
 * the opener and focus would be lost on close.
 */
let currentFocus: HTMLElement | null = null;
let priorFocus: HTMLElement | null = null;

if (typeof document !== 'undefined') {
    document.addEventListener(
        'focusin',
        (event) => {
            if (
                event.target instanceof HTMLElement &&
                event.target !== currentFocus
            ) {
                priorFocus = currentFocus;
                currentFocus = event.target;
            }
        },
        true,
    );
}

function openerOutside(container: HTMLElement | null): HTMLElement | null {
    const active =
        document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;

    if (!container || !active || !container.contains(active)) {
        return active;
    }

    return priorFocus && !container.contains(priorFocus) ? priorFocus : null;
}

export function focusableWithin(container: HTMLElement | null): HTMLElement[] {
    return Array.from(
        container?.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR) ?? [],
    );
}

/**
 * True when `target` sits inside a nested dialog or menu rendered within
 * `container`, so the outer overlay should let that inner layer handle the key.
 */
export function isInsideNestedOverlay(
    container: HTMLElement | null,
    target: EventTarget | null,
): boolean {
    if (!container || !(target instanceof Element)) {
        return false;
    }

    const owner = target.closest(NESTED_OVERLAY_SELECTOR);

    return owner !== null && owner !== container && container.contains(owner);
}

function focusMainFallback(): void {
    document
        .querySelector<HTMLElement>('main[tabindex="-1"]')
        ?.focus({ preventScroll: true });
}

/**
 * Moves focus into `containerRef` while `active`, keeps Tab and Shift+Tab inside
 * it, and returns focus on deactivation — to the trigger when it still exists,
 * otherwise to the page's `main[tabindex="-1"]` region, never `<body>`.
 */
export function useFocusTrap(
    containerRef: RefObject<HTMLElement | null>,
    active: boolean,
    options: UseFocusTrapOptions = {},
): void {
    const { returnFocusTo, initialFocusRef, skipInitialSelector, isActive } =
        options;
    const previouslyFocusedRef = useRef<HTMLElement | null>(null);
    const isActiveRef = useRef(isActive);

    useEffect(() => {
        isActiveRef.current = isActive;
    }, [isActive]);

    useEffect(() => {
        if (!active) {
            return;
        }

        const container = containerRef.current;
        previouslyFocusedRef.current =
            returnFocusTo ?? openerOutside(container);

        const isSkipped = (el: Element) =>
            skipInitialSelector ? el.matches(skipInitialSelector) : false;
        const focusable = focusableWithin(container);
        const activeInside =
            container &&
            document.activeElement instanceof HTMLElement &&
            container.contains(document.activeElement) &&
            document.activeElement !== container &&
            !isSkipped(document.activeElement)
                ? document.activeElement
                : null;
        const initialFocus =
            activeInside ??
            initialFocusRef?.current ??
            focusable.find(
                (el) =>
                    !isSkipped(el) &&
                    ((el as HTMLButtonElement | HTMLInputElement).autofocus ||
                        el.hasAttribute('autofocus') ||
                        el.hasAttribute('data-autofocus')),
            ) ??
            Array.from(
                container?.querySelectorAll<HTMLElement>(
                    '[autofocus], [data-autofocus]',
                ) ?? [],
            ).find((el) => !isSkipped(el)) ??
            focusable.find((el) => !isSkipped(el)) ??
            focusable[0] ??
            container;
        initialFocus?.focus({ preventScroll: true });

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Tab' || !container) {
                return;
            }

            // Another overlay opened above this one owns the keyboard.
            if (isActiveRef.current && !isActiveRef.current()) {
                return;
            }

            // A dialog or menu opened inside this container traps its own focus.
            if (isInsideNestedOverlay(container, document.activeElement)) {
                return;
            }

            const items = focusableWithin(container);
            const first = items[0];
            const last = items.at(-1);

            if (!first || !last) {
                event.preventDefault();
                container.focus({ preventScroll: true });

                return;
            }

            const outside = !container.contains(document.activeElement);

            if (
                event.shiftKey &&
                (document.activeElement === first || outside)
            ) {
                event.preventDefault();
                last.focus({ preventScroll: true });
            } else if (
                !event.shiftKey &&
                (document.activeElement === last || outside)
            ) {
                event.preventDefault();
                first.focus({ preventScroll: true });
            }
        };

        window.addEventListener('keydown', handleKeyDown);

        return () => {
            window.removeEventListener('keydown', handleKeyDown);

            // On the way to an SOS the page takes focus, not the old trigger.
            const previouslyFocused = isSosVisitUnderWay()
                ? null
                : previouslyFocusedRef.current;
            previouslyFocusedRef.current = null;

            if (previouslyFocused?.isConnected) {
                previouslyFocused.focus({ preventScroll: true });
            } else {
                focusMainFallback();
            }

            // Re-run after the closing render: the trigger may only become
            // focusable again once background `inert` is lifted.
            window.requestAnimationFrame?.(() => {
                // A dialog that replaced this one has the focus by now; leave it there.
                const next = document.activeElement?.closest('[role="dialog"]');

                if (
                    next &&
                    next !== container?.closest('[role="dialog"]') &&
                    !(previouslyFocused && next.contains(previouslyFocused))
                ) {
                    return;
                }

                if (previouslyFocused?.isConnected) {
                    previouslyFocused.focus({ preventScroll: true });
                } else if (
                    document.activeElement === document.body ||
                    document.activeElement === null
                ) {
                    focusMainFallback();
                }
            });
        };
    }, [
        active,
        containerRef,
        initialFocusRef,
        returnFocusTo,
        skipInitialSelector,
    ]);
}
