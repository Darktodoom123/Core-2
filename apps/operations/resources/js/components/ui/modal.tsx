import { AlertTriangle, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useId, useRef, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button } from './button';

export interface ModalProps {
    open: boolean;
    onClose: () => void;
    title?: ReactNode;
    description?: ReactNode;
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
}

const sizeClasses: Record<NonNullable<ModalProps['size']>, string> = {
    sm: 'max-w-md',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
    full: 'max-w-[calc(100vw-2rem)] min-h-[calc(100vh-2rem)]',
};

export function Modal({
    open,
    onClose,
    title,
    description,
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
}: ModalProps) {
    const prefersReducedMotion = useReducedMotion() ?? false;
    const dialogRef = useRef<HTMLDivElement>(null);
    const previouslyFocusedRef = useRef<HTMLElement | null>(null);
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

    useEffect(() => {
        if (!open) {
            return;
        }

        previouslyFocusedRef.current =
            returnFocusTo ??
            (document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null);
        const dialog = dialogRef.current;
        const focusableElements = () =>
            Array.from(
                dialog?.querySelectorAll<HTMLElement>(
                    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
                ) ?? [],
            );
        const focusable = focusableElements();
        const activeInsideDialog =
            dialog &&
            document.activeElement instanceof HTMLElement &&
            dialog.contains(document.activeElement) &&
            document.activeElement !== dialog &&
            !document.activeElement.hasAttribute('data-skip-sos')
                ? document.activeElement
                : null;
        const initialFocus =
            activeInsideDialog ??
            focusable.find(
                (el) =>
                    !el.hasAttribute('data-skip-sos') &&
                    ((el as HTMLButtonElement | HTMLInputElement).autofocus ||
                        el.hasAttribute('autofocus') ||
                        el.hasAttribute('data-autofocus')),
            ) ??
            dialog?.querySelector<HTMLElement>(
                '[autofocus]:not([data-skip-sos]), [data-autofocus]:not([data-skip-sos])',
            ) ??
            focusable.find((el) => !el.hasAttribute('data-skip-sos')) ??
            focusable[0] ??
            dialog;
        initialFocus?.focus({ preventScroll: true });

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && closeOnEscapeRef.current) {
                event.preventDefault();
                onCloseRef.current();

                return;
            }

            if (event.key !== 'Tab' || !dialog) {
                return;
            }

            const focusable = focusableElements();
            const first = focusable[0];
            const last = focusable.at(-1);

            if (!first || !last) {
                event.preventDefault();
                dialog.focus({ preventScroll: true });

                return;
            }

            if (
                event.shiftKey &&
                (document.activeElement === first ||
                    !dialog.contains(document.activeElement))
            ) {
                event.preventDefault();
                last.focus({ preventScroll: true });
            } else if (
                !event.shiftKey &&
                (document.activeElement === last ||
                    !dialog.contains(document.activeElement))
            ) {
                event.preventDefault();
                first.focus({ preventScroll: true });
            }
        };

        window.addEventListener('keydown', handleKeyDown);

        const originalOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            document.body.style.overflow = originalOverflow;

            const previouslyFocused = previouslyFocusedRef.current;
            previouslyFocusedRef.current = null;

            // When the trigger is gone (its row changed or was removed), land on
            // the page's main region instead of losing focus to <body>.
            const focusFallback = () =>
                document
                    .querySelector<HTMLElement>('main[tabindex="-1"]')
                    ?.focus({ preventScroll: true });

            if (previouslyFocused?.isConnected) {
                previouslyFocused.focus({ preventScroll: true });
            } else {
                focusFallback();
            }

            window.requestAnimationFrame?.(() => {
                if (previouslyFocused?.isConnected) {
                    previouslyFocused.focus({ preventScroll: true });
                } else if (
                    document.activeElement === document.body ||
                    document.activeElement === null
                ) {
                    focusFallback();
                }
            });
        };
    }, [open, returnFocusTo]);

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

    return (
        <AnimatePresence>
            {open && (
                <div
                    className="fixed inset-x-0 top-[var(--sos-strip-offset,var(--sos-strip-h,0px))] bottom-0 z-50 flex items-center justify-center p-4 sm:p-6"
                    role="dialog"
                    aria-modal="true"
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
                        className="fixed inset-x-0 top-[var(--sos-strip-offset,var(--sos-strip-h,0px))] bottom-0 overscroll-contain bg-black/60 backdrop-blur-xs transition-opacity"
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
                            'relative z-10 w-full overflow-hidden rounded-xl border border-border-raised bg-surface text-ink elevation-4',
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
                                <span>Skip to SOS</span>
                            </a>
                        )}

                        {/* Header */}
                        {(title || description || effectiveShowCloseButton) && (
                            <div className="flex items-start justify-between gap-3 border-b border-line px-6 py-5">
                                <div className="min-w-0 space-y-1">
                                    {title && (
                                        <h2
                                            id={titleId}
                                            className="text-lg font-semibold tracking-tight text-ink"
                                        >
                                            {title}
                                        </h2>
                                    )}
                                    {description && (
                                        <p
                                            id={descriptionId}
                                            className="text-sm text-ink-soft"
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
                            <div className="flex items-center justify-end gap-3 border-t border-line bg-surface-subtle/50 px-6 py-4">
                                {footer}
                            </div>
                        )}
                    </motion.div>
                </div>
            )}
        </AnimatePresence>
    );
}
