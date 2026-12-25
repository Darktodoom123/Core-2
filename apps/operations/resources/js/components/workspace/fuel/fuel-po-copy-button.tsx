import { Check, Copy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

/** Page-wide last live-region text so repeated VoiceOver announcements append \u00A0. */
let lastCopyAnnouncement = '';

function nextCopyAnnouncement(base: string): string {
    const message = base === lastCopyAnnouncement ? `${base}\u00A0` : base;
    lastCopyAnnouncement = message;

    return message;
}

export interface FuelPoCopyButtonProps {
    value: string;
    label?: string;
    className?: string;
}

/**
 * Accessible copy button for PO numbers following Modern Web Guidance `copy-button`:
 * - `role="status"` live region sits outside the button (sibling inside a positioning span)
 * - button is never disabled while showing feedback
 * - announces both "Copied" and "Copy failed", toggling \u00A0 for repeated VoiceOver reads
 */
export function FuelPoCopyButton({
    value,
    label,
    className,
}: FuelPoCopyButtonProps) {
    const [feedbackState, setFeedbackState] = useState<
        'idle' | 'copied' | 'failed'
    >('idle');
    const [announcement, setAnnouncement] = useState('');
    const timerRef = useRef<number | undefined>(undefined);

    useEffect(() => () => window.clearTimeout(timerRef.current), []);

    const handleCopy = async () => {
        window.clearTimeout(timerRef.current);

        let ok = false;

        try {
            if (
                typeof navigator !== 'undefined' &&
                navigator.clipboard &&
                typeof navigator.clipboard.writeText === 'function'
            ) {
                await navigator.clipboard.writeText(value);
                ok = true;
            }
        } catch {
            ok = false;
        }

        const nextState = ok ? 'copied' : 'failed';
        const message = nextCopyAnnouncement(ok ? 'Copied' : 'Copy failed');
        setFeedbackState(nextState);
        setAnnouncement(message);

        timerRef.current = window.setTimeout(() => {
            setFeedbackState('idle');
            setAnnouncement('');
        }, 2000);
    };

    return (
        <span className={cn('relative inline-flex items-center', className)}>
            <button
                type="button"
                aria-label={label ?? `Copy PO number ${value}`}
                data-copied={feedbackState === 'copied' ? '' : undefined}
                data-failed={feedbackState === 'failed' ? '' : undefined}
                onClick={() => void handleCopy()}
                className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-md border border-transparent text-ink-soft transition-colors hover:bg-surface hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            >
                {feedbackState === 'copied' ? (
                    <Check
                        className="h-3.5 w-3.5 text-success-strong"
                        aria-hidden="true"
                    />
                ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
            </button>
            <span
                role="status"
                className={cn(
                    'pointer-events-none absolute -top-7 left-1/2 z-20 -translate-x-1/2 rounded px-2 py-0.5 text-[11px] font-medium whitespace-nowrap transition-opacity duration-150',
                    feedbackState === 'failed'
                        ? 'bg-danger text-danger-contrast'
                        : 'bg-ink text-surface',
                    announcement ? 'opacity-100' : 'opacity-0',
                )}
            >
                {announcement}
            </span>
        </span>
    );
}
