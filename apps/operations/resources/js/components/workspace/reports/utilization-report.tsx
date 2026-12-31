import { Link } from '@inertiajs/react';
import { SegmentedTabs } from '@/components/ui/surface';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import {
    formatUsageMinutes,
    formatUtilizationPercent,
} from '@/components/workspace/fleet/asset-utilization';
import { ListPager } from '@/components/workspace/list-pager';
import type { UtilizationReportData } from './report-data.types';
import {
    ReportEmpty,
    ReportFigures,
    ReportStatus,
    reportSelectClass,
} from './report-parts';
import type { ReportDays } from './report-period';
import { useAddressParams } from './use-address-params';
import { useReportData } from './use-report-data';

type Row = UtilizationReportData['rows'][number];

const IDLE_REASONS: Record<NonNullable<Row['idle_reason']>, string> = {
    not_used: 'Scheduled but not used',
    not_scheduled: 'Not scheduled',
};

/** The bar stops at 100%; the real figure is written beside it. */
function utilizationText(row: {
    actual_percent: number | null;
    is_capped: boolean;
}): string {
    const real = formatUtilizationPercent(row.actual_percent);

    return row.is_capped ? `${real} (over the scheduled time)` : real;
}

/** Used time against scheduled time, for trucks or for cranes and equipment. */
export function UtilizationReport({
    days,
    group,
}: {
    days: ReportDays;
    group: 'fleet' | 'equipment';
}) {
    const { params, page, update } = useAddressParams();
    const chosen = params.get('scope');
    const scope =
        group === 'equipment'
            ? chosen === 'cranes'
                ? 'cranes'
                : 'equipment'
            : chosen === 'all'
              ? 'all'
              : 'fleet';
    const sort = params.get('sort') === 'lowest' ? 'lowest' : 'highest';
    const report = useReportData<UtilizationReportData>(
        `/operations/reports/utilization?from=${days.from}&to=${days.to}&scope=${scope}&sort=${sort}&page=${page}`,
    );
    const data = report.data;

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
                {group === 'equipment' && (
                    <SegmentedTabs
                        label="Equipment group"
                        mode="group"
                        value={scope}
                        onChange={(next) =>
                            update({ scope: next, list_page: null })
                        }
                        options={[
                            {
                                value: 'equipment',
                                label: 'Cranes & equipment',
                            },
                            { value: 'cranes', label: 'Cranes only' },
                        ]}
                    />
                )}
                <label className="flex items-center gap-2 text-sm text-ink">
                    Sort
                    <select
                        value={sort}
                        onChange={(event) =>
                            update({
                                sort: event.target.value,
                                list_page: null,
                            })
                        }
                        className={reportSelectClass}
                    >
                        <option value="highest">Most used first</option>
                        <option value="lowest">Least used first</option>
                    </select>
                </label>
            </div>

            <ReportStatus
                name="utilization"
                loading={report.loading}
                failure={report.failure}
                onRetry={report.reload}
            >
                {data?.unnamed_note && (
                    <p className="mb-4 rounded-md bg-warning-soft px-3 py-2 text-sm text-warning-strong">
                        {data.unnamed_note}.
                    </p>
                )}
                {data && data.rows.length === 0 && (
                    <ReportEmpty message="No units in this group." />
                )}
                {data && data.rows.length > 0 && (
                    <div className="space-y-4">
                        <p className="text-sm text-ink-soft">
                            Utilization is operating and driving time divided by
                            scheduled time inside these days.
                        </p>
                        <ReportFigures
                            figures={[
                                { label: 'Units', value: data.totals.units },
                                {
                                    label: 'Used',
                                    value: formatUsageMinutes(
                                        data.totals.used_minutes,
                                    ),
                                },
                                {
                                    label: 'Scheduled',
                                    value: formatUsageMinutes(
                                        data.totals.scheduled_minutes,
                                    ),
                                },
                                {
                                    label: 'Utilization',
                                    value: utilizationText(data.totals),
                                },
                                {
                                    label: 'Units not used',
                                    value: data.totals.idle_units,
                                },
                                {
                                    label: 'Used more than scheduled',
                                    value: data.totals.over_scheduled_units,
                                    note:
                                        data.totals.unscheduled_units > 0
                                            ? `Used without a schedule: ${data.totals.unscheduled_units}`
                                            : undefined,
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
                                        <TableHead>Unit</TableHead>
                                        <TableHead>Used</TableHead>
                                        <TableHead>Scheduled</TableHead>
                                        <TableHead>Utilization</TableHead>
                                        <TableHead>Idle</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {data.rows.map((row) => (
                                        <TableRow key={row.asset_id}>
                                            <TableCell label="Unit">
                                                <Link
                                                    href={`/?view=assets&asset=${row.asset_id}`}
                                                    className="font-semibold underline underline-offset-4"
                                                >
                                                    {row.asset_code}
                                                </Link>
                                                <span className="block text-xs text-ink-soft">
                                                    {row.asset_name}
                                                </span>
                                            </TableCell>
                                            <TableCell label="Used">
                                                {formatUsageMinutes(
                                                    row.used_minutes,
                                                )}
                                            </TableCell>
                                            <TableCell label="Scheduled">
                                                {formatUsageMinutes(
                                                    row.scheduled_minutes,
                                                )}
                                            </TableCell>
                                            <TableCell label="Utilization">
                                                {utilizationText(row)}
                                            </TableCell>
                                            <TableCell label="Idle">
                                                {row.idle_reason
                                                    ? IDLE_REASONS[
                                                          row.idle_reason
                                                      ]
                                                    : '—'}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                            <ListPager
                                page={data.meta}
                                shown={data.rows.length}
                                noun={['unit', 'units']}
                                label="Utilization pages"
                                pending={report.loading}
                                onPage={(next) =>
                                    update({ list_page: String(next) })
                                }
                            />
                        </div>
                    </div>
                )}
            </ReportStatus>
        </div>
    );
}
