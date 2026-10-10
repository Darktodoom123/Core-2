import { AlertTriangle, Check, Copy, X } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { LocationLabel } from '@/components/location/location-label';
import { Button } from '@/components/ui';
import { formatWhen, formatWorkWindow, humanize } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    JobReportViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';
import {
    downloadJobReportsCsv,
    formatDurationMinutes,
    jobReportPdfUrl,
    jobReportsExportFilename,
    meterUnit,
    reportDurationMinutes,
} from './job-report-export';
import { hasSignOff, reportReference } from './report-helpers';

const LINK_CLASS =
    'rounded-sm font-medium text-brand-strong underline underline-offset-4 hover:text-ink focus-visible:ring-2 focus-visible:ring-brand-strong focus-visible:outline-hidden';

function Fact({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2 py-1">
            <dt className="text-ink-soft">{label}</dt>
            <dd className="min-w-0 break-words text-ink">{children}</dd>
        </div>
    );
}

function Heading({ children }: { children: ReactNode }) {
    return <h3 className="text-sm font-semibold text-ink">{children}</h3>;
}

function elapsedLabel(report: JobReportViewModel): string {
    if (!report.started_at) {
        return 'Not recorded';
    }

    if (!report.ended_at) {
        return 'In progress';
    }

    const minutes = reportDurationMinutes(report);

    return minutes === null
        ? 'Not recorded'
        : `${formatDurationMinutes(minutes)} (${formatWorkWindow(report.started_at, report.ended_at)})`;
}

function SignOff({ report }: { report: JobReportViewModel }) {
    if (!hasSignOff(report)) {
        return (
            <p className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning-soft/40 p-3 text-xs text-ink">
                <AlertTriangle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning-strong dark:text-warning-on-dark"
                    aria-hidden="true"
                />
                <span>
                    <strong className="font-semibold">
                        No client sign-off recorded.
                    </strong>{' '}
                    Check the paper ticket or delivery slip.
                </span>
            </p>
        );
    }

    return (
        <dl>
            <Fact label="Client sign-off">
                {[report.signer_name, report.signer_role]
                    .filter(Boolean)
                    .join(', ')}
                <span className="block text-xs text-ink-soft">
                    {report.signed_at
                        ? `Signed ${formatWhen(report.signed_at)}`
                        : ''}
                </span>
            </Fact>
        </dl>
    );
}

