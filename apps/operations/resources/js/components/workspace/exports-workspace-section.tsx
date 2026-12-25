import { router } from '@inertiajs/react';
import {
    Download,
    DownloadCloud,
    FileSpreadsheet,
    FileText,
    Loader2,
    RefreshCw,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
    Button,
    EmptyState,
    Panel,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { formatDateTime } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    ReportExportViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';
import {
    ExpiryCountdown,
    GenerateExportCard,
    RequestExportForm,
} from './exports-workspace-section.parts';

export function ExportsSurface({
    exports = [],
    capabilities,
    embedded = false,
}: {
    exports?: ReportExportViewModel[];
    capabilities: WorkspaceCapabilities;
    /** Compact layout for use inside the reports export dialog. */
    embedded?: boolean;
}) {
    const [showExportModal, setShowExportModal] = useState(false);
    const [retryingId, setRetryingId] = useState<string | null>(null);
    const [requestingAgainId, setRequestingAgainId] = useState<string | null>(
        null,
    );
    const [actionError, setActionError] = useState<string | null>(null);
    const [refreshing, setRefreshing] = useState(false);

    const stats = useMemo(() => {
        const total = exports.length;
        const completed = exports.filter(
            (e) => e.status.value === 'completed' && !e.is_expired,
        ).length;
        const processing = exports.filter((e) =>
            ['queued', 'processing'].includes(e.status.value),
        ).length;
        const failed = exports.filter(
            (e) => e.status.value === 'failed' || e.is_expired,
        ).length;

        return { total, completed, processing, failed };
    }, [exports]);

    // Auto-refresh when exports are queued or processing
    useEffect(() => {
        if (stats.processing === 0) {
            return;
        }

        const interval = window.setInterval(() => {
            router.reload({ only: ['reportExports'] });
        }, 4000);

        return () => window.clearInterval(interval);
    }, [stats.processing]);

    if (!capabilities.export_reports) {
        return null;
    }

    const handleRetry = (exp: ReportExportViewModel) => {
        if (!exp.can_retry || !exp.retry_url) {
            return;
        }

        setRetryingId(exp.id);
        setActionError(null);
        router.post(
            exp.retry_url,
            {},
            {
                preserveScroll: true,
                onError: (errors) => {
                    const first = Object.values(errors).find(Boolean);
                    setActionError(
                        typeof first === 'string'
                            ? first
                            : 'Could not retry this export.',
                    );
                },
                onFinish: () => setRetryingId(null),
            },
        );
    };

    const handleRequestAgain = (exp: ReportExportViewModel) => {
        setRequestingAgainId(exp.id);
        setActionError(null);
        const filters = exp.filters ?? {};
        router.post(
            '/operations/reports/exports',
            {
                export_type: exp.export_type.value,
                format: exp.format.toLowerCase(),
                ...filters,
            },
            {
                preserveScroll: true,
                onError: (errors) => {
                    const first = Object.values(errors).find(Boolean);
                    setActionError(
                        typeof first === 'string'
                            ? first
                            : 'Could not queue a fresh export.',
                    );
                },
                onFinish: () => setRequestingAgainId(null),
            },
        );
    };

    const handleRefresh = () => {
        setRefreshing(true);
        router.reload({
            only: ['reportExports'],
            onFinish: () => setRefreshing(false),
        });
    };

    // Full Penpot M09 2-column layout: Left "Generate report export" + Right "Recent exports"
    if (!embedded) {
        return (
            <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,460px)_minmax(0,1fr)]">
                <GenerateExportCard
                    showSystemAudit={Boolean(capabilities.view_audit)}
                />

                <div
                    data-surface-card="true"
                    className="elevation-1 min-w-0 overflow-clip rounded-xl border border-line bg-surface"
                >
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
                        <div className="min-w-0">
                            <h3 className="text-base font-semibold text-ink">
                                Recent exports
                            </h3>
                            <p className="mt-0.5 text-xs text-ink-soft">
                                Download links stay active for 24 hours; export
                                files expire after 7 days.
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            {stats.completed > 0 && (
                                <span className="rounded-full border border-line bg-surface-subtle px-2.5 py-0.5 text-xs font-semibold text-success-strong tabular-nums">
                                    {stats.completed} ready
                                </span>
                            )}
                            {stats.processing > 0 && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-info-soft px-2.5 py-0.5 text-xs font-semibold text-info-strong tabular-nums">
                                    <Loader2
                                        className="h-3 w-3 animate-spin"
                                        aria-hidden="true"
                                    />
                                    {stats.processing} processing
                                </span>
                            )}
                            {stats.failed > 0 && (
                                <span className="rounded-full bg-pill-neutral px-2.5 py-0.5 text-xs font-medium text-ink-soft tabular-nums">
                                    {stats.failed} failed / expired
                                </span>
                            )}
                            <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={handleRefresh}
                                disabled={refreshing}
                            >
                                <RefreshCw
                                    className={cn(
                                        'h-3.5 w-3.5',
                                        refreshing && 'animate-spin',
                                    )}
                                    aria-hidden="true"
                                />
                                Refresh
                            </Button>
                        </div>
                    </div>

                    {actionError && (
                        <p
                            role="alert"
                            className="border-b border-danger/30 bg-danger-soft px-5 py-2.5 text-xs font-medium text-danger-strong"
                        >
                            {actionError}
                        </p>
                    )}

                    {exports.length === 0 ? (
                        <EmptyState
                            compact
                            icon={FileSpreadsheet}
                            title="No export history yet"
                            message="Choose a dataset and format on the left to generate a CSV or PDF export in the background."
                        />
                    ) : (
                        <ul
                            aria-label="Recent report exports"
                            className="divide-y divide-line"
                        >
                            {exports.map((exp) => {
                                const isProcessing = [
                                    'queued',
                                    'processing',
                                ].includes(exp.status.value);
                                const isRetrying = retryingId === exp.id;
                                const isRequestingAgain =
                                    requestingAgainId === exp.id;
                                const canRetry = Boolean(
                                    exp.can_retry && exp.retry_url,
                                );
                                const rowLabel = `${exp.export_type.label} ${exp.format}`;

                                return (
                                    <li
                                        key={exp.id}
                                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                                    >
                                        <div className="flex min-w-0 flex-1 items-start gap-3">
                                            <span
                                                aria-hidden="true"
                                                className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-subtle text-ink-soft"
                                            >
                                                {exp.format === 'PDF' ? (
                                                    <FileText className="h-4 w-4" />
                                                ) : (
                                                    <FileSpreadsheet className="h-4 w-4 text-success-strong" />
                                                )}
                                            </span>
                                            <div className="min-w-0 flex-1">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="text-sm font-semibold text-ink">
                                                        {exp.export_type.label}
                                                    </span>
                                                    <span className="rounded-md bg-surface-inset px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink">
                                                        {exp.format}
                                                    </span>
                                                    <div className="inline-flex items-center gap-1">
                                                        {isProcessing && (
                                                            <Loader2
                                                                className="h-3 w-3 animate-spin text-info-strong"
                                                                aria-hidden="true"
                                                            />
                                                        )}
                                                        <CanonicalStatusBadge
                                                            status={exp.status}
                                                            size="sm"
                                                        />
                                                    </div>
                                                </div>
                                                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-soft tabular-nums">
                                                    <span>
                                                        {exp.created_at
                                                            ? formatDateTime(
                                                                  exp.created_at,
                                                              )
                                                            : 'Just now'}
                                                    </span>
                                                    {exp.row_count !== null && (
                                                        <>
                                                            <span aria-hidden="true">
                                                                ·
                                                            </span>
                                                            <span>
                                                                {exp.row_count.toLocaleString()}{' '}
                                                                rows
                                                            </span>
                                                        </>
                                                    )}
                                                    {exp.file_size_bytes !==
                                                        null && (
                                                        <>
                                                            <span aria-hidden="true">
                                                                ·
                                                            </span>
                                                            <span>
                                                                {(
                                                                    exp.file_size_bytes /
                                                                    1024
                                                                ).toFixed(
                                                                    1,
                                                                )}{' '}
                                                                KB
                                                            </span>
                                                        </>
                                                    )}
                                                    <span aria-hidden="true">
                                                        ·
                                                    </span>
                                                    <ExpiryCountdown
                                                        expiresAt={
                                                            exp.expires_at
                                                        }
                                                        isExpired={
                                                            exp.is_expired
                                                        }
                                                    />
                                                </p>
                                                {exp.error_message && (
                                                    <p className="mt-1 text-xs font-medium text-danger">
                                                        {exp.error_message}
                                                    </p>
                                                )}
                                            </div>
                                        </div>

                                        <div className="flex shrink-0 items-center gap-2">
                                            {exp.is_downloadable &&
                                            exp.can_download &&
                                            exp.download_url ? (
                                                <a
                                                    href={exp.download_url}
                                                    download
                                                    aria-label={`Download ${rowLabel}`}
                                                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-control bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                                >
                                                    <Download
                                                        className="h-3.5 w-3.5"
                                                        aria-hidden="true"
                                                    />
                                                    Download
                                                </a>
                                            ) : exp.is_downloadable ? (
                                                <span
                                                    className="text-xs font-medium text-ink-soft"
                                                    title="Only the export owner or a system administrator can download this file."
                                                >
                                                    Owner or admin only
                                                </span>
                                            ) : null}

                                            {canRetry && (
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="secondary"
                                                    aria-label={`Retry ${rowLabel}`}
                                                    onClick={() =>
                                                        handleRetry(exp)
                                                    }
                                                    disabled={isRetrying}
                                                >
                                                    <RefreshCw
                                                        className={cn(
                                                            'h-3.5 w-3.5',
                                                            isRetrying &&
                                                                'animate-spin',
                                                        )}
                                                        aria-hidden="true"
                                                    />
                                                    {isRetrying
                                                        ? 'Retrying…'
                                                        : 'Retry'}
                                                </Button>
                                            )}

                                            {exp.is_expired && (
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="secondary"
                                                    aria-label={`Request again ${rowLabel}`}
                                                    onClick={() =>
                                                        handleRequestAgain(exp)
                                                    }
                                                    disabled={isRequestingAgain}
                                                >
                                                    <DownloadCloud
                                                        className="h-3.5 w-3.5"
                                                        aria-hidden="true"
                                                    />
                                                    {isRequestingAgain
                                                        ? 'Queuing…'
                                                        : 'Request again'}
                                                </Button>
                                            )}
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-4">
            {/* Heading & Trigger */}
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h3 className="text-sm font-bold text-ink">
                        Background exports
                    </h3>
                    <p className="text-xs text-ink-soft">
                        Full CSV or PDF exports for any dataset and date range,
                        generated in the background. Download links stay active
                        for 24 hours; export files are deleted after 7 days.
                    </p>
                </div>
                <Button
                    variant={showExportModal ? 'secondary' : 'primary'}
                    size="sm"
                    onClick={() => setShowExportModal(!showExportModal)}
                >
                    <DownloadCloud className="h-4 w-4" />
                    {showExportModal
                        ? 'Close export form'
                        : 'Request data export'}
                </Button>
            </div>

            {stats.total > 0 && (
                <div className="flex flex-wrap gap-2 text-xs">
                    <span className="rounded-full bg-surface-subtle px-2.5 py-1 text-ink-soft">
                        {stats.total} requested
                    </span>
                    <span className="rounded-full border border-line bg-surface-subtle px-2.5 py-1 font-semibold text-success-strong">
                        {stats.completed} ready
                    </span>
                    {stats.processing > 0 && (
                        <span className="rounded-full bg-info-soft px-2.5 py-1 font-semibold text-info-strong">
                            {stats.processing} processing
                        </span>
                    )}
                    {stats.failed > 0 && (
                        <span className="rounded-full bg-surface-subtle px-2.5 py-1 text-ink-soft">
                            {stats.failed} failed / expired
                        </span>
                    )}
                </div>
            )}

            {showExportModal && (
                <RequestExportForm
                    showSystemAudit={Boolean(capabilities.view_audit)}
                    onDone={() => setShowExportModal(false)}
                />
            )}

            {actionError && (
                <p
                    role="alert"
                    className="rounded-lg border border-danger/30 bg-danger-soft px-3.5 py-2 text-xs font-medium text-danger-strong"
                >
                    {actionError}
                </p>
            )}

            {exports.length === 0 ? (
                <Panel>
                    <EmptyState
                        compact
                        icon={FileSpreadsheet}
                        title="No export history found"
                        message="Requested background CSV and PDF data exports will appear here with live progress, file sizes, and secure download links. Files are deleted after 7 days."
                    />
                </Panel>
            ) : (
                <Panel className="overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 font-semibold text-ink">
                        <span>
                            Export Tasks &amp; Downloads ({exports.length})
                        </span>
                        {stats.processing > 0 && (
                            <span className="inline-flex items-center gap-1.5 text-xs text-info-strong">
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                {stats.processing} processing…
                            </span>
                        )}
                    </div>
                    <Table
                        containerClassName="border-0 rounded-none"
                        aria-label="Export tasks table"
                    >
                        <TableHeader>
                            <TableRow>
                                <TableHead>Dataset type</TableHead>
                                <TableHead>Format</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead>Rows</TableHead>
                                <TableHead>File size</TableHead>
                                <TableHead>Expiry (24h Window)</TableHead>
                                <TableHead>Requested at</TableHead>
                                <TableHead className="text-right">
                                    Action
                                </TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {exports.map((exp) => {
                                const isProcessing = [
                                    'queued',
                                    'processing',
                                ].includes(exp.status.value);
                                const isRetrying = retryingId === exp.id;
                                const isRequestingAgain =
                                    requestingAgainId === exp.id;
                                const canRetry = Boolean(
                                    exp.can_retry && exp.retry_url,
                                );
                                const rowLabel = `${exp.export_type.label} ${exp.format}`;

                                return (
                                    <TableRow key={exp.id}>
                                        <TableCell className="font-medium text-ink">
                                            <div className="flex items-center gap-2">
                                                {exp.format === 'PDF' ? (
                                                    <FileText className="h-4 w-4 text-ink-soft" />
                                                ) : (
                                                    <FileSpreadsheet className="h-4 w-4 text-success-strong" />
                                                )}
                                                <span>
                                                    {exp.export_type.label}
                                                </span>
                                            </div>
                                        </TableCell>

                                        <TableCell>
                                            <span className="inline-flex items-center rounded-md bg-surface-inset px-2 py-0.5 font-mono text-xs font-semibold text-ink">
                                                {exp.format}
                                            </span>
                                        </TableCell>

                                        <TableCell>
                                            <div className="flex items-center gap-1.5">
                                                {isProcessing && (
                                                    <Loader2 className="h-3 w-3 animate-spin text-info-strong" />
                                                )}
                                                <CanonicalStatusBadge
                                                    status={exp.status}
                                                />
                                            </div>
                                            {exp.error_message && (
                                                <p className="mt-0.5 max-w-xs text-xs text-danger">
                                                    {exp.error_message}
                                                </p>
                                            )}
                                        </TableCell>

                                        <TableCell className="text-ink-soft">
                                            {exp.row_count !== null
                                                ? exp.row_count.toLocaleString()
                                                : '—'}
                                        </TableCell>

                                        <TableCell className="text-ink-soft">
                                            {exp.file_size_bytes !== null
                                                ? `${(exp.file_size_bytes / 1024).toFixed(1)} KB`
                                                : '—'}
                                        </TableCell>

                                        <TableCell className="text-xs">
                                            <ExpiryCountdown
                                                expiresAt={exp.expires_at}
                                                isExpired={exp.is_expired}
                                            />
                                        </TableCell>

                                        <TableCell className="text-xs text-ink-soft">
                                            {exp.created_at
                                                ? formatDateTime(exp.created_at)
                                                : '—'}
                                        </TableCell>

                                        <TableCell className="text-right">
                                            <div className="flex items-center justify-end gap-2">
                                                {exp.is_downloadable &&
                                                exp.can_download &&
                                                exp.download_url ? (
                                                    <a
                                                        href={exp.download_url}
                                                        download
                                                        aria-label={`Download ${rowLabel}`}
                                                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border-control bg-surface px-2.5 py-1 text-xs font-semibold text-ink hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                                    >
                                                        <Download className="h-3.5 w-3.5" />
                                                        Download
                                                    </a>
                                                ) : exp.is_downloadable ? (
                                                    <span
                                                        className="inline-flex min-h-9 items-center px-2.5 text-xs font-medium text-ink-soft"
                                                        title="Only the export owner or a system administrator can download this file."
                                                    >
                                                        Owner or system admin
                                                        only
                                                    </span>
                                                ) : null}

                                                {canRetry && (
                                                    <button
                                                        type="button"
                                                        aria-label={`Retry ${rowLabel}`}
                                                        onClick={() =>
                                                            handleRetry(exp)
                                                        }
                                                        disabled={isRetrying}
                                                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border-control px-2.5 py-1 text-xs font-semibold text-ink hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:opacity-60"
                                                    >
                                                        <RefreshCw
                                                            className={cn(
                                                                'h-3.5 w-3.5',
                                                                isRetrying &&
                                                                    'animate-spin',
                                                            )}
                                                        />
                                                        {isRetrying
                                                            ? 'Retrying…'
                                                            : 'Retry'}
                                                    </button>
                                                )}

                                                {exp.is_expired && (
                                                    <button
                                                        type="button"
                                                        aria-label={`Request again ${rowLabel}`}
                                                        onClick={() =>
                                                            handleRequestAgain(
                                                                exp,
                                                            )
                                                        }
                                                        disabled={
                                                            isRequestingAgain
                                                        }
                                                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border-control px-2.5 py-1 text-xs font-semibold text-ink hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:opacity-60"
                                                    >
                                                        <DownloadCloud className="h-3.5 w-3.5" />
                                                        {isRequestingAgain
                                                            ? 'Queuing…'
                                                            : 'Request again'}
                                                    </button>
                                                )}
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                </Panel>
            )}
        </div>
    );
}
