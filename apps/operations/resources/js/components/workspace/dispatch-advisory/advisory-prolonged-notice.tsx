import { Link } from '@inertiajs/react';
import { AlertTriangle, ArrowUpRight, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';
import type { DispatchAdvisoryCardState } from './use-dispatch-advisory-card';

export function AdvisoryProlongedNotice({
    state,
}: {
    state: DispatchAdvisoryCardState;
}) {
    const {
        busy,
        pollingStopped,
        onRetry,
        onRefreshStatus,
        manualUrl,
        isProlonged,
        expired,
        stale,
        hasResources,
        retry,
    } = state;

    return (
        <>
            {isProlonged && (
                <div
                    role="alert"
                    className="border-warning-subtle rounded-lg border bg-warning-soft p-3 text-xs text-warning-strong"
                >
                    <div className="flex items-start gap-2">
                        <AlertTriangle
                            className="mt-0.5 h-4 w-4 shrink-0"
                            aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                            <p className="font-semibold">
                                Taking longer than expected
                            </p>
                            <p className="mt-1 leading-relaxed text-ink-soft">
                                The queue worker may be busy. You can continue
                                waiting, retry the check, or assign resources
                                manually.
                            </p>
                            <div className="mt-2.5 flex flex-wrap items-center gap-2">
                                {retry ? (
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        onClick={onRetry}
                                        disabled={busy}
                                        className="gap-1.5"
                                    >
                                        <RefreshCw
                                            className={cn(
                                                'h-3.5 w-3.5',
                                                busy &&
                                                    'motion-safe:animate-spin',
                                            )}
                                            aria-hidden="true"
                                        />
                                        Retry check
                                    </Button>
                                ) : (
                                    onRefreshStatus &&
                                    !pollingStopped && (
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            size="sm"
                                            onClick={onRefreshStatus}
                                            disabled={busy}
                                            className="gap-1.5"
                                        >
                                            <RefreshCw
                                                className={cn(
                                                    'h-3.5 w-3.5',
                                                    busy &&
                                                        'motion-safe:animate-spin',
                                                )}
                                                aria-hidden="true"
                                            />
                                            Check status
                                        </Button>
                                    )
                                )}
                                {manualUrl && (
                                    <Link
                                        href={manualUrl}
                                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-ink hover:underline"
                                    >
                                        Assign manually
                                        <ArrowUpRight
                                            className="h-3 w-3"
                                            aria-hidden="true"
                                        />
                                    </Link>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}
            {(expired || stale) && hasResources && (
                <p className="rounded-lg bg-surface-subtle p-3 text-xs text-ink-soft">
                    The previous proposal is hidden because its resource check
                    is no longer current.
                </p>
            )}
        </>
    );
}
