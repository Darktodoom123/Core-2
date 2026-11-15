import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

/** The seven lifecycle steps the dispatch panel and detail show (Design.md, layout patterns). */
export const TRACKER_STEPS = [
    'Draft',
    'Scheduled',
    'Dispatched',
    'En route',
    'Arrived',
    'Working',
    'Completed',
] as const;

/**
 * Where a status sits on the tracker (BR-DSP-021). The old-flow statuses map
 * to their neighbours: `pending_approval` is still a draft waiting for a
 * decision, and `accepted` is a dispatched job whose crew said yes. Null for
 * a cancelled or unknown status, which has no position on the line.
 */
export function trackerIndex(status: string): number | null {
    switch (status) {
        case 'draft':
        case 'pending_approval':
            return 0;
        case 'scheduled':
            return 1;
        case 'dispatched':
        case 'accepted':
            return 2;
        case 'en_route':
            return 3;
        case 'arrived':
            return 4;
        case 'working':
            return 5;
        case 'completed':
            return 6;
        default:
            return null;
    }
}

/**
 * A compact seven-step line: done steps are ticked, the current one is gold.
 * A completed job shows every step done. A cancelled job has no position on
 * the line, so it shows its status under it instead.
 */
export function DispatchStatusTracker({
    status,
    statusLabel,
    compact = false,
    className,
}: {
    status: string;
    statusLabel: string;
    /** Narrow places (the 400px panel): one summary line instead of seven labels. */
    compact?: boolean;
    className?: string;
}) {
    const current = trackerIndex(status);
    const completed = status === 'completed';
    const next =
        current !== null && !completed ? TRACKER_STEPS[current + 1] : undefined;

    return (
        <div className={cn('min-w-0', className)}>
            <ol
                className="grid grid-cols-7 gap-1"
                aria-label={
                    current === null
                        ? `Dispatch progress: ${statusLabel}`
                        : `Dispatch progress: step ${current + 1} of ${TRACKER_STEPS.length}, ${statusLabel}`
                }
            >
                {TRACKER_STEPS.map((label, index) => {
                    const done =
                        current !== null &&
                        (index < current || (completed && index === current));
                    const isCurrent = current === index && !completed;

                    return (
                        <li
                            key={label}
                            aria-current={isCurrent ? 'step' : undefined}
                            className="min-w-0"
                        >
                            <span
                                className={cn(
                                    'block h-1.5 rounded-full',
                                    done
                                        ? 'bg-success'
                                        : isCurrent
                                          ? 'bg-brand'
                                          : 'bg-surface-subtle ring-1 ring-line ring-inset',
                                )}
                                aria-hidden="true"
                            />
                            <span
                                className={cn(
                                    'mt-1 flex items-center gap-0.5 truncate text-[10.5px] leading-tight',
                                    compact && 'sr-only',
                                    isCurrent
                                        ? 'font-semibold text-ink'
                                        : 'text-ink-soft',
                                )}
                            >
                                {done && (
                                    <Check
                                        className="size-2.5 shrink-0 text-success"
                                        aria-hidden="true"
                                    />
                                )}
                                <span className="truncate">{label}</span>
                                <span className="sr-only">
                                    {done
                                        ? ', done'
                                        : isCurrent
                                          ? ', current'
                                          : ''}
                                </span>
                            </span>
                        </li>
                    );
                })}
            </ol>
            {current === null ? (
                <p className="mt-1.5 text-xs font-medium text-danger-strong">
                    {statusLabel}
                </p>
            ) : (
                compact && (
                    <p
                        className="mt-1.5 text-xs text-ink-soft"
                        aria-hidden="true"
                    >
                        <span className="font-semibold text-ink">
                            {completed ? 'Completed' : TRACKER_STEPS[current]}
                        </span>
                        {` · step ${current + 1} of ${TRACKER_STEPS.length}`}
                        {next && ` · next: ${next}`}
                    </p>
                )
            )}
        </div>
    );
}
