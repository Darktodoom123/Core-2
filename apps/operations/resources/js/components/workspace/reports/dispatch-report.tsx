import { Link } from '@inertiajs/react';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { formatUsageMinutes } from '@/components/workspace/fleet/asset-utilization';
import { ListPager } from '@/components/workspace/list-pager';
import { formatDateTime } from '@/lib/formatters';
import type { DispatchReportData } from './report-data.types';
import {
    ReportEmpty,
    ReportFigures,
    ReportStatus,
    reportSelectClass,
} from './report-parts';
import { periodLabel } from './report-period';
import type { ReportDays } from './report-period';
import { useAddressParams } from './use-address-params';
import { useReportData } from './use-report-data';

export const OUTCOME_FILTERS: ReadonlyArray<readonly [string, string]> = [
    ['all', 'All scheduled'],
    ['completed', 'Completed'],
    ['on_time', 'On time'],
    ['late', 'Finished late'],
    ['after_delay', 'Finished in time after a delay'],
    ['not_judged', 'Completed, times not recorded'],
    ['delayed', 'Delayed'],
    ['cancelled', 'Cancelled'],
    ['open', 'Still open'],
];

type Row = DispatchReportData['rows'][number];

function reason(row: Row): string {
    const reasons = row.cancellation_reason
        ? [row.cancellation_reason]
        : row.delay_reasons;

    if (reasons.length > 0) {
        return reasons.join(', ');
    }

    return row.is_delayed || row.outcome.value === 'cancelled'
        ? 'Not recorded'
        : '—';
}

/** Scheduled work of the days: on time, late, delayed and cancelled, with reasons. */
export function DispatchReport({ days }: { days: ReportDays }) {
    const { params, page, update } = useAddressParams();
    const outcome =
        OUTCOME_FILTERS.find(
            ([value]) => value === params.get('outcome'),
        )?.[0] ?? 'all';
    const report = useReportData<DispatchReportData>(
        `/operations/reports/dispatch?from=${days.from}&to=${days.to}&outcome=${outcome}&page=${page}`,
    );
    const data = report.data;
    const label = periodLabel(days.from, days.to);

    return (
        <ReportStatus
            name="dispatch results"
            loading={report.loading}
            failure={report.failure}
            onRetry={report.reload}
        >
            {data && data.totals.scheduled === 0 && (
                <ReportEmpty
                    message={`No dispatch was scheduled to start ${label}. Choose other days.`}
                />
            )}
            {data && data.totals.scheduled > 0 && (
                <div className="space-y-4">
                    <p className="text-sm text-ink-soft">{data.definition}</p>
                    <ReportFigures
                        figures={[
                            {
                                label: 'Scheduled',
                                value: data.totals.scheduled,
                            },
                            {
                                label: 'Completed',
                                value: data.totals.completed,
                            },
                            {
                                label: 'On time',
                                value: data.totals.on_time,
                                note:
                                    data.totals.on_time_percent === null
                                        ? 'No completed job can be judged'
                                        : `${data.totals.on_time_percent}% of completed jobs with times`,
                            },
                            { label: 'Delayed', value: data.totals.delayed },
                            {
                                label: 'Cancelled',
                                value: data.totals.cancelled,
                            },
                            { label: 'Still open', value: data.totals.open },
                        ]}
                    />

                    {data.reasons.length > 0 && (
                        <section aria-labelledby="delay-reasons-title">
                            <h3
                                id="delay-reasons-title"
                                className="mb-2 text-sm font-semibold text-ink"
                            >
                                Why jobs were delayed
                            </h3>
                            <Table density="compact" stack>
                                <TableHeader>
                                    <TableRow hoverable={false}>
                                        <TableHead>Reason</TableHead>
                                        <TableHead>Jobs</TableHead>
                                        <TableHead>Reported delay</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {data.reasons.map((item) => (
                                        <TableRow key={item.reason}>
                                            <TableCell label="Reason">
                                                {item.label}
                                            </TableCell>
                                            <TableCell label="Jobs">
                                                {item.jobs}
                                            </TableCell>
                                            <TableCell label="Reported delay">
                                                {item.minutes === null
                                                    ? 'Not recorded'
                                                    : formatUsageMinutes(
                                                          item.minutes,
                                                      )}
                                                {item.minutes !== null &&
                                                    item.reports_without_minutes >
                                                        0 &&
                                                    ` (${item.reports_without_minutes} without a time)`}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </section>
                    )}

                    <section aria-label="Dispatches" className="space-y-2">
                        <label className="flex flex-wrap items-center gap-2 text-sm text-ink">
                            Show
                            <select
                                value={outcome}
                                onChange={(event) =>
                                    update({
                                        outcome:
                                            event.target.value === 'all'
                                                ? null
                                                : event.target.value,
                                        list_page: null,
                                    })
                                }
                                className={reportSelectClass}
                            >
                                {OUTCOME_FILTERS.map(([value, text]) => (
                                    <option key={value} value={value}>
                                        {text}
                                    </option>
                                ))}
                            </select>
                        </label>
                        {data.rows.length === 0 ? (
                            <ReportEmpty message="No dispatch in these days matches this choice." />
                        ) : (
                            <div className="overflow-hidden rounded-lg border border-line">
                                <Table
                                    density="compact"
                                    stack
                                    containerClassName="rounded-none border-0"
                                >
                                    <TableHeader>
                                        <TableRow hoverable={false}>
                                            <TableHead>Dispatch</TableHead>
                                            <TableHead>Client</TableHead>
                                            <TableHead>
                                                Scheduled start
                                            </TableHead>
                                            <TableHead>Result</TableHead>
                                            <TableHead>Reason</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {data.rows.map((row) => (
                                            <TableRow key={row.id}>
                                                <TableCell label="Dispatch">
                                                    <Link
                                                        href={`/operations/dispatch-jobs/${row.id}?${new URLSearchParams({ return_to: window.location.pathname + window.location.search })}`}
                                                        className="font-semibold underline underline-offset-4"
                                                    >
                                                        {row.reference}
                                                    </Link>
                                                    <span className="block text-xs text-ink-soft">
                                                        {row.title ??
                                                            'No title'}
                                                    </span>
                                                </TableCell>
                                                <TableCell label="Client">
                                                    {row.client ??
                                                        'Not recorded'}
                                                </TableCell>
                                                <TableCell label="Scheduled start">
                                                    {formatDateTime(
                                                        row.scheduled_start,
                                                    )}
                                                </TableCell>
                                                <TableCell label="Result">
                                                    {row.outcome.label}
                                                    {row.late_minutes !==
                                                        null && (
                                                        <span className="block text-xs text-warning-strong">
                                                            {formatUsageMinutes(
                                                                row.late_minutes,
                                                            )}{' '}
                                                            late
                                                        </span>
                                                    )}
                                                </TableCell>
                                                <TableCell label="Reason">
                                                    {reason(row)}
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                                <ListPager
                                    page={data.meta}
                                    shown={data.rows.length}
                                    noun={['dispatch', 'dispatches']}
                                    label="Dispatch result pages"
                                    pending={report.loading}
                                    onPage={(next) =>
                                        update({ list_page: String(next) })
                                    }
                                />
                            </div>
                        )}
                    </section>
                </div>
            )}
        </ReportStatus>
    );
}
