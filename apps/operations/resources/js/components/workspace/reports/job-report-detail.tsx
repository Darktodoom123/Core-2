import { Link } from '@inertiajs/react';
import { AlertTriangle, Check, Copy } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { LocationLabel } from '@/components/location/location-label';
import { DetailPanel } from '@/components/ui';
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
    'rounded-sm font-medium text-ink underline underline-offset-4 hover:text-ink-soft focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden';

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
            <p className="rounded-md border border-line bg-surface-subtle/60 p-3 text-xs text-ink">
                <strong className="font-semibold">
                    No client sign-off recorded.
                </strong>{' '}
                Check the paper ticket or delivery slip.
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
                                    className="inline-flex min-h-11 items-center gap-1 rounded-sm font-mono hover:text-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden lg:min-h-8"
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
        <DetailPanel
            mode="docked"
            aria-label="Completion record details"
            referenceId={reportReference(report)}
            title={report.job?.title ?? reportReference(report)}
            closeLabel="Close record details"
            onClose={onClose}
            className="lg:w-full"
        >
            <div className="space-y-4 text-sm">
                {report.meter_flag && (
                    <section
                        aria-label="Meter reading warning"
                        className="rounded-lg border border-warning/40 bg-warning-soft px-3.5 py-3 text-xs text-ink"
                    >
                        <p className="inline-flex items-center gap-1.5 font-semibold text-warning-strong">
                            <AlertTriangle
                                className="h-3.5 w-3.5 shrink-0"
                                aria-hidden="true"
                            />
                            Meter below current
                        </p>
                        <p className="mt-1 leading-5 text-ink">
                            Kept on the record;{' '}
                            <span className="font-semibold">
                                {report.meter_flag.asset_code}
                            </span>{' '}
                            stayed at{' '}
                            <span className="font-semibold tabular-nums">
                                {report.meter_flag.current_meter_value.toLocaleString()}
                                {meterUnit(report.meter_flag.meter_type)
                                    ? ` ${meterUnit(report.meter_flag.meter_type)}`
                                    : ''}
                            </span>
                            . Check {report.meter_flag.asset_code}&apos;s meter
                            history in Fleet, or ask{' '}
                            {report.author?.name ?? 'the operator'} to re-submit
                            a corrected reading from the field app.
                        </p>
                        <div className="mt-2.5 flex flex-wrap gap-3">
                            <Link
                                href={`/?view=assets&asset=${report.meter_flag.asset_id}`}
                                className="font-semibold text-brand-link hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                            >
                                Open {report.meter_flag.asset_code} in Fleet →
                            </Link>
                            <Link
                                href={`/?view=reports&report=asset&asset_id=${report.meter_flag.asset_id}`}
                                className="font-semibold text-brand-link hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                            >
                                View asset weekly →
                            </Link>
                        </div>
                    </section>
                )}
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
            </div>
        </DetailPanel>
    );
}
