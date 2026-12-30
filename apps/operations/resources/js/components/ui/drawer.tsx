import { AlertTriangle } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import type { MouseEvent, ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useAsideForSos } from '@/hooks/use-aside-for-sos';
import { isInsideNestedOverlay, useFocusTrap } from '@/hooks/use-focus-trap';
import { useOverlayLayer } from '@/hooks/use-overlay-stack';
import { useScrollLock } from '@/hooks/use-scroll-lock';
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
    default: 'w-[min(var(--drawer-w),100%)]',
    wide: 'w-[min(var(--drawer-w-wide),100%)]',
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
    const [detectedSosStrip, setDetectedSosStrip] = useState(false);
    const isAside = useAsideForSos(open);
    const isActive = open && !isAside;

    useEffect(() => {
        onCloseRef.current = onClose;
    }, [onClose]);

    useEffect(() => {
        if (!open) {
            return;
        }

        const updateSosPresence = () => {
            const next = Boolean(document.getElementById('sos-alert-strip'));
            setDetectedSosStrip((prev) => (prev === next ? prev : next));
        };

        updateSosPresence();

        if (typeof MutationObserver === 'undefined') {
            return;
        }

        const observer = new MutationObserver(updateSosPresence);
        observer.observe(document.body, {
            childList: true,
            subtree: true,
        });

        return () => observer.disconnect();
    }, [open]);

    // Declared before the focus trap so its cleanup lifts `inert` first and
    // the trigger can take focus back.
    useEffect(() => {
        if (!isActive) {
            return;
        }

        const targets = INERT_TARGETS.flatMap((selector) =>
            Array.from(document.querySelectorAll(selector)),
        );
        targets.forEach(holdInert);

        return () => targets.forEach(releaseInert);
    }, [isActive]);

    const isTopLayer = useOverlayLayer(isActive);
    useScrollLock(isActive);

    useFocusTrap(panelRef, isActive, {
        returnFocusTo,
        initialFocusRef,
        skipInitialSelector: '[data-skip-sos]',
        isActive: isTopLayer,
    });

    const handleSkipToSos = (event: MouseEvent<HTMLAnchorElement>) => {
        event.preventDefault();
        const strip = document.getElementById('sos-alert-strip');
        if (!strip) {
            return;
        }

        const target =
            strip.querySelector<HTMLElement>(
                'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
            ) ?? strip;

        if (target === strip && !strip.hasAttribute('tabindex')) {
            strip.setAttribute('tabindex', '-1');
        }

        target.focus({ preventScroll: true });
    };

    useEffect(() => {
        if (!isActive) {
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
    }, [isActive, isTopLayer]);

    if (!open || typeof document === 'undefined') {
        return null;
    }

    return createPortal(
        <div
            data-drawer-root=""
            hidden={isAside}
            className="fixed inset-x-0 top-[var(--sos-strip-offset,var(--sos-strip-h,0px))] bottom-0 z-(--z-drawer)"
        >
            <motion.div
                aria-hidden="true"
                data-drawer-scrim=""
                initial={prefersReducedMotion ? false : { opacity: 0 }}
                animate={prefersReducedMotion ? undefined : { opacity: 1 }}
                transition={{ duration: 0.16 }}
                onClick={closeOnScrim ? onClose : undefined}
                className="absolute inset-0 overscroll-contain bg-(--scrim-drawer)"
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
                {detectedSosStrip && (
                    <a
                        href="#sos-alert-strip"
                        data-skip-sos="true"
                        onClick={handleSkipToSos}
                        className="sr-only focus:not-sr-only focus:flex focus:items-center focus:gap-2 focus:border-b focus:border-danger/30 focus:bg-danger-soft focus:px-6 py-2 focus:text-xs focus:font-semibold focus:text-danger-strong focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus-ring"
                    >
                        <AlertTriangle
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                        />
                        <span>Go to active SOS</span>
                    </a>
                )}
                {children}
            </motion.div>
        </div>,
        document.body,
    );
}
