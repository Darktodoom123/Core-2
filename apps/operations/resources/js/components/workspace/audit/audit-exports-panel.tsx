import { router } from '@inertiajs/react';
import { Download, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui';
import { keepPageOnFailure } from '@/lib/background-check';
import { formatDateTime } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type { ReportExportViewModel } from '@/types/workspace';

const STATUS_TONE: Record<string, string> = {
    completed: 'border border-line bg-surface-subtle text-success-strong',
    failed: 'bg-danger-soft text-danger-strong',
    expired: 'bg-surface-subtle text-ink-soft',
    queued: 'bg-warning-soft text-warning-strong',
    processing: 'bg-warning-soft text-warning-strong',
};

/** Where administrators collect the exports they queued from this page. */
export function AuditExportsPanel({
    exports,
}: {
    exports: ReportExportViewModel[];
}) {
    const [refreshing, setRefreshing] = useState(false);
    const [retryingId, setRetryingId] = useState<string | null>(null);
    const [retryError, setRetryError] = useState<string | null>(null);
    const auditExports = exports.filter(
        (item) => item.export_type.value === 'system_audit',
    );
    const hasPending = auditExports.some((item) =>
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

    const refresh = () => {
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
                            : 'Could not retry this audit export.',
                    );
                },
                onFinish: () => setRetryingId(null),
            },
        );
    };

    return (
        <section
            aria-labelledby="audit-exports-heading"
            data-surface-card="true"
            className="elevation-1 overflow-clip rounded-xl border border-border-raised bg-surface"
        >
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
                <h2
                    id="audit-exports-heading"
                    className="text-sm font-semibold text-ink"
                >
                    Your audit exports
                </h2>
                <Button
                    type="button"
                    variant="quiet"
                    size="sm"
                    className="gap-1.5"
                    onClick={refresh}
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

            {auditExports.length === 0 ? (
                <p className="px-4 py-3 text-sm text-ink-soft">
                    Exports you queue appear here with a download link when they
                    are ready.
                </p>
            ) : (
                <ul className="divide-y divide-line">
                    {auditExports.map((item) => {
                        const canRetry = Boolean(
                            item.can_retry && item.retry_url,
                        );
                        const isRetrying = retryingId === item.id;
                        const itemLabel = `${item.export_type.label} ${item.format}`;

                        return (
                            <li
                                key={item.id}
                                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
                            >
                                <div className="min-w-0">
                                    <p className="font-medium text-ink">
                                        {item.format} ·{' '}
                                        {item.created_at
                                            ? formatDateTime(item.created_at)
                                            : 'Queued'}
                                        <span
                                            className={cn(
                                                'ml-2 rounded px-1.5 py-0.5 align-middle text-xs font-semibold',
                                                STATUS_TONE[
                                                    item.status.value
                                                ] ?? STATUS_TONE.expired,
                                            )}
                                        >
                                            {item.status.label}
                                        </span>
                                    </p>
                                    <p className="text-xs text-ink-soft">
                                        {item.error_message ??
                                            (item.row_count !== null
                                                ? `${item.row_count.toLocaleString()} events`
                                                : 'Preparing in the background')}
                                    </p>
                                </div>
                                <div className="flex shrink-0 items-center gap-2">
                                    {item.can_download && item.download_url && (
                                        <a
                                            href={item.download_url}
                                            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-line-strong px-3 text-xs font-semibold text-ink hover:bg-surface-subtle focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden md:min-h-9"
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
                                            aria-label={`Retry ${itemLabel}`}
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
