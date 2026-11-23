import { Check, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FocusEvent } from 'react';
import type { WorkspaceFlash } from '@/types/workspace';

const BASE_DURATION_MS = 5000;
const PER_WORD_MS = 60;
const TICK_MS = 250;

/** WCAG 2.2.1: long enough to read, scaled by message length. */
export function successToastDuration(message: string): number {
    const words = message.trim().split(/\s+/).filter(Boolean).length;

    return BASE_DURATION_MS + words * PER_WORD_MS;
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

export interface SuccessToastProps {
    flash: WorkspaceFlash;
}

export function SuccessToast({ flash }: SuccessToastProps) {
    const [dismissed, setDismissed] = useState(false);
    const [hovered, setHovered] = useState(false);
    const [focused, setFocused] = useState(false);
    const remaining = useRef(successToastDuration(flash.message));
    const paused = useRef(false);

    useEffect(() => {
        paused.current = hovered || focused;
    }, [hovered, focused]);

    // Count down in small ticks that skip while paused, so hovering or
    // focusing the toast keeps the time it had left (WCAG 2.2.1).
    useEffect(() => {
        if (dismissed) {
            return;
        }

        const interval = window.setInterval(() => {
            if (paused.current) {
                return;
            }

            remaining.current -= TICK_MS;

            if (remaining.current <= 0) {
                setDismissed(true);
            }
        }, TICK_MS);

        return () => window.clearInterval(interval);
    }, [dismissed]);

    if (dismissed) {
        return null;
    }

    const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
            setFocused(false);
        }
    };

    return (
        <div className="pointer-events-none fixed top-[calc(var(--sos-strip-offset,var(--sos-strip-h,0px))+5rem)] right-4 left-4 z-[55] flex justify-center sm:right-6 sm:left-auto sm:w-[min(32rem,calc(100vw-3rem))] sm:justify-end">
            <div
                className="pointer-events-auto flex w-full items-start gap-3 rounded-lg bg-success-soft px-4 py-3 text-sm text-success-strong shadow-lg"
                role="status"
                aria-live="polite"
                aria-atomic="true"
                onMouseEnter={() => setHovered(true)}
                onMouseLeave={() => setHovered(false)}
                onFocus={() => setFocused(true)}
                onBlur={handleBlur}
            >
                <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p className="min-w-0 flex-1 leading-5">{flash.message}</p>
                <button
                    type="button"
                    onClick={() => setDismissed(true)}
                    className="-m-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg hover:bg-black/5 focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                    aria-label="Dismiss success message"
                >
                    <X className="h-4 w-4" aria-hidden="true" />
                </button>
            </div>
        </div>
    );
}
