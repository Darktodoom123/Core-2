import { Check, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FocusEvent } from 'react';
import { createPortal } from 'react-dom';
import type { WorkspaceFlash } from '@/types/workspace';

const BASE_DURATION_MS = 5000;
const ACTION_MIN_DURATION_MS = 10_000;
const PER_WORD_MS = 60;
const TICK_MS = 250;

/** WCAG 2.2.1: long enough to read, scaled by message length (≥10s when an action such as Undo is present). */
export function successToastDuration(
    message: string,
    hasAction = false,
): number {
    const words = message.trim().split(/\s+/).filter(Boolean).length;
    const base = BASE_DURATION_MS + words * PER_WORD_MS;

    return hasAction ? Math.max(ACTION_MIN_DURATION_MS, base) : base;
}

const flashKeys = new WeakMap<WorkspaceFlash, number>();
let nextFlashKey = 0;

/**
 * A key per flash object, so the same message shown twice in a row (two
 * separate visits) still remounts the toast and restarts its timer.
 */
export function successToastKey(flash: WorkspaceFlash): number {
    const existing = flashKeys.get(flash);

    if (existing !== undefined) {
        return existing;
    }

    nextFlashKey += 1;
    flashKeys.set(flash, nextFlashKey);

    return nextFlashKey;
}

const silenced = new WeakSet<WorkspaceFlash>();

/** For a message the screen already gives in its own words. */
export function silenceFlash(flash: WorkspaceFlash): void {
    silenced.add(flash);
}

export interface SuccessToastAction {
    label: string;
    onClick: () => void;
}

export interface SuccessToastProps {
    flash: WorkspaceFlash;
    action?: SuccessToastAction;
}

function hasOpenModalDialog(): boolean {
    if (typeof document === 'undefined') {
        return false;
    }

    return Boolean(document.querySelector('[data-modal-dialog="true"]'));
}

export function SuccessToast({ flash, action }: SuccessToastProps) {
    const [dismissed, setDismissed] = useState(false);
    const [modalOpen, setModalOpen] = useState(() => hasOpenModalDialog());
    const hoveredRef = useRef(false);
    const focusedRef = useRef(false);
    const remaining = useRef(
        successToastDuration(flash.message, Boolean(action)),
    );

    // Suppress and pause toasts while any modal dialog is open (H9).
    useEffect(() => {
        if (
            typeof MutationObserver === 'undefined' ||
            typeof document === 'undefined'
        ) {
            return;
        }

        const sync = () => {
            const next = hasOpenModalDialog();
            setModalOpen((prev) => (prev === next ? prev : next));
        };

        sync();
        const observer = new MutationObserver(sync);
        observer.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['data-modal-dialog'],
        });

        return () => observer.disconnect();
    }, []);

    // Count down in small ticks that skip while paused, so hovering or
    // focusing the toast keeps the time it had left (WCAG 2.2.1).
    useEffect(() => {
        if (dismissed) {
            return;
        }

        const interval = window.setInterval(() => {
            const nextModalOpen = hasOpenModalDialog();
            setModalOpen((prev) =>
                prev === nextModalOpen ? prev : nextModalOpen,
            );

            if (hoveredRef.current || focusedRef.current || nextModalOpen) {
                return;
            }

            remaining.current -= TICK_MS;

            if (remaining.current <= 0) {
                setDismissed(true);
            }
        }, TICK_MS);

        return () => window.clearInterval(interval);
    }, [dismissed]);

    const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
            focusedRef.current = false;
        }
    };

    const toastNode = (
        <div
            role="region"
            aria-label="Notifications"
            className="pointer-events-none fixed top-[calc(var(--sos-strip-offset,var(--sos-strip-h,0px))+4.5rem)] right-4 left-4 z-(--z-toast) flex justify-center sm:right-6 sm:left-auto sm:w-[min(32rem,calc(100vw-3rem))] sm:justify-end [body:has([data-sos-actions])_&]:top-auto [body:has([data-sos-actions])_&]:bottom-4"
        >
            {!dismissed && !modalOpen && (
                <div
                    className="animate-toast pointer-events-auto flex min-h-11 w-full items-center gap-3 rounded-lg border border-toast-success-border/35 bg-toast-success-bg px-4 py-2.5 text-sm font-medium text-toast-success-fg shadow-(--shadow-card)"
                    role="status"
                    aria-live="polite"
                    aria-atomic="true"
                    onMouseEnter={() => {
                        hoveredRef.current = true;
                    }}
                    onMouseLeave={() => {
                        hoveredRef.current = false;
                    }}
                    onFocus={() => {
                        focusedRef.current = true;
                    }}
                    onBlur={handleBlur}
                >
                    <Check
                        className="mt-0.5 h-4 w-4 shrink-0"
                        aria-hidden="true"
                    />
                    <p className="min-w-0 flex-1 leading-5">{flash.message}</p>
                    {action && (
                        <button
                            type="button"
                            onClick={() => {
                                setDismissed(true);
                                action.onClick();
                            }}
                            className="shrink-0 rounded-md border border-current/25 bg-surface px-2.5 py-1 text-xs font-semibold text-ink hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        >
                            {action.label}
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => setDismissed(true)}
                        className="-m-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg hover:bg-black/5 focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                        aria-label="Dismiss success message"
                    >
                        <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                </div>
            )}
        </div>
    );

    if (silenced.has(flash)) {
        return null;
    }

    if (typeof document !== 'undefined') {
        return createPortal(toastNode, document.body);
    }

    return toastNode;
}
