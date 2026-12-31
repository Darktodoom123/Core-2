import { AlertTriangle, Check, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { HourLimitChip } from './crew-caution';

/*
 * Shared presentation for the job page's candidate lists: one compact row per
 * person or asset, blocked candidates gathered into one disclosure per
 * category with counted reasons, and empty categories as one sentence.
 */

export function CandidateStateChip({
    eligible,
    warning,
    warningNote,
    hourLimit = null,
}: {
    eligible: boolean;
    /** Eligible to assign, but a caution or activation check applies. */
    warning?: boolean;
    /** Optional visible suffix when warning is true (e.g. "Caution"). */
    warningNote?: string;
    /** Still selectable, but at or past the 10 h limit with this job. */
    hourLimit?: string | null;
}) {
    if (!eligible) {
        return (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger-strong">
                <X className="size-3" aria-hidden="true" />
                Can't assign
            </span>
        );
    }

    if (hourLimit) {
        return <HourLimitChip label={hourLimit} />;
    }

    return (
        <span
            className={cn(
                'inline-flex shrink-0 items-center gap-1 text-xs font-semibold',
                warning
                    ? 'rounded-full bg-warning-soft px-2 py-0.5 text-warning-strong'
                    : 'text-success-strong',
            )}
        >
            {warning ? (
                <AlertTriangle className="size-3" aria-hidden="true" />
            ) : (
                <Check className="size-3" aria-hidden="true" />
            )}
            {warning && warningNote
                ? `Can assign · ${warningNote}`
                : 'Can assign'}
            {warning && !warningNote && (
                <span className="sr-only">
                    , with a check before activation
                </span>
            )}
        </span>
    );
}

export function RowTag({ state }: { state: 'selected' | 'saved' }) {
    return state === 'selected' ? (
        <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-strong">
            Selected
        </span>
    ) : (
        <span className="rounded-full border border-line bg-surface-subtle px-2 py-0.5 text-xs font-semibold text-ink">
            Saved
        </span>
    );
}

/** "3 Licence expired; 1 Booked on R6-BROWSER-004", most common first. */
export function summarizeReasons(
    candidates: Array<{ reasons: string[] }>,
    limit = 3,
): string {
    const counts = new Map<string, number>();

    candidates.forEach((candidate) => {
        new Set(candidate.reasons).forEach((reason) => {
            const text = reason.replace(/\.$/, '');
            counts.set(text, (counts.get(text) ?? 0) + 1);
        });
    });

    const sorted = [...counts.entries()].sort(
        (left, right) => right[1] - left[1],
    );
    const shown = sorted
        .slice(0, limit)
        .map(([reason, count]) =>
            count > 1 ? `${reason} (${count})` : reason,
        );

    if (sorted.length > limit) {
        const others = sorted.length - limit;
        shown.push(`${others} other ${others === 1 ? 'reason' : 'reasons'}`);
    }

    return shown.join('; ');
}

export function CandidateGroup<
    T extends { id: number; eligible: boolean; reasons: string[] },
>({
    label,
    total,
    candidates,
    renderRow,
    emptyText,
    actions,
}: {
    label: string;
    /** Candidates in this category before the search filter. */
    total: number;
    candidates: T[];
    renderRow: (candidate: T) => ReactNode;
    emptyText: string;
    actions?: ReactNode;
}) {
    const eligible = candidates.filter((candidate) => candidate.eligible);
    const blocked = candidates.filter((candidate) => !candidate.eligible);

    return (
        <fieldset className="min-w-0 border-0 p-0">
            <legend className="sr-only">{label}</legend>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-line bg-surface-subtle/60 px-4 py-2">
                <p className="text-[0.8125rem] font-semibold text-ink">
                    {label}{' '}
                    <span className="font-normal text-ink-soft">
                        · {eligible.length} can be assigned
                        {total !== candidates.length &&
                            ` · ${candidates.length} of ${total} match`}
                    </span>
                </p>
                {actions}
            </div>
            {candidates.length === 0 ? (
                <p className="px-4 py-2.5 text-[0.8125rem] text-ink-soft">
                    {emptyText}
                </p>
            ) : (
                <>
                    {eligible.length > 0 && (
                        <ul className="divide-y divide-line">
                            {eligible.map(renderRow)}
                        </ul>
                    )}
                    {blocked.length > 0 && (
                        <details
                            className="group border-t border-line"
                            data-blocked-group={label}
                        >
                            <summary className="flex min-h-row cursor-pointer list-none items-center gap-2 px-4 py-2 text-[0.8125rem] text-ink-soft hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring [&::-webkit-details-marker]:hidden">
                                <span
                                    className="text-ink-soft transition-transform group-open:rotate-90"
                                    aria-hidden="true"
                                >
                                    ›
                                </span>
                                <span>
                                    <span className="font-semibold text-ink">
                                        {blocked.length} can't be assigned
                                    </span>
                                    : {summarizeReasons(blocked)}
                                </span>
                            </summary>
                            <ul className="divide-y divide-line border-t border-line">
                                {blocked.map(renderRow)}
                            </ul>
                        </details>
                    )}
                </>
            )}
        </fieldset>
    );
}

/** One sentence for every category with no candidates at all. */
export function EmptyCategories({
    labels,
    filtered = false,
}: {
    labels: string[];
    /** A search is on, so an empty category says nothing about availability. */
    filtered?: boolean;
}) {
    if (labels.length === 0) {
        return null;
    }

    const words = labels.map((label) => label.toLowerCase());
    const list =
        words.length === 1
            ? words[0]
            : `${words.slice(0, -1).join(', ')} or ${words[words.length - 1]}`;

    return (
        <p
            className="px-4 py-2.5 text-[0.8125rem] text-ink-soft"
            data-empty-categories
        >
            {filtered
                ? `No ${list} match this search.`
                : `No ${list} are available for this window.`}
        </p>
    );
}
