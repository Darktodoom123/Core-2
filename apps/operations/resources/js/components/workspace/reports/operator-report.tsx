import { Link } from '@inertiajs/react';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { ListPager } from '@/components/workspace/list-pager';
import { formatDate } from '@/lib/formatters';
import { formatDurationMinutes } from './job-report-export';
import type { OperatorReportData } from './report-data.types';
import { followReportLink } from './report-link-focus';
import { ReportEmpty, ReportFigures, ReportStatus } from './report-parts';
import type { ReportDays } from './report-period';
import { useAddressParams } from './use-address-params';
import { useReportData } from './use-report-data';

const linkClass = 'font-semibold underline underline-offset-4';

const duration = (minutes: number) => formatDurationMinutes(minutes);

/** Who a link from the Overview was about; the server lists them first. */
const LISTED_FIRST: Record<string, string> = {
    expired: 'Operators with an expired qualification are listed first.',
    expiring: 'Operators with a qualification expiring soon are listed first.',
    none: 'Operators with no certificate or licence recorded are listed first.',
};

type Row = OperatorReportData['rows'][number];

/** Never "none expiring" for someone who has nothing on record to expire. */
function Qualifications({ row }: { row: Row }) {
    const licence =
        row.licence &&
        (row.licence.expires_at
            ? `Driver licence: valid until ${formatDate(row.licence.expires_at)}`
            : 'Driver licence: no expiry recorded');

    if (row.qualifications.length === 0) {
        const noneListed = row.has_credential
            ? 'None expiring'
            : 'None recorded';

        return row.credential_issue ? (
            <span className="text-danger-strong">{row.credential_issue}</span>
        ) : (
            (licence ?? noneListed)
        );
    }

    return (
        <>
            {row.qualifications.map((item, index) => (
                <span
                    key={index}
                    className={
                        item.is_expired
                            ? 'block text-danger-strong'
                            : 'block text-warning-strong'
                    }
                >
                    {item.name}: {item.is_expired ? 'expired' : 'expires'}{' '}
                    {formatDate(item.expires_at)}
                </span>
            ))}
            {licence && <span className="block">{licence}</span>}
            {row.credential_issue && (
                <span className="block text-danger-strong">
                    {row.credential_issue}
                </span>
            )}
            {!row.has_credential && (
                <span className="block text-danger-strong">
                    No certificate or licence recorded
                </span>
            )}
        </>
    );
}

export function OperatorReport({ days }: { days: ReportDays }) {
    const { params, page, update } = useAddressParams();
    const first = params.get('first') ?? '';
    const listedFirst = LISTED_FIRST[first];
    const report = useReportData<OperatorReportData>(
        `/operations/reports/operators?from=${days.from}&to=${days.to}&page=${page}${listedFirst ? `&first=${first}` : ''}`,
    );
    const data = report.data;
    const hours = (operatorId: number) =>
        `/?view=reports&report=hours&operator_id=${operatorId}&from=${days.from}&to=${days.to}`;

    return (
        <ReportStatus
            name="the operator report"
            loading={report.loading}
            failure={report.failure}
            onRetry={report.reload}
        >
            {data && data.rows.length === 0 && (
                <ReportEmpty message="There are no operators to report on." />
            )}
            {data && data.rows.length > 0 && (
                <div className="space-y-4">
                    <p className="text-sm text-ink-soft">
                        Jobs count by scheduled start and hours by shift start;
                        a job with two operators counts once in the totals.
                        Qualifications are as of today. Only people who are
                        Crane Operators now are listed; Duty hours has every
                        shift.
                    </p>
                    {listedFirst && (
                        <p className="text-sm font-semibold text-ink">
                            {listedFirst}
                        </p>
                    )}
                    <ReportFigures
                        figures={[
                            {
                                label: 'Jobs with an operator assigned',
                                value: data.totals.jobs_assigned,
                            },
                            {
                                label: 'Jobs completed',
                                value: data.totals.jobs_completed,
                            },
                            { label: 'Declined', value: data.totals.declines },
                            {
                                label: 'Operating time',
                                value: duration(data.totals.operating_minutes),
                            },
                            {
                                label: 'Days at 9 hours or more',
                                value: data.totals.days_at_warning,
                            },
                            {
                                label: 'Days at the 10-hour limit',
                                value: data.totals.days_at_cap,
                            },
                        ]}
                    />
                    <div className="overflow-hidden rounded-lg border border-line">
                        <Table
                            density="compact"
                            stack
                            containerClassName="rounded-none border-0"
                        >
                            <TableHeader>
                                <TableRow hoverable={false}>
                                    <TableHead>Operator</TableHead>
                                    <TableHead>Jobs done</TableHead>
                                    <TableHead>Declined</TableHead>
                                    <TableHead>Operating</TableHead>
                                    <TableHead>On duty</TableHead>
                                    <TableHead>Days 9h+ / 10h</TableHead>
                                    <TableHead>Qualifications</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {data.rows.map((row) => (
                                    <TableRow key={row.operator_id}>
                                        <TableCell label="Operator">
                                            <Link
                                                href={`/?view=assign&operator_open=${row.operator_id}`}
                                                className={linkClass}
                                            >
                                                {row.name}
                                            </Link>
                                            {!row.is_active && (
                                                <span className="block text-xs text-ink-soft">
                                                    Account inactive
                                                </span>
                                            )}
                                        </TableCell>
                                        <TableCell label="Jobs done">
                                            {row.jobs_completed} of{' '}
                                            {row.jobs_assigned}
                                        </TableCell>
                                        <TableCell label="Declined">
                                            {row.declines}
                                        </TableCell>
                                        <TableCell label="Operating">
                                            <Link
                                                href={hours(row.operator_id)}
                                                onClick={followReportLink(
                                                    hours(row.operator_id),
                                                )}
                                                className={linkClass}
                                            >
                                                {duration(
                                                    row.operating_minutes,
                                                )}
                                                <span className="sr-only">
                                                    , shifts of {row.name}
                                                </span>
                                            </Link>
                                        </TableCell>
                                        <TableCell label="On duty">
                                            {duration(row.on_duty_minutes)}
                                        </TableCell>
                                        <TableCell label="Days 9h+ / 10h">
                                            {row.days_at_warning} /{' '}
                                            {row.days_at_cap}
                                        </TableCell>
                                        <TableCell label="Qualifications">
                                            <Qualifications row={row} />
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                        <ListPager
                            page={data.meta}
                            shown={data.rows.length}
                            noun={['operator', 'operators']}
                            label="Operator report pages"
                            pending={report.loading}
                            onPage={(next) =>
                                update({ list_page: String(next) })
                            }
                        />
                    </div>
                </div>
            )}
        </ReportStatus>
    );
}
