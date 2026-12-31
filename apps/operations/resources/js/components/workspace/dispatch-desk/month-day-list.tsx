import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';

export type MonthTone = 'draft' | 'info' | 'danger' | 'success' | 'neutral';

const TONE: Record<MonthTone, { dot: string; text: string }> = {
    draft: { dot: 'bg-warning', text: 'text-warning' },
    info: { dot: 'bg-info', text: 'text-info' },
    danger: { dot: 'bg-danger', text: 'text-danger' },
    success: { dot: 'bg-success', text: 'text-success' },
    neutral: { dot: 'bg-neutral-fg', text: 'text-neutral-fg' },
};

interface DayEntry {
    id: number;
    reference: string;
    line: string;
    tone: MonthTone;
}

/** Keeps the list inside the calendar, which clips what hangs over its edge. */
function placement(column: number): CSSProperties {
    return column < 3
        ? { left: `calc(${column} * 100% / 7 + 40px)` }
        : { right: `calc(${6 - column} * 100% / 7 + 8px)` };
}

/** Every dispatch of one month day, opened from its "+N more". */
export function MonthDayList({
    label,
    entries,
    column,
    opensUp,
    onSelect,
    onDismiss,
    onClose,
}: {
    label: string;
    entries: DayEntry[];
    /** 0 (Mon) to 6 (Sun). */
    column: number;
    opensUp: boolean;
    onSelect: (id: number) => void;
    /** Closed by going elsewhere: focus stays where the user put it. */
    onDismiss: () => void;
    /** Closed from inside: focus goes back to the button that opened it. */
    onClose: () => void;
}) {
    const listRef = useRef<HTMLDivElement>(null);
    // A phone's bottom sheet must leave the calendar, or `fixed` would be
    // measured from a containing ancestor instead of the screen.
    const [onPhone] = useState(
        () => window.matchMedia?.('(max-width: 767px)').matches ?? false,
    );
    const dismissRef = useRef(onDismiss);

    useEffect(() => {
        dismissRef.current = onDismiss;
    });

    useEffect(() => {
        listRef.current
            ?.querySelector<HTMLButtonElement>('li button')
            ?.focus({ preventScroll: true });

        const isElsewhere = (target: EventTarget | null) =>
            target instanceof Element &&
            !listRef.current?.contains(target) &&
            !target.closest('[aria-haspopup="dialog"][aria-expanded="true"]');
        const handleLeave = (event: Event) => {
            if (isElsewhere(event.target)) {
                dismissRef.current();
            }
        };

        document.addEventListener('pointerdown', handleLeave);
        document.addEventListener('focusin', handleLeave);

        return () => {
            document.removeEventListener('pointerdown', handleLeave);
            document.removeEventListener('focusin', handleLeave);
        };
    }, []);

    const list = (
        <div
            ref={listRef}
            role="dialog"
            aria-label={label}
            onKeyDown={(event) => {
                if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    onClose();
                }
            }}
            style={placement(column)}
            className={cn(
                'absolute z-20 flex max-h-80 w-[296px] flex-col rounded-xl border border-line bg-surface shadow-(--shadow-hero)',
                opensUp ? 'bottom-2' : 'top-8',
                // A phone's days are too narrow to hang it from: a bottom
                // sheet, kept below the SOS strip.
                'max-md:fixed max-md:top-auto! max-md:right-2! max-md:bottom-2! max-md:left-2! max-md:z-40 max-md:max-h-[min(20rem,calc(100dvh-var(--sos-strip-offset,var(--sos-strip-h,0px))-5rem))] max-md:w-auto',
            )}
        >
            <div className="flex shrink-0 items-center justify-between border-b border-divider px-4 py-2">
                <p className="text-sm font-bold text-ink">{label}</p>
                <button
                    type="button"
                    aria-label="Close day"
                    onClick={onClose}
                    className="flex size-8 items-center justify-center rounded text-ink-soft hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-focus-ring [@media(pointer:coarse)]:size-11"
                >
                    <X className="h-4 w-4" aria-hidden="true" />
                </button>
            </div>
            <ul className="min-h-0 overflow-y-auto overscroll-contain py-1">
                {entries.map((entry) => (
                    <li key={entry.id}>
                        <button
                            type="button"
                            onClick={() => onSelect(entry.id)}
                            className="flex min-h-9 w-full items-start gap-2.5 px-4 py-2 text-left hover:bg-surface-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring [@media(pointer:coarse)]:min-h-11"
                        >
                            <span
                                className={cn(
                                    'mt-1 h-2 w-2 shrink-0 rounded-full',
                                    TONE[entry.tone].dot,
                                )}
                                aria-hidden="true"
                            />
                            <span className="min-w-0 text-xs">
                                <span className="block font-bold break-words text-ink">
                                    {entry.reference}
                                </span>
                                <span
                                    className={cn(
                                        'block',
                                        TONE[entry.tone].text,
                                    )}
                                >
                                    {entry.line}
                                </span>
                            </span>
                        </button>
                    </li>
                ))}
            </ul>
        </div>
    );

    return onPhone ? createPortal(list, document.body) : list;
}
