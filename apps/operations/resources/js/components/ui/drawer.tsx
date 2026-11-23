import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef } from 'react';
import type { ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { isInsideNestedOverlay, useFocusTrap } from '@/hooks/use-focus-trap';
import { useOverlayLayer } from '@/hooks/use-overlay-stack';
import { cn } from '@/lib/utils';

export type DrawerWidth = 'default' | 'wide' | 'full';

export interface DrawerProps {
    open: boolean;
    onClose: () => void;
    /** Id of the drawer's visible heading. Give this or `aria-label`. */
    'aria-labelledby'?: string;
    'aria-label'?: string;
    'aria-describedby'?: string;
    /** `default` 26rem, `wide` 32rem, `full` the whole width (phones). */
    width?: DrawerWidth;
    returnFocusTo?: HTMLElement | null;
    initialFocusRef?: RefObject<HTMLElement | null>;
    closeOnScrim?: boolean;
    className?: string;
    children: ReactNode;
}

/**
 * Regions made inert while a modal drawer is open. The SOS strip, its skip
 * link and the toast region live outside them, so they stay reachable.
 */
const INERT_TARGETS = ['#workspace-navigation', '#workspace-content'];

const inertHolds = new WeakMap<Element, number>();

function holdInert(element: Element): void {
    const holds = (inertHolds.get(element) ?? 0) + 1;
    inertHolds.set(element, holds);
    if (holds === 1) {
        element.setAttribute('inert', '');
    }
}

function releaseInert(element: Element): void {
    const holds = (inertHolds.get(element) ?? 1) - 1;
    if (holds <= 0) {
        inertHolds.delete(element);
        element.removeAttribute('inert');
    } else {
        inertHolds.set(element, holds);
    }
}

const widthClasses: Record<DrawerWidth, string> = {
    default: 'w-[min(var(--drawer-w),100%)] rounded-l-2xl',
    wide: 'w-[min(var(--drawer-w-wide),100%)] rounded-l-2xl',
    full: 'w-full',
};

/**
 * Modal slide-over drawer. It is a non-native `role="dialog"` on purpose: a
 * native `showModal()` would make the SOS strip inert, and SOS must stay
 * reachable. So this does by hand what a modal dialog does natively — inert
 * background, focus moved in and trapped, Escape, and focus returned on close.
 * Rendered into `document.body` so the inert page does not contain it.
 */
export function Drawer({
    open,
    onClose,
    'aria-labelledby': labelledBy,
    'aria-label': label,
    'aria-describedby': describedBy,
    width = 'default',
    returnFocusTo,
    initialFocusRef,
    closeOnScrim = true,
    className,
    children,
}: DrawerProps) {
    const prefersReducedMotion = useReducedMotion() ?? false;
    const panelRef = useRef<HTMLDivElement>(null);
    const onCloseRef = useRef(onClose);

    useEffect(() => {
        onCloseRef.current = onClose;
    }, [onClose]);

    // Declared before the focus trap so its cleanup lifts `inert` first and
    // the trigger can take focus back.
    useEffect(() => {
        if (!open) {
            return;
        }

        const targets = INERT_TARGETS.flatMap((selector) =>
            Array.from(document.querySelectorAll(selector)),
        );
        targets.forEach(holdInert);

        return () => targets.forEach(releaseInert);
    }, [open]);

    const isTopLayer = useOverlayLayer(open);

    useFocusTrap(panelRef, open, {
        returnFocusTo,
        initialFocusRef,
        isActive: isTopLayer,
    });

    useEffect(() => {
        if (!open) {
            return;
        }

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.defaultPrevented) {
                return;
            }

            // A confirm dialog opened from the drawer, or a menu or picker
            // inside it, closes first.
            if (
                !isTopLayer() ||
                isInsideNestedOverlay(panelRef.current, event.target)
            ) {
                return;
            }

            event.preventDefault();
            onCloseRef.current();
        };

        window.addEventListener('keydown', handleKeyDown);

        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isTopLayer, open]);

    if (!open || typeof document === 'undefined') {
        return null;
    }

    return createPortal(
        <div
            data-drawer-root=""
            className="fixed inset-x-0 top-[var(--sos-strip-offset,var(--sos-strip-h,0px))] bottom-0 z-(--z-drawer)"
        >
            <motion.div
                aria-hidden="true"
                data-drawer-scrim=""
                initial={prefersReducedMotion ? false : { opacity: 0 }}
                animate={prefersReducedMotion ? undefined : { opacity: 1 }}
                transition={{ duration: 0.16 }}
                onClick={closeOnScrim ? onClose : undefined}
                className="absolute inset-0 overscroll-contain bg-(--scrim)"
            />
            <motion.div
                ref={panelRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={labelledBy}
                aria-label={labelledBy ? undefined : label}
                aria-describedby={describedBy}
                tabIndex={-1}
                initial={prefersReducedMotion ? false : { x: 24, opacity: 0.6 }}
                animate={prefersReducedMotion ? undefined : { x: 0, opacity: 1 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className={cn(
                    'drawer-panel absolute inset-y-0 right-0 flex flex-col overflow-hidden overscroll-contain border-l border-border-raised bg-surface text-ink outline-none',
                    widthClasses[width],
                    className,
                )}
            >
                {children}
            </motion.div>
        </div>,
        document.body,
    );
}
