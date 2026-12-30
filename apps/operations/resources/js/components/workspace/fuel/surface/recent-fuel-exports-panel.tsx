import { router } from '@inertiajs/react';
import { Download, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui';
import { keepPageOnFailure } from '@/lib/background-check';
import { formatDateTime } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type { ReportExportViewModel } from '@/types/workspace';

const FUEL_EXPORT_TYPES = new Set(['fuel_logs', 'weekly_fuel_consumption']);

const FUEL_EXPORT_STATUS_TONE: Record<string, string> = {
    completed: 'border border-line bg-surface-subtle text-success-strong',
    failed: 'bg-danger-soft text-danger-strong',
    expired: 'bg-surface-subtle text-ink-soft',
    queued: 'bg-warning-soft text-warning-strong',
    processing: 'bg-warning-soft text-warning-strong',
};

export function RecentFuelExportsPanel({
    exports,
}: {
    exports: ReportExportViewModel[];
}) {
    const [refreshing, setRefreshing] = useState(false);
    const [retryingId, setRetryingId] = useState<string | null>(null);
    const [retryError, setRetryError] = useState<string | null>(null);
    const fuelExports = exports.filter((item) =>
        FUEL_EXPORT_TYPES.has(item.export_type.value),
    );
    const hasPending = fuelExports.some((item) =>
        ['queued', 'processing'].includes(item.status.value),
    );

    useEffect(() => {
        if (!hasPending) {
            return;
        }

        const interval = window.setInterval(() => {
            router.reload({ only: ['reportExports'], ...keepPageOnFailure });
        }, 4000);

        return () => window.clearInterval(interval);
    }, [hasPending]);

    const handleRefresh = () => {
        setRefreshing(true);
        router.reload({
            only: ['reportExports'],
            onFinish: () => setRefreshing(false),
        });
    };

    const handleRetry = (item: ReportExportViewModel) => {
        if (!item.can_retry || !item.retry_url) {
            return;
        }

        setRetryingId(item.id);
        setRetryError(null);
        router.post(
            item.retry_url,
            {},
            {
                preserveScroll: true,
                onError: (errors) => {
                    const first = Object.values(errors).find(Boolean);
                    setRetryError(
                        typeof first === 'string'
                            ? first
                            : 'Could not retry this fuel export.',
                    );
                },
                onFinish: () => setRetryingId(null),
            },
        );
    };

    return (
        <section
            aria-labelledby="recent-fuel-exports-heading"
            data-surface-card="true"
            className="elevation-1 overflow-clip rounded-xl border border-line bg-surface"
        >
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
                <h2
                    id="recent-fuel-exports-heading"
                    className="text-sm font-semibold text-ink"
                >
                    Recent fuel exports
                </h2>
                <Button
                    type="button"
                    variant="quiet"
                    size="sm"
                    className="gap-1.5"
                    onClick={handleRefresh}
                    disabled={refreshing}
                >
                    <RefreshCw
                        className={cn(
                            'size-3.5',
                            refreshing &&
                                'animate-spin motion-reduce:animate-none',
                        )}
                        aria-hidden="true"
                    />
                    Check status
                </Button>
            </div>

            {retryError && (
                <p
                    role="alert"
                    className="border-b border-danger/30 bg-danger-soft px-4 py-2 text-xs font-medium text-danger-strong"
                >
                    {retryError}
                </p>
            )}

            {fuelExports.length === 0 ? (
                <p className="px-4 py-3 text-xs text-ink-soft">
                    Your fuel log and weekly summary exports appear here when
                    they are ready to download.
                </p>
            ) : (
                <ul className="divide-y divide-line">
                    {fuelExports.map((item) => {
                        const canRetry = Boolean(
                            item.can_retry && item.retry_url,
                        );
                        const isRetrying = retryingId === item.id;
                        const label = `${item.export_type.label} ${item.format}`;

                        return (
                            <li
                                key={item.id}
                                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
                            >
                                <div className="min-w-0">
                                    <p className="font-medium text-ink">
                                        {item.export_type.label} · {item.format}{' '}
                                        <span
                                            className={cn(
                                                'ml-1 rounded px-1.5 py-0.5 align-middle text-xs font-semibold',
                                                FUEL_EXPORT_STATUS_TONE[
                                                    item.status.value
                                                ] ??
                                                    FUEL_EXPORT_STATUS_TONE.expired,
                                            )}
                                        >
                                            {item.status.label}
                                        </span>
                                    </p>
                                    {item.period_label && (
                                        <p className="text-xs text-ink">
                                            {`Period: ${item.period_label}`}
                                        </p>
                                    )}
                                    <p className="text-xs text-ink-soft">
                                        {item.error_message ??
                                            (item.created_at
                                                ? formatDateTime(
                                                      item.created_at,
                                                  )
                                                : 'Preparing in the background')}
                                    </p>
                                </div>
                                <div className="flex shrink-0 items-center gap-2">
                                    {item.can_download && item.download_url && (
                                        <a
                                            href={item.download_url}
                                            download
                                            aria-label={`Download ${label}`}
                                            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-line-strong px-3 text-xs font-semibold text-ink hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                        >
                                            <Download
                                                className="size-3.5"
                                                aria-hidden="true"
                                            />
                                            Download
                                        </a>
                                    )}
                                    {canRetry && (
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            size="sm"
                                            aria-label={`Retry ${label}`}
                                            onClick={() => handleRetry(item)}
                                            disabled={isRetrying}
                                        >
                                            <RefreshCw
                                                className={cn(
                                                    'size-3.5',
                                                    isRetrying &&
                                                        'animate-spin motion-reduce:animate-none',
                                                )}
                                                aria-hidden="true"
                                            />
                                            {isRetrying ? 'Retrying…' : 'Retry'}
                                        </Button>
                                    )}
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
}
