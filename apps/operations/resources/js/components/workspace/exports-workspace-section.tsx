import { router, useForm } from '@inertiajs/react';
import {
    Clock,
    Download,
    DownloadCloud,
    FileSpreadsheet,
    FileText,
    Loader2,
    RefreshCw,
    X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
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
import { DateTimePicker } from '@/components/ui/date-time-picker';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { formatDateTime } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    ReportExportViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

interface ExportDatasetOption {
    value: string;
    label: string;
    description: string;
    formats: Array<'pdf' | 'csv'>;
}

const EXPORT_DATASETS: ExportDatasetOption[] = [
    {
        value: 'job_reports',
        label: 'Completion records',
        description: 'Job summaries, meters, client sign-off, and attachments.',
        formats: ['pdf', 'csv'],
    },
    {
        value: 'dispatches',
        label: 'Dispatch lifecycle',
        description: 'Scheduled, active, completed, and cancelled dispatches.',
        formats: ['pdf', 'csv'],
    },
    {
        value: 'fuel_logs',
        label: 'Fuel receipts & logs',
        description: 'Dispensed litres, burn-rate checks, and receipt reviews.',
        formats: ['pdf', 'csv'],
    },
    {
        value: 'weekly_fuel_consumption',
        label: 'Weekly fuel consumption summary',
        description: 'Weekly fuel totals and variance flags across units.',
        formats: ['pdf', 'csv'],
    },
    {
        value: 'maintenance_logs',
        label: 'Fleet maintenance',
        description:
            'Work orders, safety lockouts, and post-repair clearances.',
        formats: ['pdf', 'csv'],
    },
    {
        value: 'location_audit',
        label: 'Location audit',
        description: 'Recorded GPS check-ins and retention-window samples.',
        formats: ['csv'],
    },
    {
        value: 'daily_accomplishment',
        label: 'Daily accomplishment report (DAR)',
        description: 'Daily shift output, delays, and completed lifts.',
        formats: ['pdf', 'csv'],
    },
    {
        value: 'system_audit',
        label: 'System audit trail',
        description: 'Security, override, and lifecycle audit log entries.',
        formats: ['pdf', 'csv'],
    },
];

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

function isoDate(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');

    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const DATE_PRESETS: Array<{
    label: string;
    range: () => { from: string; to: string };
}> = [
    {
        label: 'Today',
        range: () => ({ from: isoDate(new Date()), to: isoDate(new Date()) }),
    },
    {
        label: 'Last 7 days',
        range: () => {
            const from = new Date();
            from.setDate(from.getDate() - 6);

            return { from: isoDate(from), to: isoDate(new Date()) };
        },
    },
    {
        label: 'This month',
        range: () => {
            const now = new Date();

            return {
                from: isoDate(new Date(now.getFullYear(), now.getMonth(), 1)),
                to: isoDate(now),
            };
        },
    },
    {
        label: 'Last month',
        range: () => {
            const now = new Date();

            return {
                from: isoDate(
                    new Date(now.getFullYear(), now.getMonth() - 1, 1),
                ),
                to: isoDate(new Date(now.getFullYear(), now.getMonth(), 0)),
            };
        },
    },
    { label: 'All time', range: () => ({ from: '', to: '' }) },
];

function GenerateExportCard({ showSystemAudit }: { showSystemAudit: boolean }) {
    const datasets = useMemo(
        () =>
            showSystemAudit
                ? EXPORT_DATASETS
                : EXPORT_DATASETS.filter((d) => d.value !== 'system_audit'),
        [showSystemAudit],
    );

    const form = useForm({
        export_type: 'job_reports',
        format: 'pdf',
        date_from: '',
        date_to: '',
    });

    const selectedDataset =
        datasets.find((d) => d.value === form.data.export_type) ?? datasets[0];

    const selectDataset = (dataset: ExportDatasetOption) => {
        const nextFormat = dataset.formats.includes(
            form.data.format as 'pdf' | 'csv',
        )
            ? form.data.format
            : dataset.formats[0];

        form.setData((data) => ({
            ...data,
            export_type: dataset.value,
            format: nextFormat,
        }));
    };

    const submit = (e: FormEvent) => {
        e.preventDefault();
        form.post('/operations/reports/exports', {
            preserveScroll: true,
        });
    };

    return (
        <div
            data-surface-card="true"
            className="elevation-1 min-w-0 rounded-xl border border-line bg-surface p-5"
        >
            <div className="border-b border-line pb-3.5">
                <h3 className="text-base font-semibold text-ink">
                    Generate report export
                </h3>
                <p className="mt-0.5 text-xs text-ink-soft">
                    Choose a dataset, format, and optional date window.
                </p>
            </div>

            <form onSubmit={submit} className="mt-4 space-y-5" noValidate>
                <fieldset className="space-y-2">
                    <legend className="text-xs font-semibold text-ink-soft">
                        Dataset ({datasets.length})
                    </legend>
                    <div className="space-y-1.5">
                        {datasets.map((dataset) => {
                            const active =
                                form.data.export_type === dataset.value;

                            return (
                                <label
                                    key={dataset.value}
                                    className={cn(
                                        'flex cursor-pointer items-start justify-between gap-3 rounded-lg border px-3 py-2.5 transition-colors',
                                        active
                                            ? 'border-row-selected-border bg-row-selected'
                                            : 'border-line bg-surface hover:bg-surface-subtle/60',
                                    )}
                                >
                                    <span className="flex min-w-0 items-start gap-2.5">
                                        <input
                                            type="radio"
                                            name="export_type"
                                            value={dataset.value}
                                            checked={active}
                                            onChange={() =>
                                                selectDataset(dataset)
                                            }
                                            className="mt-0.5 h-4 w-4 accent-[var(--color-brand)]"
                                        />
                                        <span className="min-w-0">
                                            <span className="block text-sm font-semibold text-ink">
                                                {dataset.label}
                                            </span>
                                            <span className="mt-0.5 block text-xs text-ink-soft">
                                                {dataset.description}
                                            </span>
                                        </span>
                                    </span>
                                    <span className="shrink-0 rounded-full bg-surface-inset px-2 py-0.5 font-mono text-[10px] font-semibold text-ink-soft uppercase">
                                        {dataset.formats.join(' · ')}
                                    </span>
                                </label>
                            );
                        })}
                    </div>
                    {form.errors.export_type && (
                        <p className="text-xs font-medium text-danger">
                            {form.errors.export_type}
                        </p>
                    )}
                </fieldset>

                <fieldset className="space-y-2">
                    <legend className="text-xs font-semibold text-ink-soft">
                        Format
                    </legend>
                    <div className="grid grid-cols-2 gap-2">
                        {(
                            [
                                {
                                    value: 'pdf',
                                    label: 'PDF document',
                                    hint: 'Printable report',
                                    icon: FileText,
                                },
                                {
                                    value: 'csv',
                                    label: 'CSV spreadsheet',
                                    hint: 'Excel & raw data',
                                    icon: FileSpreadsheet,
                                },
                            ] as const
                        ).map((opt) => {
                            const allowed = selectedDataset.formats.includes(
                                opt.value,
                            );
                            const active = form.data.format === opt.value;
                            const Icon = opt.icon;

                            return (
                                <button
                                    key={opt.value}
                                    type="button"
                                    disabled={!allowed}
                                    aria-pressed={active}
                                    onClick={() =>
                                        form.setData('format', opt.value)
                                    }
                                    className={cn(
                                        'flex items-start gap-2.5 rounded-lg border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:opacity-45',
                                        active
                                            ? 'border-row-selected-border bg-row-selected text-ink'
                                            : 'border-border-control bg-surface text-ink-soft hover:bg-surface-subtle/60 hover:text-ink',
                                    )}
                                >
                                    <Icon
                                        className={cn(
                                            'mt-0.5 h-4 w-4 shrink-0',
                                            active
                                                ? 'text-brand-strong'
                                                : 'text-ink-soft',
                                        )}
                                        aria-hidden="true"
                                    />
                                    <span className="min-w-0">
                                        <span className="block text-xs font-semibold text-ink">
                                            {opt.label}
                                        </span>
                                        <span className="block text-[11px] text-ink-soft">
                                            {opt.hint}
                                        </span>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                    {form.errors.format && (
                        <p className="text-xs font-medium text-danger">
                            {form.errors.format}
                        </p>
                    )}
                </fieldset>

                <div className="space-y-2.5">
                    <div
                        className="flex flex-wrap items-center gap-1.5"
                        role="group"
                        aria-label="Date range presets"
                    >
                        {DATE_PRESETS.map((preset) => {
                            const range = preset.range();
                            const active =
                                form.data.date_from === range.from &&
                                form.data.date_to === range.to;

                            return (
                                <button
                                    key={preset.label}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() =>
                                        form.setData((data) => ({
                                            ...data,
                                            date_from: range.from,
                                            date_to: range.to,
                                        }))
                                    }
                                    className={cn(
                                        'min-h-8 rounded-full border px-2.5 text-xs font-medium transition-colors',
                                        active
                                            ? 'border-brand bg-brand-soft font-semibold text-ink'
                                            : 'border-border-control bg-surface text-ink-soft hover:bg-surface-subtle hover:text-ink',
                                    )}
                                >
                                    {preset.label}
                                </button>
                            );
                        })}
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                        <DateTimePicker
                            id="m09-export-date-from"
                            label="Date from"
                            optional
                            value={form.data.date_from}
                            includeTime={false}
                            onChange={(value) =>
                                form.setData('date_from', value)
                            }
                            error={form.errors.date_from}
                            placeholder="Start date…"
                        />
                        <DateTimePicker
                            id="m09-export-date-to"
                            label="Date to"
                            optional
                            value={form.data.date_to}
                            includeTime={false}
                            onChange={(value) => form.setData('date_to', value)}
                            error={form.errors.date_to}
                            placeholder="End date…"
                        />
                    </div>
                </div>

                <Button
                    type="submit"
                    variant="primary"
                    className="w-full"
                    disabled={form.processing}
                >
                    <DownloadCloud className="h-4 w-4" aria-hidden="true" />
                    {form.processing ? 'Queuing export…' : 'Generate export'}
                </Button>
            </form>
        </div>
    );
}

function RequestExportForm({
    showSystemAudit,
    onDone,
}: {
    showSystemAudit: boolean;
    onDone: () => void;
}) {
    const form = useForm({
        export_type: 'job_reports',
        format: 'csv',
        date_from: '',
        date_to: '',
    });

    const submit = (e: FormEvent) => {
        e.preventDefault();
        form.post('/operations/reports/exports', {
            preserveScroll: true,
            onSuccess: () => {
                form.reset();
                onDone();
            },
        });
    };

    return (
        <Panel className="p-4 md:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3">
                <div>
                    <h4 className="text-base font-semibold text-ink">
                        New Asynchronous Data Export Request
                    </h4>
                    <p className="text-xs text-ink-soft">
                        Exports process in background jobs. Once ready, download
                        links stay active for 24 hours and export files are
                        deleted after 7 days.
                    </p>
                </div>
                <button
                    type="button"
                    onClick={onDone}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-ink-soft hover:bg-surface-subtle hover:text-ink"
                    aria-label="Close export form"
                >
                    <X className="h-4 w-4" />
                </button>
            </div>

            <form onSubmit={submit} className="mt-4 space-y-4" noValidate>
                <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                        <label className="block text-xs font-semibold text-ink">
                            Export dataset *
                        </label>
                        <select
                            value={form.data.export_type}
                            onChange={(e) =>
                                form.setData('export_type', e.target.value)
                            }
                            className="mt-1 h-11 w-full rounded-lg border border-border-control bg-surface px-3 text-sm focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring/20 focus-visible:outline-hidden lg:h-10"
                            required
                        >
                            <option value="job_reports">
                                Completion Records
                            </option>
                            <option value="dispatches">
                                Dispatch Lifecycle
                            </option>
                            <option value="fuel_logs">Fuel receipts</option>
                            <option value="weekly_fuel_consumption">
                                Weekly Fuel Consumption Summary
                            </option>
                            <option value="maintenance_logs">
                                Fleet Maintenance
                            </option>
                            <option value="location_audit">
                                Location Audit
                            </option>
                            {showSystemAudit && (
                                <option value="system_audit">
                                    System audit
                                </option>
                            )}
                            <option value="daily_accomplishment">
                                Daily Accomplishment Report (DAR)
                            </option>
                        </select>
                        {form.errors.export_type && (
                            <p className="mt-1 text-xs text-danger">
                                {form.errors.export_type}
                            </p>
                        )}
                    </div>

                    <div>
                        <label className="block text-xs font-semibold text-ink">
                            File format *
                        </label>
                        <select
                            value={form.data.format}
                            onChange={(e) =>
                                form.setData('format', e.target.value)
                            }
                            className="mt-1 h-11 w-full rounded-lg border border-border-control bg-surface px-3 text-sm focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring/20 focus-visible:outline-hidden lg:h-10"
                            required
                        >
                            <option value="csv">
                                CSV (Comma Separated Values)
                            </option>
                            <option value="pdf">
                                PDF (Printable Document)
                            </option>
                        </select>
                        {form.errors.format && (
                            <p className="mt-1 text-xs text-danger">
                                {form.errors.format}
                            </p>
                        )}
                    </div>
                </div>

                <div
                    className="flex flex-wrap items-center gap-1.5"
                    role="group"
                    aria-label="Date range presets"
                >
                    <span className="mr-1 text-xs font-semibold text-ink">
                        Date range
                    </span>
                    {DATE_PRESETS.map((preset) => {
                        const range = preset.range();
                        const active =
                            form.data.date_from === range.from &&
                            form.data.date_to === range.to;

                        return (
                            <button
                                key={preset.label}
                                type="button"
                                aria-pressed={active}
                                onClick={() =>
                                    form.setData((data) => ({
                                        ...data,
                                        date_from: range.from,
                                        date_to: range.to,
                                    }))
                                }
                                className={cn(
                                    'min-h-9 rounded-full border px-3 text-xs font-medium transition-colors',
                                    active
                                        ? 'border-brand bg-brand-soft font-semibold text-ink'
                                        : 'border-border-control text-ink-soft hover:bg-surface-subtle hover:text-ink',
                                )}
                            >
                                {preset.label}
                            </button>
                        );
                    })}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                    <DateTimePicker
                        id="export-date-from"
                        label="Date From"
                        optional
                        value={form.data.date_from}
                        includeTime={false}
                        onChange={(value) => form.setData('date_from', value)}
                        error={form.errors.date_from}
                        placeholder="Select start date…"
                    />
                    <DateTimePicker
                        id="export-date-to"
                        label="Date To"
                        optional
                        value={form.data.date_to}
                        includeTime={false}
                        onChange={(value) => form.setData('date_to', value)}
                        error={form.errors.date_to}
                        placeholder="Select end date…"
                    />
                </div>

                <div className="flex justify-end gap-3 border-t border-line pt-4">
                    <Button type="button" variant="secondary" onClick={onDone}>
                        Cancel
                    </Button>
                    <Button
                        type="submit"
                        variant="primary"
                        disabled={form.processing}
                    >
                        {form.processing
                            ? 'Queuing Export…'
                            : 'Generate export'}
                    </Button>
                </div>
            </form>
        </Panel>
    );
}

function ExpiryCountdown({
    expiresAt,
    isExpired,
}: {
    expiresAt: string | null;
    isExpired: boolean;
}) {
    const [remainingSec, setRemainingSec] = useState<number | null>(() => {
        if (!expiresAt) {
            return null;
        }

        const diff = Math.floor(
            (new Date(expiresAt).getTime() - Date.now()) / 1000,
        );

        return Math.max(0, diff);
    });

    useEffect(() => {
        if (remainingSec === null || remainingSec <= 0) {
            return;
        }

        const interval = window.setInterval(() => {
            setRemainingSec((prev) =>
                prev !== null ? Math.max(0, prev - 1) : null,
            );
        }, 1000);

        return () => window.clearInterval(interval);
    }, [remainingSec]);

    if (!expiresAt) {
        return <span className="text-ink-soft">24h upon completion</span>;
    }

    if (isExpired || (remainingSec !== null && remainingSec <= 0)) {
        return (
            <span className="inline-flex items-center gap-1 font-medium text-danger">
                <Clock className="h-3 w-3" />
                Expired
            </span>
        );
    }

    const remainingHours = Math.floor((remainingSec ?? 0) / 3600);
    const remainingMins = Math.floor(((remainingSec ?? 0) % 3600) / 60);

    return (
        <span
            className="inline-flex items-center gap-1 font-medium text-ink-soft"
            title={`Exact Expiry: ${new Date(expiresAt).toLocaleString()}`}
        >
            <Clock className="h-3 w-3 text-warning-strong" />
            {remainingHours > 0
                ? `${remainingHours}h ${remainingMins}m left`
                : `${remainingMins}m left`}
        </span>
    );
}
