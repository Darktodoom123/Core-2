import { AlertTriangle, ClipboardCheck } from 'lucide-react';
import { DataPair, EmptyState, Panel } from '@/components/ui';
import { meterUnit } from '@/components/workspace/reports/job-report-export';
import { formatDateTime } from '@/lib/formatters';
import type { DispatchCompletionRecordViewModel } from '@/types/workspace';

const LINK_CLASS =
    'rounded-sm font-medium text-ink underline underline-offset-4 hover:text-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring';

function meterReading(record: DispatchCompletionRecordViewModel): string {
    if (record.ending_meter_value === null) {
        return 'Not recorded';
    }

    const unit = meterUnit(record.meter_type);

    return `${record.ending_meter_value.toLocaleString()}${unit ? ` ${unit}` : ''}`;
}

/** What the crew recorded when they completed the job: one record per job. */
export function CompletionRecordPanel({
    record,
    finished,
    canViewReports = true,
}: {
    record: DispatchCompletionRecordViewModel | null;
    /** The job is completed, so a missing record is worth pointing out. */
    finished: boolean;
    /** Reports links are hidden for roles (such as System Administrator) whose navigation hides Reports. */
    canViewReports?: boolean;
}) {
    if (record === null) {
        return finished ? (
            <Panel id="completion-record" className="overflow-hidden">
                <EmptyState
                    compact
                    icon={ClipboardCheck}
                    title="No completion record"
                    message="The crew completed this job without saving a record. Ask them for the ending meter and the site sign-off."
                />
            </Panel>
        ) : null;
    }

    const signer = [record.signer_name, record.signer_role]
        .filter(Boolean)
        .join(', ');

    return (
        <Panel id="completion-record" className="overflow-hidden">
            <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
                <div>
                    <h2 className="font-semibold text-ink">
                        Completion record
                    </h2>
                    <p className="mt-0.5 text-xs text-ink-soft">
                        {record.author
                            ? `Saved by ${record.author.name}`
                            : 'Saved'}
                        {record.submitted_at
                            ? `, ${formatDateTime(record.submitted_at)}`
                            : ''}
                    </p>
                </div>
                <ClipboardCheck
                    className="size-5 shrink-0 text-ink-soft"
                    aria-hidden="true"
                />
            </div>
            <div className="space-y-3 px-4 py-3 sm:px-5">
                {record.meter_flag && (
                    <div
                        role="note"
                        className="rounded-lg border border-warning/40 bg-warning-soft px-3 py-2.5 text-xs text-ink"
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
                                {record.meter_flag.asset_code}
                            </span>{' '}
                            stayed at{' '}
                            <span className="font-semibold tabular-nums">
                                {record.meter_flag.current_meter_value.toLocaleString()}
                                {meterUnit(record.meter_flag.meter_type)
                                    ? ` ${meterUnit(record.meter_flag.meter_type)}`
                                    : ''}
                            </span>
                            . Check its meter history in Fleet, or ask{' '}
                            {record.author?.name ?? 'the operator'} to re-submit
                            a corrected reading from the field app.
                        </p>
                        <div className="mt-2 flex flex-wrap gap-3">
                            <a
                                href={`/?view=assets&asset=${record.meter_flag.asset_id}`}
                                className="font-semibold text-brand-link hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                            >
                                Open {record.meter_flag.asset_code} in Fleet →
                            </a>
                            {canViewReports && (
                                <a
                                    href={`/?view=reports&report=asset&asset_id=${record.meter_flag.asset_id}`}
                                    className="font-semibold text-brand-link hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                >
                                    View asset weekly →
                                </a>
                            )}
                        </div>
                    </div>
                )}
                <dl className="divide-y divide-line">
                    <DataPair
                        label="Ending meter"
                        value={meterReading(record)}
                    />
                    <DataPair
                        label="Client sign-off"
                        value={
                            signer ? (
                                <>
                                    {signer}
                                    {record.signed_at && (
                                        <span className="block text-xs font-normal text-ink-soft">
                                            {`Signed ${formatDateTime(record.signed_at)}`}
                                        </span>
                                    )}
                                </>
                            ) : (
                                <span className="inline-flex items-center gap-1 text-warning-strong dark:text-warning-on-dark">
                                    <AlertTriangle
                                        className="size-3.5 shrink-0"
                                        aria-hidden="true"
                                    />
                                    Not recorded
                                </span>
                            )
                        }
                    />
                    <DataPair
                        label="Files"
                        value={
                            record.attachments_count === 0
                                ? 'None attached'
                                : `${record.attachments_count} attached`
                        }
                    />
                </dl>
                <div>
                    <h3 className="text-sm font-semibold text-ink">
                        Work done
                    </h3>
                    <p className="mt-1 text-sm leading-6 whitespace-pre-line text-ink-soft">
                        {record.work_summary}
                    </p>
                </div>
                {record.remarks && (
                    <div>
                        <h3 className="text-sm font-semibold text-ink">
                            Remarks
                        </h3>
                        <p className="mt-1 text-sm leading-6 whitespace-pre-line text-ink-soft">
                            {record.remarks}
                        </p>
                    </div>
                )}
                {canViewReports && (
                    <p className="border-t border-line pt-3 text-sm">
                        <a
                            href={`/operations?view=reports&job_report=${record.id}`}
                            className={LINK_CLASS}
                        >
                            Open the full record
                        </a>
                    </p>
                )}
            </div>
        </Panel>
    );
}
