import { Link } from '@inertiajs/react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui';
import { formatDateTime } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import { ExpiryCountdown } from './advisory-card-parts';
import type { DispatchAdvisoryCardState } from './use-dispatch-advisory-card';

export function AdvisoryCardSummary({
    state,
}: {
    state: DispatchAdvisoryCardState;
}) {
    const {
        rec,
        busy,
        canRetry,
        onRequest,
        onRetry,
        manualUrl,
        expiresAt,
        expired,
        stale,
        title,
        description,
        canRefreshExpired,
    } = state;

    return (
        <div
            className={cn(
                'transition-all duration-150',
                expired || stale
                    ? 'rounded-lg border border-line bg-surface-subtle/40 p-3 shadow-2xs'
                    : '',
            )}
        >
            <div className="flex items-start gap-2.5">
                {(expired || stale) && (
                    <span
                        className="mt-1 h-2 w-2 shrink-0 rounded-full bg-warning-strong ring-2 ring-warning-strong/20"
                        aria-hidden="true"
                    />
                )}
                <div className="min-w-0 flex-1">
                    <div role="status" aria-live="polite" aria-atomic="true">
                        <h4 className="text-xs font-semibold text-ink">
                            {title}
                        </h4>
                        <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">
                            {description}
                        </p>
                    </div>
                    {rec && (rec.generated_at || rec.expires_at) && (
                        <p className="mt-2 text-[11px] text-ink-soft tabular-nums">
                            {rec.generated_at
                                ? `Generated ${formatDateTime(rec.generated_at)}`
                                : 'Generation time unavailable'}
                            {rec.expires_at &&
                                (rec.status === 'pending_review' ||
                                    rec.status === 'expired') && (
                                    <>
                                        {' · '}
                                        {expired ? (
                                            `Expired ${formatDateTime(rec.expires_at)}`
                                        ) : (
                                            <>
                                                {`Expires ${formatDateTime(rec.expires_at)}`}
                                                {expiresAt !== null &&
                                                    Number.isFinite(
                                                        expiresAt,
                                                    ) && (
                                                        <ExpiryCountdown
                                                            key={expiresAt}
                                                            expiresAtMs={
                                                                expiresAt
                                                            }
                                                        />
                                                    )}
                                            </>
                                        )}
                                    </>
                                )}
                        </p>
                    )}
                    {canRefreshExpired && (
                        <div className="mt-2.5">
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={canRetry ? onRetry : onRequest}
                                disabled={busy}
                                aria-label="Refresh suggestions"
                                className="w-full justify-center gap-2 text-xs font-medium"
                            >
                                <RefreshCw
                                    className={cn(
                                        'h-3.5 w-3.5 shrink-0',
                                        busy && 'motion-safe:animate-spin',
                                    )}
                                    aria-hidden="true"
                                />
                                Refresh suggestions
                            </Button>
                            {manualUrl && (
                                <Link
                                    href={manualUrl}
                                    className="mt-2 inline-flex min-h-11 items-center font-medium text-brand-link underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                >
                                    Assign resources manually
                                </Link>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
