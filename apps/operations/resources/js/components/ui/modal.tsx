import { AlertTriangle, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
    useEffect,
    useId,
    useRef,
    useState,
    useSyncExternalStore,
} from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useAsideForSos } from '@/hooks/use-aside-for-sos';
import { useFocusTrap } from '@/hooks/use-focus-trap';
import { useOverlayLayer } from '@/hooks/use-overlay-stack';
import { useScrollLock } from '@/hooks/use-scroll-lock';
import { cn } from '@/lib/utils';
import { Button } from './button';

export interface ModalProps {
    open: boolean;
    onClose: () => void;
    title?: ReactNode;
    ariaLabel?: string;
    description?: ReactNode;
    /** v3 red badge left of the title for destructive dialogs (F07, F07c, FA). */
    icon?: ReactNode;
    /** Badge colour: red for destructive (default), blue/amber/neutral for Class A forms. */
    iconTone?: 'danger' | 'info' | 'warning' | 'neutral';
    children: ReactNode;
    footer?: ReactNode;
    size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
    className?: string;
    cardClassName?: string;
    contentClassName?: string;
    closeOnEscape?: boolean;
    closeOnBackdrop?: boolean;
    showCloseButton?: boolean;
    closeButtonLabel?: string;
    hasActiveSos?: boolean;
    onSkipToSos?: () => void;
    returnFocusTo?: HTMLElement | null;
    /** `top` sits 100 px under the SOS strip with a lighter scrim (v3 F20 command palette). */
    placement?: 'center' | 'top';
}

const sizeClasses: Record<NonNullable<ModalProps['size']>, string> = {
    sm: 'max-w-[520px]',
    md: 'max-w-[600px]',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
    full: 'max-w-[calc(100vw-2rem)] min-h-[calc(100vh-2rem)]',
};

const subscribeNothing = () => () => undefined;

