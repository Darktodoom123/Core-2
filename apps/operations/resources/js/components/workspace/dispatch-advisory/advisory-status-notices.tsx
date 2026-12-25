import { Link } from '@inertiajs/react';
import { AlertTriangle, ArrowUpRight } from 'lucide-react';
import { Button } from '@/components/ui';
import type { DispatchAdvisoryCardState } from './use-dispatch-advisory-card';

export function AdvisoryStatusNotices({
    state,
}: {
    state: DispatchAdvisoryCardState;
}) {
    const {
        rec,
        busy,
        pollingStopped,
        onRefreshStatus,
        details,
        manualUrl,
        pending,
        conflicts,
        isProlonged,
        hideProposalContent,
    } = state;

    return (
        <>
            {pending && !isProlonged && (
                <div className="rounded-lg border border-line/70 bg-surface-subtle/50 p-3 text-xs text-ink-soft">
                    <p className="font-medium text-ink">
                        You don&apos;t have to wait
                    </p>
                    <p className="mt-0.5 leading-relaxed">
                        Assignments can be made manually at any time without
                        waiting for the suggestion.
                    </p>
                    {manualUrl && (
                        <div className="mt-2">
                            <Link
                                href={manualUrl}
                                className="inline-flex min-h-11 items-center gap-1 font-medium text-brand-link hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                            >
                                Assign resources manually
                                <ArrowUpRight
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                />
                            </Link>
                        </div>
                    )}
                </div>
            )}
            {pending && pollingStopped && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/30 bg-warning-soft/40 p-3 text-xs text-ink">
                    <p role="status">
                        Automatic status checks paused. Refresh to check the
                        latest proposal state.
                    </p>
                    {onRefreshStatus && (
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={onRefreshStatus}
                            disabled={busy}
                        >
                            Check status
                        </Button>
                    )}
                </div>
            )}
            {!hideProposalContent && conflicts.length > 0 && (
                <div className="flex items-start gap-2 rounded-lg bg-warning-soft p-3 text-xs text-warning-strong">
                    <AlertTriangle
                        className="mt-0.5 h-4 w-4 shrink-0"
                        aria-hidden="true"
                    />
                    <div className="min-w-0">
                        <p className="font-semibold">
                            Review these constraints
                        </p>
                        <ul className="mt-1 list-disc space-y-1 pl-4 break-words">
                            {conflicts.map((conflict, index) => (
                                <li key={index}>
                                    {typeof conflict === 'string'
                                        ? conflict
                                        : String(
                                              conflict.reason ??
                                                  conflict.message ??
                                                  'Review this constraint in the full advisory.',
                                          )}
                                </li>
                            ))}
                        </ul>
                    </div>
                </div>
            )}
            {!hideProposalContent &&
                rec &&
                (rec.response_summary || details) && (
                    <details className="group text-xs">
                        <summary className="cursor-pointer rounded py-2 font-medium text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring">
                            Why this suggestion?
                        </summary>
                        <div className="space-y-3 pt-1 leading-relaxed break-words text-ink-soft">
                            <p>
                                AI-generated explanation. Verify site, lifting,
                                and safety requirements before assigning.
                            </p>
                            {rec.response_summary && (
                                <p>{rec.response_summary}</p>
                            )}
                            {details}
                        </div>
                    </details>
                )}
        </>
    );
}