function Files({ report }: { report: JobReportViewModel }) {
    const [copiedId, setCopiedId] = useState<number | null>(null);

    const copy = (id: number, checksum: string) => {
        void navigator.clipboard?.writeText(checksum);
        setCopiedId(id);
        window.setTimeout(() => setCopiedId(null), 2000);
    };

    if (report.attachments.length === 0) {
        return (
            <dl>
                <Fact label="Files">None attached</Fact>
            </dl>
        );
    }

    return (
        <div className="space-y-1.5">
            <Heading>{`Files (${report.attachments.length})`}</Heading>
            <ul className="divide-y divide-line">
                {report.attachments.map((file) => (
                    <li key={file.id} className="py-1.5 text-xs">
                        <a
                            href={file.download_url}
                            download
                            aria-label={`Download ${file.original_filename}`}
                            className={cn(LINK_CLASS, 'text-sm break-all')}
                        >
                            {file.original_filename}
                        </a>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-ink-soft">
                            <span>
                                {(file.size_bytes / 1024).toFixed(1)} KB
                            </span>
                            {file.checksum_sha256 && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        copy(file.id, file.checksum_sha256)
                                    }
                                    title="Copy the full SHA-256 checksum"
                                    className="inline-flex min-h-8 items-center gap-1 rounded-sm font-mono hover:text-ink focus-visible:ring-2 focus-visible:ring-brand-strong focus-visible:outline-hidden"
                                >
                                    {copiedId === file.id ? (
                                        <>
                                            <Check
                                                className="h-3 w-3 text-success-strong"
                                                aria-hidden="true"
                                            />
                                            Copied
                                        </>
                                    ) : (
                                        <>
                                            {`SHA-256 ${file.checksum_sha256.slice(0, 10)}…`}
                                            <Copy
                                                className="h-3 w-3"
                                                aria-hidden="true"
                                            />
                                        </>
                                    )}
                                </button>
                            )}
                        </span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

/** Delays, inspections and fuel linked to the job, one line each. */
function Linked({ report }: { report: JobReportViewModel }) {
    const delays = report.delay_logs ?? [];
    const dvirs = report.cross_references?.associated_dvirs ?? [];
    const fuel = report.cross_references?.associated_fuel_requests ?? [];

    return (
        <dl>
            <Fact label="Delays">
                {delays.length === 0 ? (
                    'None logged'
                ) : (
                    <ul>
                        {delays.map((delay) => (
                            <li key={delay.id}>
                                {humanize(
                                    delay.standby_reason || delay.duty_status,
                                )}
                                {delay.duration_minutes != null
                                    ? `, ${delay.duration_minutes} min`
                                    : delay.ended_at
                                      ? ''
                                      : ', ongoing'}
                                {delay.is_demurrage_billable && (
                                    <span className="text-ink-soft">
                                        {' '}
                                        · billable demurrage
                                    </span>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </Fact>
            {dvirs.length > 0 && (
                <Fact label="Inspections">
                    {dvirs
                        .map(
                            (dvir) =>
                                `${dvir.reference} (${dvir.has_defects ? 'defect flagged' : 'passed'})`,
                        )
                        .join(', ')}
                </Fact>
            )}
            {fuel.length > 0 && (
                <Fact label="Fuel">
                    {fuel
                        .map(
                            (item) =>
                                `${item.reference} (${item.quantity_litres} L)`,
                        )
                        .join(', ')}
                </Fact>
            )}
        </dl>
    );
}

export interface JobReportDetailProps {
    report: JobReportViewModel;
    capabilities: WorkspaceCapabilities;
    onClose?: () => void;
}

/**
 * The selected completion record beside the list: what the crew recorded when
 * they completed the job, and the evidence behind it.
 */
export function JobReportDetail({
    report,
    capabilities,
    onClose,
}: JobReportDetailProps) {
    return (
        <section
            aria-label="Completion record details"
            className="space-y-4 bg-surface p-4 text-sm"
        >
            <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-soft">
                        <span className="font-mono font-medium">
                            {reportReference(report)}
                        </span>
                    </div>
                    <h2 className="mt-1 text-base font-semibold text-ink">
                        {report.job?.title ?? reportReference(report)}
                    </h2>
                </div>
                {onClose && (
                    <Button
                        size="iconSm"
                        variant="quiet"
                        aria-label="Close record details"
                        className="hidden shrink-0 lg:inline-flex"
                        onClick={onClose}
                    >
                        <X className="h-4 w-4" aria-hidden="true" />
                    </Button>
                )}
            </div>

            <dl>
                <Fact label="Filed by">
                    {report.author?.name ?? 'Unknown'},{' '}
                    {report.submitted_at
                        ? formatWhen(report.submitted_at)
                        : 'time not recorded'}
                </Fact>
                <Fact label="Elapsed">{elapsedLabel(report)}</Fact>
                <Fact label="Ending meter">
                    {report.ending_meter_value != null
                        ? `${report.ending_meter_value.toLocaleString()} ${meterUnit(report.meter_type)}`.trim()
                        : 'Not recorded'}
                </Fact>
                <Fact label="Site check-in">
                    <LocationLabel
                        latitude={report.latitude}
                        longitude={report.longitude}
                        place={report.place}
                        emptyLabel="Not recorded"
                        showIcon={false}
                    />
                </Fact>
            </dl>

            <SignOff report={report} />

            <div className="space-y-1">
                <Heading>Work summary</Heading>
                <p className="whitespace-pre-line text-ink">
                    {report.work_summary}
                </p>
            </div>
            {report.remarks && (
                <div className="space-y-1">
                    <Heading>Remarks</Heading>
                    <p className="whitespace-pre-line text-ink">
                        {report.remarks}
                    </p>
                </div>
            )}

            <Linked report={report} />
            <Files report={report} />

            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line pt-3 text-sm">
                <span className="text-ink-soft">Download:</span>
                <a
                    href={jobReportPdfUrl(report.id)}
                    download
                    className={LINK_CLASS}
                >
                    PDF
                </a>
                {capabilities.export_reports && (
                    <button
                        type="button"
                        className={LINK_CLASS}
                        onClick={() =>
                            downloadJobReportsCsv(
                                [report],
                                jobReportsExportFilename(
                                    `report-${report.id}`,
                                    'csv',
                                ),
                            )
                        }
                    >
                        CSV
                    </button>
                )}
                <a
                    href={`/operations/dispatch-jobs/${report.dispatch_job_id}`}
                    className={cn(LINK_CLASS, 'ml-auto')}
                >
                    Open dispatch
                </a>
            </p>
        </section>
    );
}