export function Modal({
    open,
    onClose,
    title,
    ariaLabel,
    description,
    icon,
    iconTone = 'danger',
    children,
    footer,
    size = 'md',
    className,
    cardClassName,
    contentClassName,
    closeOnEscape = true,
    closeOnBackdrop = true,
    showCloseButton,
    closeButtonLabel = 'Close dialog',
    hasActiveSos,
    onSkipToSos,
    returnFocusTo,
    placement = 'center',
}: ModalProps) {
    const prefersReducedMotion = useReducedMotion() ?? false;
    const isClient = useSyncExternalStore(
        subscribeNothing,
        () => true,
        () => false,
    );
    const dialogRef = useRef<HTMLDivElement>(null);
    const onCloseRef = useRef(onClose);
    const closeOnEscapeRef = useRef(closeOnEscape);
    const [detectedSosStrip, setDetectedSosStrip] = useState(() => {
        if (
            open &&
            hasActiveSos === undefined &&
            typeof document !== 'undefined'
        ) {
            return Boolean(document.getElementById('sos-alert-strip'));
        }

        return false;
    });
    const titleId = useId();
    const descriptionId = useId();

    const effectiveShowCloseButton =
        showCloseButton ?? (closeOnEscape || closeOnBackdrop);
    const sosActive = hasActiveSos ?? detectedSosStrip;

    useEffect(() => {
        onCloseRef.current = onClose;
        closeOnEscapeRef.current = closeOnEscape;
    }, [closeOnEscape, onClose]);

    useEffect(() => {
        if (!open || hasActiveSos !== undefined) {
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
    }, [hasActiveSos, open]);

    // Focus moves in on open, Tab stays inside, and focus returns to the trigger
    // (or `main`, never <body>) on close.
    const isAside = useAsideForSos(open);
    const isActive = open && !isAside;
    const isTopLayer = useOverlayLayer(isActive);
    useScrollLock(isActive);

    useFocusTrap(dialogRef, isActive, {
        returnFocusTo,
        skipInitialSelector: '[data-skip-sos]',
        isActive: isTopLayer,
    });

    useEffect(() => {
        if (!isActive) {
            return;
        }

        const handleKeyDown = (event: KeyboardEvent) => {
            if (
                event.key === 'Escape' &&
                closeOnEscapeRef.current &&
                isTopLayer()
            ) {
                event.preventDefault();
                onCloseRef.current();
            }
        };

        window.addEventListener('keydown', handleKeyDown);

        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isActive, isTopLayer]);

    const handleSkipToSos = (event: MouseEvent<HTMLAnchorElement>) => {
        event.preventDefault();
        onSkipToSos?.();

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

    const content = (
        <AnimatePresence>
            {open && (
                <div
                    data-modal-dialog={isAside ? undefined : 'true'}
                    hidden={isAside}
                    className={cn(
                        'fixed inset-x-0 top-[var(--sos-strip-offset,var(--sos-strip-h,0px))] bottom-0 z-(--z-modal) flex justify-center px-4 pb-4 sm:px-6 sm:pb-6',
                        placement === 'top'
                            ? 'items-start pt-4 sm:pt-[100px]'
                            : 'items-center pt-4 sm:pt-6',
                    )}
                    role="dialog"
                    aria-modal="true"
                    aria-label={!title ? ariaLabel : undefined}
                    aria-labelledby={title ? titleId : undefined}
                    aria-describedby={description ? descriptionId : undefined}
                >
                    {/* Backdrop */}
                    <motion.div
                        initial={prefersReducedMotion ? false : { opacity: 0 }}
                        animate={
                            prefersReducedMotion ? undefined : { opacity: 1 }
                        }
                        exit={prefersReducedMotion ? undefined : { opacity: 0 }}
                        transition={{ duration: 0.15 }}
                        className={cn(
                            'fixed inset-x-0 top-[var(--sos-strip-offset,var(--sos-strip-h,0px))] bottom-0 overscroll-contain transition-opacity',
                            placement === 'top'
                                ? 'bg-[rgb(15_23_42/0.35)]'
                                : 'bg-(--scrim)',
                        )}
                        onClick={closeOnBackdrop ? onClose : undefined}
                        aria-hidden="true"
                    />

                    {/* Dialog Card */}
                    <motion.div
                        ref={dialogRef}
                        tabIndex={-1}
                        initial={
                            prefersReducedMotion
                                ? false
                                : { opacity: 0, scale: 0.96, y: 8 }
                        }
                        animate={
                            prefersReducedMotion
                                ? undefined
                                : { opacity: 1, scale: 1, y: 0 }
                        }
                        exit={
                            prefersReducedMotion
                                ? undefined
                                : { opacity: 0, scale: 0.96, y: 8 }
                        }
                        transition={{ duration: 0.18, ease: 'easeOut' }}
                        className={cn(
                            'relative z-10 w-full overflow-hidden rounded-xl border border-line bg-surface text-ink shadow-(--shadow-modal)',
                            sizeClasses[size],
                            cardClassName,
                            className,
                        )}
                    >
                        {sosActive && (
                            <a
                                href="#sos-alert-strip"
                                data-skip-sos="true"
                                onClick={handleSkipToSos}
                                className="sr-only focus:not-sr-only focus:flex focus:items-center focus:gap-2 focus:border-b focus:border-danger/30 focus:bg-danger-soft focus:px-6 focus:py-2 focus:text-xs focus:font-semibold focus:text-danger-strong focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus-ring"
                            >
                                <AlertTriangle
                                    className="h-3.5 w-3.5 shrink-0"
                                    aria-hidden="true"
                                />
                                <span>Go to active SOS</span>
                            </a>
                        )}

                        {/* Header */}
                        {(title || description || effectiveShowCloseButton) && (
                            <div
                                className={cn(
                                    'flex items-start justify-between border-b border-divider px-6 pt-[22px] pb-5',
                                    icon ? 'gap-4' : 'gap-3',
                                )}
                            >
                                {icon && (
                                    <span
                                        className={cn(
                                            '-mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg',
                                            iconTone === 'info'
                                                ? 'bg-info-soft text-info'
                                                : iconTone === 'warning'
                                                  ? 'bg-warning-soft text-warning'
                                                  : iconTone === 'neutral'
                                                    ? 'bg-pill-neutral text-ink-soft'
                                                    : 'bg-danger-soft text-danger',
                                        )}
                                        aria-hidden="true"
                                    >
                                        {icon}
                                    </span>
                                )}
                                <div className="min-w-0 flex-1 space-y-1.5">
                                    {title && (
                                        <h2
                                            id={titleId}
                                            className="text-xl leading-6 font-bold text-ink"
                                        >
                                            {title}
                                        </h2>
                                    )}
                                    {description && (
                                        <p
                                            id={descriptionId}
                                            className="text-[13px] text-ink-soft"
                                        >
                                            {description}
                                        </p>
                                    )}
                                </div>
                                {effectiveShowCloseButton && (
                                    <Button
                                        variant="quiet"
                                        size="iconSm"
                                        onClick={onClose}
                                        aria-label={closeButtonLabel}
                                        className="-mr-2 shrink-0 text-ink-soft hover:text-ink"
                                    >
                                        <X
                                            className="h-4 w-4"
                                            aria-hidden="true"
                                        />
                                    </Button>
                                )}
                            </div>
                        )}

                        {/* Content */}
                        <div
                            className={cn(
                                'max-h-[calc(85vh-10rem)] overflow-y-auto overscroll-contain p-6',
                                contentClassName,
                            )}
                        >
                            {children}
                        </div>

                        {/* Footer */}
                        {footer && (
                            <div className="flex items-center justify-end gap-2.5 border-t border-divider bg-surface px-6 py-4">
                                {footer}
                            </div>
                        )}
                    </motion.div>
                </div>
            )}
        </AnimatePresence>
    );

    // Rendered into <body> so it stays usable when an open drawer has made the
    // page behind it inert, and stacks above that drawer.
    return isClient ? createPortal(content, document.body) : content;
}
