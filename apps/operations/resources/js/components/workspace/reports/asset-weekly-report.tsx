import {
    AlertCircle,
    CalendarDays,
    ChevronLeft,
    ChevronRight,
    ClipboardCheck,
    Download,
    FileSpreadsheet,
    FileText,
    Fuel,
    Loader2,
    Truck,
    Users,
    Wrench,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { EmptyState, Panel, UtilizationMeter } from '@/components/ui';
import { buttonVariants } from '@/components/ui/button';
import { pumpTimeSource } from '@/components/workspace/fuel/fuel-helpers';
import { cn } from '@/lib/utils';
import {
    EMPTY,
    assetWeeklyDownloadUrl,
    fetchAssetWeeklyReport,
    hours,
    humanizeRole,
    litres,
    peso,
    when,
} from './asset-weekly-report.helpers';
import { DataTable, Section, Tile } from './asset-weekly-report.parts';
import type {
    AssetOption,
    AssetWeeklyReport,
} from './asset-weekly-report.types';
export type { AssetWeeklyReport } from './asset-weekly-report.types';
export { assetWeeklyDownloadUrl } from './asset-weekly-report.helpers';

export function AssetWeeklyReportView({
    initialAssetId = null,
    initialWeek = '',
    longerDays,
}: {
    initialAssetId?: number | null;
    /** Any day of the week to open on; '' is this week. */
    initialWeek?: string;
    /** The chosen days in words, when they run past that week. */
    longerDays?: string;
}) {
    const [assets, setAssets] = useState<AssetOption[]>([]);
    const [assetId, setAssetId] = useState<number | null>(initialAssetId);
    const [week, setWeek] = useState<string>(initialWeek);
    const [report, setReport] = useState<AssetWeeklyReport | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    // Selection changes go through here so the loading state flips in the
    // event, not inside the fetch effect.
    const select = (nextAssetId: number | null, nextWeek: string) => {
        setLoading(true);
        setError(null);
        setAssetId(nextAssetId);
        setWeek(nextWeek);
    };

    useEffect(() => {
        const controller = new AbortController();

        fetchAssetWeeklyReport(assetId, week, controller.signal)
            .then((payload) => {
                setAssets(payload.assets);
                setReport(payload.report);
                setError(null);
            })
            .catch((e: unknown) => {
                if (controller.signal.aborted) {
                    return;
                }

                setReport(null);
                setError(
                    e instanceof Error
                        ? e.message
                        : 'Could not load the report.',
                );
            })
            .finally(() => {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            });

        return () => controller.abort();
    }, [assetId, week]);

    return (
        <div className="space-y-5">
            {/* Controls */}
            <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-3 shadow-2xs lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <label className="relative flex items-center">
                        <span className="sr-only">Asset</span>
                        <Truck className="pointer-events-none absolute left-3 h-4 w-4 text-ink-soft" />
                        <select
                            aria-label="Asset"
                            value={assetId ?? ''}
                            onChange={(e) =>
                                select(
                                    e.target.value
                                        ? Number(e.target.value)
                                        : null,
                                    week,
                                )
                            }
                            className="h-11 w-full appearance-none rounded-lg border border-line bg-surface-subtle pr-8 pl-9 text-sm font-medium text-ink focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring/20 focus-visible:outline-hidden sm:w-80"
                        >
                            <option value="">Choose an asset…</option>
                            {assets.map((asset) => (
                                <option key={asset.id} value={asset.id}>
                                    {asset.code} — {asset.name}
                                </option>
                            ))}
                        </select>
                    </label>

                    <div
                        className="flex items-center gap-1"
                        role="group"
                        aria-label="Week"
                    >
                        <button
                            type="button"
                            onClick={() =>
                                report && select(assetId, report.week.previous)
                            }
                            disabled={!report}
                            aria-label="Previous week"
                            className="flex h-11 w-11 items-center justify-center rounded-lg border border-line text-ink-soft hover:bg-surface-subtle hover:text-ink disabled:opacity-40"
                        >
                            <ChevronLeft className="h-4 w-4" />
                        </button>
                        <label className="relative flex items-center">
                            <span className="sr-only">Jump to week</span>
                            <CalendarDays className="pointer-events-none absolute left-3 h-4 w-4 text-ink-soft" />
                            <input
                                type="date"
                                value={report?.week.start ?? week}
                                onChange={(e) =>
                                    select(assetId, e.target.value)
                                }
                                className="h-11 rounded-lg border border-line bg-surface-subtle pr-2 pl-9 text-sm text-ink focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring/20 focus-visible:outline-hidden"
                            />
                        </label>
                        <button
                            type="button"
                            onClick={() =>
                                report && select(assetId, report.week.next)
                            }
                            disabled={!report}
                            aria-label="Next week"
                            className="flex h-11 w-11 items-center justify-center rounded-lg border border-line text-ink-soft hover:bg-surface-subtle hover:text-ink disabled:opacity-40"
                        >
                            <ChevronRight className="h-4 w-4" />
                        </button>
                        <button
                            type="button"
                            onClick={() => select(assetId, '')}
                            className="h-11 rounded-lg px-3 text-xs font-semibold text-ink hover:bg-surface-subtle focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                        >
                            This week
                        </button>
                    </div>
                </div>

                {report && (
                    <div className="flex flex-wrap items-center gap-2">
                        <a
                            href={assetWeeklyDownloadUrl(
                                report.asset.id,
                                report.week.start,
                                'pdf',
                            )}
                            download
                            className={buttonVariants({
                                size: 'sm',
                                variant: 'primary',
                            })}
                        >
                            <FileText className="h-3.5 w-3.5" />
                            Download PDF
                        </a>
                        <a
                            href={assetWeeklyDownloadUrl(
                                report.asset.id,
                                report.week.start,
                                'csv',
                            )}
                            download
                            className={buttonVariants({
                                size: 'sm',
                                variant: 'secondary',
                            })}
                        >
                            <FileSpreadsheet className="h-3.5 w-3.5" />
                            Download CSV
                        </a>
                    </div>
                )}
            </div>

            {longerDays && week === initialWeek && (
                <p className="text-sm text-ink-soft">
                    {`You chose ${longerDays}. This report covers one week, so it opened on the first week of those days.`}
                </p>
            )}

            {error ? (
                <Panel className="p-6">
                    <div
                        className="flex items-start gap-2 text-sm text-danger-strong"
                        role="alert"
                    >
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        {error}
                    </div>
                </Panel>
            ) : loading && !report ? (
                <Panel className="flex items-center justify-center gap-2 p-10 text-sm text-ink-soft">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading…
                </Panel>
            ) : !report ? (
                <Panel className="p-8">
                    <EmptyState
                        icon={Truck}
                        title="Choose an asset"
                        message="See one crane or truck's week: fuel dispensed and cost, who operated it and when, jobs, completion records, inspections and work orders — then download it as PDF or CSV."
                    />
                </Panel>
            ) : (
                <div
                    className={cn(
                        'space-y-5 transition-opacity',
                        loading && 'opacity-60',
                    )}
                    aria-busy={loading}
                >
                    <AssetWeeklyReportBody report={report} />
                </div>
            )}
        </div>
    );
}

export function AssetWeeklyReportBody({
    report,
}: {
    report: AssetWeeklyReport;
}) {
    const { asset, week, summary: s } = report;

    return (
        <>
            <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                    <p className="text-xs font-semibold tracking-wide text-ink-soft uppercase">
                        Week of {week.label}
                    </p>
                    <h2 className="text-xl font-bold text-ink">
                        {asset.code}{' '}
                        <span className="font-medium text-ink-soft">
                            {asset.name}
                        </span>
                    </h2>
                </div>
                <p className="text-xs text-ink-soft">
                    Mon–Sun · times in {week.timezone}
                </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-8">
                <Tile label="Jobs" value={s.jobs} />
                <Tile label="Personnel" value={s.personnel} />
                <Tile
                    label="On-duty on asset"
                    value={hours(s.on_duty_minutes)}
                    hint={`${s.shifts} shift${s.shifts === 1 ? '' : 's'}`}
                />
                <Tile
                    label="Reported work"
                    value={hours(s.reported_work_minutes)}
                    hint={`${s.job_reports} report${s.job_reports === 1 ? '' : 's'}`}
                />
                <Tile
                    label="Fuel dispensed"
                    value={litres(s.fuel_litres)}
                    hint={`${s.fuel_logs} log${s.fuel_logs === 1 ? '' : 's'}`}
                />
                <Tile label="Fuel cost" value={peso(s.fuel_cost)} />
                <Tile
                    label="Avg burn rate"
                    value={s.average_burn_rate ?? EMPTY}
                    hint={
                        asset.baseline_burn_rate !== null
                            ? `Baseline ${asset.baseline_burn_rate}`
                            : 'No baseline set'
                    }
                    tone={s.fuel_anomalies > 0 ? 'danger' : undefined}
                />
                <Tile
                    label="Inspections"
                    value={s.inspections}
                    hint={
                        s.inspections_with_defects > 0
                            ? `${s.inspections_with_defects} with defects`
                            : `${s.work_orders} work order${s.work_orders === 1 ? '' : 's'}`
                    }
                    tone={s.inspections_with_defects > 0 ? 'danger' : undefined}
                />
            </div>

            {(s.scheduled_minutes !== undefined ||
                s.utilization_percent !== undefined) && (
                <Panel className="p-4">
                    <UtilizationMeter
                        percent={s.utilization_percent ?? null}
                        utilizedMinutes={s.utilized_minutes ?? 0}
                        scheduledMinutes={s.scheduled_minutes ?? 0}
                        capped={Boolean(s.utilization_capped)}
                        periodLabel={week.label}
                    />
                </Panel>
            )}

            <p className="text-xs text-ink-soft">
                A shift&apos;s full operating minutes count in every week it
                overlaps.
            </p>

            <Section
                icon={<CalendarDays className="h-4 w-4" />}
                title="Daily schedule"
            >
                <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-7">
                    {report.days.map((day) => {
                        const idle =
                            day.jobs.length === 0 && day.operators.length === 0;

                        return (
                            <li
                                key={day.date}
                                className={cn(
                                    'rounded-lg border p-2.5 text-xs',
                                    idle
                                        ? 'border-dashed border-line text-ink-soft'
                                        : 'border-line bg-surface-subtle/60',
                                )}
                            >
                                <div className="flex items-center justify-between gap-1 font-semibold text-ink">
                                    <span>{day.label}</span>
                                    {day.on_duty_minutes > 0 && (
                                        <span className="text-[11px] text-ink-soft tabular-nums">
                                            {hours(day.on_duty_minutes)}
                                        </span>
                                    )}
                                </div>
                                {idle ? (
                                    <p className="mt-1">No activity</p>
                                ) : (
                                    <>
                                        {day.jobs.length > 0 && (
                                            <p className="mt-1 font-medium text-ink">
                                                {day.jobs.join(', ')}
                                            </p>
                                        )}
                                        {day.operators.length > 0 && (
                                            <p className="mt-0.5 text-ink-soft">
                                                {day.operators.join(', ')}
                                            </p>
                                        )}
                                    </>
                                )}
                            </li>
                        );
                    })}
                </ol>
            </Section>

            <Section
                icon={<Users className="h-4 w-4" />}
                title="Personnel schedule"
                count={report.personnel.length}
            >
                <DataTable
                    label="Personnel schedule"
                    empty="No personnel assigned or on shift with this asset this week."
                    headers={[
                        'Name',
                        'Role',
                        'Jobs',
                        'Assigned',
                        'On this asset',
                        'Week on-duty (all assets)',
                        'Operating',
                        'Driving',
                        'Standby',
                    ]}
                    numeric={[4, 5, 6, 7, 8]}
                    rows={report.personnel.map((p) => [
                        <span key="n" className="font-semibold">
                            {p.name}
                            {p.response && (
                                <span className="block text-[11px] font-normal text-ink-soft">
                                    {p.response}
                                </span>
                            )}
                        </span>,
                        <span key="r" className="capitalize">
                            {p.roles.map(humanizeRole).join(', ') || EMPTY}
                        </span>,
                        p.jobs.join(', ') || EMPTY,
                        p.assigned_from
                            ? `${when(p.assigned_from)}${p.assigned_until ? ` → ${when(p.assigned_until)}` : ''}`
                            : EMPTY,
                        `${hours(p.minutes_on_asset)} (${p.shifts_on_asset})`,
                        `${hours(p.week_on_duty_minutes)} (${p.week_shifts})`,
                        hours(p.week_operating_minutes),
                        hours(p.week_driving_minutes),
                        hours(p.week_standby_minutes),
                    ])}
                />
                {report.personnel.length > 0 && (
                    <p className="mt-2 text-[11px] text-ink-soft">
                        Numbers in parentheses are shifts. Week totals include
                        shifts on other assets.
                    </p>
                )}
            </Section>

            <Section
                icon={<Fuel className="h-4 w-4" />}
                title="Fuel"
                count={report.fuel.length}
            >
                <DataTable
                    label="Fuel"
                    empty="No fuel dispensed to this asset this week."
                    headers={[
                        'Logged',
                        'Job',
                        'Requested',
                        'Dispensed',
                        '₱ / L',
                        'Cost',
                        'Burn rate',
                        'Station',
                        'Recorded by',
                    ]}
                    numeric={[2, 3, 4, 5, 6]}
                    rows={[
                        ...report.fuel.map((f) => [
                            <span key="w">
                                {when(f.recorded_at)}
                                {f.pumped_at && (
                                    <span className="block text-xs text-ink-soft">
                                        {`Pumped ${when(f.pumped_at)} (${pumpTimeSource(f.is_proxy_recorded)})`}
                                    </span>
                                )}
                            </span>,
                            f.job_reference ?? EMPTY,
                            litres(f.requested_litres),
                            litres(f.actual_litres),
                            peso(f.price_per_litre),
                            peso(f.total_cost),
                            <span
                                key="b"
                                className={cn(
                                    f.is_anomaly &&
                                        'font-semibold text-danger-strong',
                                )}
                                title={f.anomaly_reason ?? undefined}
                            >
                                {f.burn_rate ?? EMPTY}
                                {f.is_anomaly && ' ⚠'}
                            </span>,
                            f.station ?? EMPTY,
                            f.recorded_by ?? EMPTY,
                        ]),
                        ...(report.fuel.length > 0
                            ? [
                                  [
                                      <strong key="t">Total</strong>,
                                      '',
                                      '',
                                      <strong key="l">
                                          {litres(s.fuel_litres)}
                                      </strong>,
                                      '',
                                      <strong key="c">
                                          {peso(s.fuel_cost)}
                                      </strong>,
                                      <strong key="a">
                                          {s.average_burn_rate ?? EMPTY}
                                      </strong>,
                                      '',
                                      '',
                                  ],
                              ]
                            : []),
                    ]}
                />
            </Section>

            <div className="grid gap-5 xl:grid-cols-2">
                <Section
                    icon={<Truck className="h-4 w-4" />}
                    title="Jobs"
                    count={report.jobs.length}
                >
                    <DataTable
                        label="Jobs"
                        empty="This asset was not assigned to any job this week."
                        headers={[
                            'Reference',
                            'Title',
                            'Site',
                            'Status',
                            'Scheduled',
                        ]}
                        rows={report.jobs.map((job) => [
                            <a
                                key="ref"
                                href={`/operations/dispatch-jobs/${job.id}`}
                                className="rounded-sm font-semibold text-ink underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            >
                                {job.reference}
                            </a>,
                            job.title ?? EMPTY,
                            job.site ?? EMPTY,
                            job.status ?? EMPTY,
                            when(job.scheduled_start),
                        ])}
                    />
                </Section>

                <Section
                    icon={<Users className="h-4 w-4" />}
                    title="Shifts on this asset"
                    count={report.shifts.length}
                >
                    <DataTable
                        label="Shifts on this asset"
                        empty="No shifts were logged on this asset this week."
                        headers={[
                            'Operator',
                            'Job',
                            'Started',
                            'Ended',
                            'On-duty',
                        ]}
                        numeric={[4]}
                        rows={report.shifts.map((shift) => [
                            shift.operator ?? EMPTY,
                            shift.job_reference ?? EMPTY,
                            when(shift.started_at),
                            shift.ended_at ? when(shift.ended_at) : 'Open',
                            hours(shift.on_duty_minutes),
                        ])}
                    />
                </Section>
            </div>

            <Section
                icon={<FileText className="h-4 w-4" />}
                title="Completion records"
                count={report.job_reports.length}
            >
                <DataTable
                    label="Completion records"
                    empty="No completion records for this asset's jobs this week."
                    headers={[
                        '#',
                        'Job',
                        'Author',
                        'Duration',
                        'Sign-off',
                        'Work summary',
                    ]}
                    numeric={[3]}
                    rows={report.job_reports.map((r) => [
                        r.id,
                        r.job_reference ?? EMPTY,
                        r.author ?? EMPTY,
                        hours(r.duration_minutes),
                        r.signer_name ?? EMPTY,
                        <span key="w" className="line-clamp-2">
                            {r.work_summary}
                        </span>,
                    ])}
                />
            </Section>

            <div className="grid gap-5 xl:grid-cols-2">
                <Section
                    icon={<ClipboardCheck className="h-4 w-4" />}
                    title="Inspections (DVIR)"
                    count={report.inspections.length}
                >
                    <DataTable
                        label="Inspections (DVIR)"
                        empty="No inspections completed this week."
                        headers={[
                            'Ref',
                            'Type',
                            'Inspector',
                            'Completed',
                            'Result',
                        ]}
                        rows={report.inspections.map((i) => [
                            i.reference,
                            i.type ?? EMPTY,
                            i.inspector ?? EMPTY,
                            when(i.completed_at),
                            <span
                                key="r"
                                className={
                                    i.has_defects
                                        ? 'font-semibold text-danger-strong'
                                        : 'text-success-strong'
                                }
                            >
                                {i.has_defects
                                    ? `Defects (${i.critical_defects_count} critical)`
                                    : 'No defects'}
                            </span>,
                        ])}
                    />
                </Section>

                <Section
                    icon={<Wrench className="h-4 w-4" />}
                    title="Maintenance work orders"
                    count={report.work_orders.length}
                >
                    <DataTable
                        label="Maintenance work orders"
                        empty="No work orders this week."
                        headers={[
                            '#',
                            'Defect',
                            'Status',
                            'Blocks dispatch',
                            'Completed',
                        ]}
                        rows={report.work_orders.map((o) => [
                            o.id,
                            o.defect ?? EMPTY,
                            o.status ?? EMPTY,
                            o.dispatch_blocking ? 'Yes' : 'No',
                            when(o.completed_at),
                        ])}
                    />
                </Section>
            </div>

            <p className="flex items-center gap-1.5 text-[11px] text-ink-soft">
                <Download className="h-3 w-3" />
                Downloads contain exactly this data, generated on the server.
            </p>
        </>
    );
}
