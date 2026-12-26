import { Check, X } from 'lucide-react';
import { formatWhen } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type { FuelRequestViewModel } from '@/types/workspace';

const STAGES = [
    'Submitted',
    'Forwarded',
    'Approved',
    'Verified',
    'Logged',
] as const;

const STAGE_INDEX: Record<string, number> = {
    submitted: 0,
    forwarded: 1,
    approved: 2,
    verified: 3,
    logged: 4,
};

/**
 * The five recorded stages of a fuel request. Stages that have not happened
 * are never shown as complete, and a rejection replaces the approval stage.
 */
export function FuelRequestProgress({
    request,
}: {
    request: FuelRequestViewModel;
}) {
    const status = request.status.value;
    const isRejected = status === 'rejected';
    const isWithdrawn = status === 'withdrawn';
    const isCancelled = status === 'cancelled';
    const lastCompleted = isRejected
        ? 1
        : isWithdrawn
          ? request.reviewed_at
              ? 1
              : 0
          : isCancelled
            ? request.verified_at
                ? 3
                : request.approved_at
                  ? 2
                  : request.reviewed_at
                    ? 1
                    : 0
            : (STAGE_INDEX[status] ?? 0);
    const current = isRejected
        ? 2
        : isWithdrawn || isCancelled
          ? -1
          : lastCompleted;
    const dates = [
        request.created_at ?? request.submitted_at,
        request.reviewed_at,
        request.approved_at,
        request.verified_at,
        request.logs?.[0]?.recorded_at,
    ];

    return (
        <section
            role="group"
            aria-label="Fuel request progress"
            className="relative"
        >
            <span
                aria-hidden="true"
                className="absolute top-3 right-[10%] left-[10%] h-0.5 bg-line-strong"
            />
            <span
                aria-hidden="true"
                className="absolute top-3 left-[10%] h-0.5 bg-ink"
                style={{ width: `${Math.max(lastCompleted, 0) * 20}%` }}
            />
            <ol className="relative grid grid-cols-5">
                {STAGES.map((stage, index) => {
                    const declined = isRejected && index === 2;
                    const completed = index <= lastCompleted;
                    const label = declined ? 'Declined' : stage;
                    const date = dates[index];
                    const state = declined
                        ? 'declined'
                        : completed
                          ? 'complete'
                          : isWithdrawn || isRejected || isCancelled
                            ? 'not reached'
                            : 'upcoming';

                    return (
                        <li
                            key={stage}
                            aria-current={
                                index === current ? 'step' : undefined
                            }
                            aria-label={`${label}: ${state}${date && (completed || declined) ? `, ${formatWhen(date)}` : ''}`}
                            className="flex min-w-0 flex-col items-center text-center"
                        >
                            <span
                                aria-hidden="true"
                                className={cn(
                                    'flex h-6 w-6 items-center justify-center rounded-full border-2 bg-surface',
                                    declined
                                        ? 'border-danger bg-danger text-danger-contrast'
                                        : index === current
                                          ? status === 'logged'
                                              ? 'border-success-strong bg-success-strong text-white'
                                              : 'border-ink bg-ink text-surface'
                                          : completed
                                            ? 'border-success-strong bg-surface text-success-strong'
                                            : 'border-line-strong text-ink-soft',
                                )}
                            >
                                {declined ? (
                                    <X className="h-3 w-3" />
                                ) : completed ? (
                                    <Check className="h-3 w-3" />
                                ) : null}
                            </span>
                            <span
                                aria-hidden="true"
                                className={cn(
                                    'mt-1.5 text-[11px] leading-tight font-medium',
                                    declined
                                        ? 'text-danger'
                                        : completed
                                          ? 'text-ink'
                                          : 'text-ink-soft',
                                )}
                            >
                                {label}
                            </span>
                        </li>
                    );
                })}
            </ol>
        </section>
    );
}
