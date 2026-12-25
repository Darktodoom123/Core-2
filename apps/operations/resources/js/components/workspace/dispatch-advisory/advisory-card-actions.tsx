import { Link } from '@inertiajs/react';
import { ArrowUpRight, Check, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui';
import { formatResourceCount } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type { DispatchAdvisoryCardState } from './use-dispatch-advisory-card';

export function AdvisoryCardActions({
    state,
}: {
    state: DispatchAdvisoryCardState;
}) {
    const {
        rec,
        busy,
        canReview,
        error,
        onRequest,
        onRetry,
        onReview,
        onReject,
        appliedNotice,
        embedded,
        manualUrl,
        pending,
        selectedPersonnelIds,
        selectedAssetIds,
        selectedPersonnelCount,
        selectedAssetCount,
        totalSelected,
        hasConflicts,
        expired,
        stale,
        ready,
        hasResources,
        retry,
        allowRequest,
    } = state;

    return (
        <>
            {ready && canReview && (
                <div className="space-y-2 pt-1">
                    {!hasResources ? (
                        <Button
                            variant={embedded ? 'secondary' : 'primary'}
                            className="w-full whitespace-normal shadow-xs transition-transform duration-150 ease-out active:scale-[0.98]"
                            onClick={() =>
                                onReview(selectedPersonnelIds, selectedAssetIds)
                            }
                        >
                            Review advisory
                        </Button>
                    ) : hasConflicts ? (
                        <Button
                            variant={embedded ? 'secondary' : 'primary'}
                            className="w-full whitespace-normal shadow-xs transition-transform duration-150 ease-out active:scale-[0.98]"
                            onClick={() =>
                                onReview(selectedPersonnelIds, selectedAssetIds)
                            }
                        >
                            Review suggested assignments
                        </Button>
                    ) : (
                        <Button
                            variant={embedded ? 'secondary' : 'primary'}
                            className="w-full whitespace-normal shadow-xs transition-transform duration-150 ease-out active:scale-[0.98]"
                            disabled={totalSelected === 0 || busy}
                            onClick={() => {
                                onReview(
                                    selectedPersonnelIds,
                                    selectedAssetIds,
                                );
                            }}
                        >
                            {totalSelected === 0
                                ? 'Review & apply selected'
                                : `Review & apply ${formatResourceCount(selectedPersonnelCount, selectedAssetCount)}`}
                        </Button>
                    )}
                    <Button
                        variant="quiet"
                        size="sm"
                        className="w-full transition-transform duration-150 ease-out active:scale-[0.98]"
                        onClick={onReject}
                        disabled={busy}
                    >
                        Decline suggestion
                    </Button>
                </div>
            )}
            {appliedNotice && (
                <div
                    role="status"
                    className="border-success-subtle flex items-center gap-2 rounded-xl border bg-success-soft/80 p-3 text-xs font-medium text-success-strong shadow-2xs"
                >
                    <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{appliedNotice}</span>
                </div>
            )}
            {!pending && !(expired || stale) && retry && (
                <Button
                    variant="secondary"
                    size="sm"
                    onClick={onRetry}
                    disabled={busy}
                    className="gap-2 shadow-2xs transition-transform duration-150 ease-out active:scale-[0.98]"
                >
                    <RefreshCw
                        className={cn(
                            'h-3.5 w-3.5',
                            busy && 'motion-safe:animate-spin',
                        )}
                        aria-hidden="true"
                    />
                    {rec?.status === 'failed'
                        ? 'Try again'
                        : 'Refresh suggestions'}
                </Button>
            )}
            {allowRequest && !(expired || stale) && (
                <Button
                    variant="quiet"
                    size="sm"
                    onClick={onRequest}
                    disabled={busy}
                    className="gap-2 transition-transform duration-150 ease-out active:scale-[0.98]"
                >
                    <RefreshCw
                        className={cn(
                            'h-3.5 w-3.5',
                            busy && 'motion-safe:animate-spin',
                        )}
                        aria-hidden="true"
                    />
                    {rec ? 'Request new suggestion' : 'Request now'}
                </Button>
            )}
            {!pending &&
                (rec?.status === 'failed' || rec?.status === 'rejected') &&
                manualUrl && (
                    <div>
                        <Link
                            href={manualUrl}
                            className="inline-flex min-h-11 items-center gap-1 text-xs font-medium text-brand-link hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        >
                            Assign resources manually
                            <ArrowUpRight
                                className="h-3 w-3"
                                aria-hidden="true"
                            />
                        </Link>
                    </div>
                )}
            {error && (
                <p role="alert" className="text-xs text-danger">
                    {error}
                </p>
            )}
        </>
    );
}
