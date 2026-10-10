import { CheckCircle2, Download, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui';
import { buttonVariants } from '@/components/ui/button';
import { ExportsSurface } from '@/components/workspace/exports-workspace-section';
import { cn } from '@/lib/utils';
import type {
    JobReportViewModel,
    ReportExportViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';
import {
    downloadJobReportsCsv,
    JOB_REPORT_PACKET_LIMIT,
    jobReportsExportFilename,
    jobReportsPacketUrl,
} from './job-report-export';

export interface JobReportExportDialogProps {
    exports: ReportExportViewModel[];
    capabilities: WorkspaceCapabilities;
    /** The reports on the current page of the list. */
    visibleReports: JobReportViewModel[];
    /** Every report matching the list's filters, across all pages. */
    matchingTotal: number;
    onClose: () => void;
}

/**
 * Instant CSV or PDF of the reports on this page, plus background exports
 * for any date range.
 */
export function JobReportExportDialog({
    exports,
    capabilities,
    visibleReports,
    matchingTotal,
    onClose,
}: JobReportExportDialogProps) {
    const [notice, setNotice] = useState<string | null>(null);
    const count = visibleReports.length;
    const packetCount = Math.min(count, JOB_REPORT_PACKET_LIMIT);
    const scope =
        matchingTotal > count
            ? `The ${count} reports on this page, of ${matchingTotal} matching. Queue a background export below for all of them.`
            : `${count} ${count === 1 ? 'report' : 'reports'} in this list.`;

    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                onClose();
            }
        };

        window.addEventListener('keydown', onKey);

        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    return (
        <div
            className="fixed inset-0 z-[90] flex items-end justify-center bg-ink/40 sm:items-center sm:p-4"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) {
                    onClose();
                }
            }}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="export-dialog-title"
                className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-t-lg border border-line bg-surface shadow-xl sm:rounded-lg"
            >
                <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3">
                    <h2
                        id="export-dialog-title"
                        className="text-base font-semibold text-ink"
                    >
                        Export records
                    </h2>
                    <Button
                        size="iconSm"
                        variant="quiet"
                        aria-label="Close export dialog"
                        autoFocus
                        onClick={onClose}
                    >
                        <X className="h-4 w-4" aria-hidden="true" />
                    </Button>
                </div>

                <div className="space-y-5 p-4">
                    <section aria-labelledby="instant-export-title">
                        <h3
                            id="instant-export-title"
                            className="text-sm font-semibold text-ink"
                        >
                            Download now
                        </h3>
                        <p className="mt-0.5 text-xs text-ink-soft">{scope}</p>
                        <div className="mt-3 flex flex-wrap gap-2 text-sm">
                            <Button
                                size="sm"
                                variant="secondary"
                                disabled={count === 0}
                                onClick={() => {
                                    downloadJobReportsCsv(
                                        visibleReports,
                                        jobReportsExportFilename('view', 'csv'),
                                    );
                                    setNotice(
                                        `Downloaded ${count} ${count === 1 ? 'report' : 'reports'} as CSV.`,
                                    );
                                }}
                            >
                                <Download
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                />
                                {`Download CSV (${count})`}
                            </Button>
                            {count > 0 ? (
                                <a
                                    href={jobReportsPacketUrl(
                                        visibleReports.map((r) => r.id),
                                    )}
                                    download
                                    onClick={() =>
                                        setNotice(
                                            'Making the PDF; the download starts in a moment.',
                                        )
                                    }
                                    className={cn(
                                        buttonVariants({
                                            size: 'sm',
                                            variant: 'secondary',
                                        }),
                                        'text-sm',
                                    )}
                                >
                                    <Download
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                    />
                                    {`Download PDF (${packetCount})`}
                                </a>
                            ) : (
                                <Button size="sm" variant="secondary" disabled>
                                    <Download
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                    />
                                    Download PDF (0)
                                </Button>
                            )}
                        </div>
                        <p className="mt-2 text-xs text-ink-soft">
                            CSV has one row per report. The PDF has one page per
                            report
                            {count > JOB_REPORT_PACKET_LIMIT
                                ? `, up to the first ${JOB_REPORT_PACKET_LIMIT}`
                                : ''}
                            .
                        </p>
                        {notice && (
                            <p
                                role="status"
                                className="mt-2 flex items-center gap-1.5 text-xs text-ink-soft"
                            >
                                <CheckCircle2
                                    className="h-3.5 w-3.5 text-success-strong"
                                    aria-hidden="true"
                                />
                                {notice}
                            </p>
                        )}
                    </section>

                    <div className="border-t border-line pt-4">
                        <ExportsSurface
                            exports={exports}
                            capabilities={capabilities}
                            embedded
                        />
                    </div>
                </div>
            </div>
        </div>
    );
}
