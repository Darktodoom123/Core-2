import { router, usePage } from '@inertiajs/react';
import { Download } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui';
import { ShiftHistoryLog } from '@/components/workspace/assign/shift-history-log';
import { ExportsSurface } from '@/components/workspace/exports-workspace-section';
import { FleetHistoryView } from '@/components/workspace/fleet/fleet-history-view';
import type { FleetHistoryTab } from '@/components/workspace/fleet/fleet-history-view';
import {
    isFuelWeekDate,
    manilaToday,
} from '@/components/workspace/fuel/weekly/fuel-week';
import { WeeklyFuelReportCard } from '@/components/workspace/fuel/weekly/weekly-fuel-report-card';
import { AssetWeeklyReportView } from '@/components/workspace/reports/asset-weekly-report';
import { DispatchReport } from '@/components/workspace/reports/dispatch-report';
import {
    ExportDraftNote,
    ReportExportDialog,
} from '@/components/workspace/reports/export/report-export-dialog';
import type { ReportExportPreset } from '@/components/workspace/reports/export/report-export-dialog';
import { JobRecordsReport } from '@/components/workspace/reports/job-records-report';
import { OperatorReport } from '@/components/workspace/reports/operator-report';
import { OverviewReport } from '@/components/workspace/reports/overview-report';
import { reportExportPreset } from '@/components/workspace/reports/report-export-preset';
import { REPORT_PROPS } from '@/components/workspace/reports/report-helpers';
import { takeReportLink } from '@/components/workspace/reports/report-link-focus';
import { ReportNav } from '@/components/workspace/reports/report-nav';
import {
    periodLabel,
    readReportPeriod,
    reportPeriodUrl,
    weekOf,
} from '@/components/workspace/reports/report-period';
import type { ReportPeriodValue } from '@/components/workspace/reports/report-period';
import { ReportPeriodControl } from '@/components/workspace/reports/report-period-control';
import {
    REPORT_VIEWS,
    reportViewUrl,
    resolveReportView,
} from '@/components/workspace/reports/report-views';
import type { ReportView } from '@/components/workspace/reports/report-views';
import { SosIncidentsLog } from '@/components/workspace/reports/sos-incidents-log';
import { UtilizationReport } from '@/components/workspace/reports/utilization-report';
import type {
    JobReportViewModel,
    PaginationMeta,
    ReportExportViewModel,
    SosIncidentViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

const currentHref = () =>
    `${window.location.pathname}${window.location.search}${window.location.hash}`;

/** The fuel report has its own week: start it on the week of the chosen days. */
function withFuelWeek(href: string): string {
    const url = new URL(href, 'http://localhost');
    const from = url.searchParams.get('from') ?? '';

    if (
        !url.searchParams.has('fuel_week') &&
        isFuelWeekDate(from) &&
        weekOf(from).from !== weekOf(manilaToday()).from
    ) {
        url.searchParams.set('fuel_week', from);
    }

    return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * Reports hub (FR-RPT-001): an overview, one report per screen grouped by
 * module, one period for all of them and one export form.
 */
export function ReportsSurface({
    reports = [],
    exports = [],
    activeSosIncidents = [],
    sosHistory = [],
    capabilities,
    pagination,
}: {
    reports?: JobReportViewModel[];
    exports?: ReportExportViewModel[];
    activeSosIncidents?: SosIncidentViewModel[];
    sosHistory?: SosIncidentViewModel[];
    capabilities: WorkspaceCapabilities;
    pagination?: PaginationMeta;
}) {
    const page = usePage();
    const [href, setHref] = useState(page.url ?? '/');
    const [seenUrl, setSeenUrl] = useState(page.url);
    const [exportPreset, setExportPreset] = useState<ReportExportPreset | null>(
        null,
    );
    const [historyTab, setHistoryTab] = useState<FleetHistoryTab>('dvir');
    const fuelFrom = useRef<string | null>(null);
    const headingRef = useRef<HTMLHeadingElement>(null);

    if (page.url !== seenUrl) {
        setSeenUrl(page.url);
        setHref(page.url);
    }

    const view = resolveReportView(href, capabilities);
    const definition = REPORT_VIEWS[view];
    const period = readReportPeriod(href);
    const days = { from: period.from, to: period.to };
    const params = new URL(href, 'http://localhost').searchParams;

    const [initialAssetId] = useState<number | null>(() => {
        const id = Number(params.get('asset_id'));

        return Number.isInteger(id) && id > 0 ? id : null;
    });

    /** Completion records come with the page, so their days are asked for again. */
    const go = (url: string, next: ReportView) => {
        setHref(url);

        if (next === 'jobs') {
            router.get(
                url,
                {},
                {
                    only: REPORT_PROPS,
                    preserveScroll: true,
                    preserveState: true,
                    replace: true,
                },
            );
        } else {
            router.replace({ url, preserveScroll: true, preserveState: true });
        }
    };

    const changeView = (next: ReportView) => {
        let url = reportViewUrl(next, currentHref());

        if (next === 'jobs') {
            url = reportPeriodUrl(readReportPeriod(url), url);
        } else if (next === 'fuel') {
            url = withFuelWeek(url);
        }

        go(url, next);
    };

    const changePeriod = (next: ReportPeriodValue) => {
        const url = new URL(
            reportPeriodUrl(next, currentHref()),
            'http://localhost',
        );
        url.searchParams.delete('list_page');
        url.searchParams.delete('report_page');
        go(`${url.pathname}${url.search}${url.hash}`, view);
    };

    // After a link from one report to another, start reading at its heading.
    useEffect(() => {
        const asked = takeReportLink();

        if (asked && resolveReportView(asked, capabilities) === view) {
            headingRef.current?.focus();
        }
    }, [capabilities, view]);

    // A link to the fuel report with days opens the week of the first day.
    useEffect(() => {
        const from = params.get('from');

        if (view !== 'fuel' || !from || fuelFrom.current === from) {
            return;
        }

        fuelFrom.current = from;
        // `href`, not the address bar: the bar can still show the report just left.
        const next = withFuelWeek(href);

        if (next !== href) {
            router.replace({
                url: next,
                preserveScroll: true,
                preserveState: true,
            });
        }
    });

    const readyExports = exports.filter(
        (item) => item.status.value === 'completed' && !item.is_expired,
    ).length;
    // The page holds at most 100 closed incidents: past that, no number is better than a low one.
    const sosCount =
        sosHistory.length < 100
            ? activeSosIncidents.length + sosHistory.length
            : 0;
    // Asset weekly has its own PDF and CSV downloads.
    const canExport = capabilities.export_reports && view !== 'asset';

    const presetFor = (address: string) =>
        reportExportPreset(view, address, {
            maintenance: historyTab === 'maintenance',
        });
    const openExport = () => setExportPreset(presetFor(currentHref()));

    const content = () => {
        switch (view) {
            case 'overview':
                return <OverviewReport days={days} />;
            case 'dispatch':
                return <DispatchReport days={days} />;
            case 'jobs':
                return (
                    <JobRecordsReport
                        reports={reports}
                        capabilities={capabilities}
                        pagination={pagination}
                        period={period}
                        onShowAllDates={() =>
                            changePeriod({ ...period, all: true })
                        }
                    />
                );
            case 'operators':
                return <OperatorReport days={days} />;
            case 'hours':
                return <ShiftHistoryLog />;
            case 'inspections':
                return (
                    <FleetHistoryView
                        key={params.get('scope') ?? 'all'}
                        tab={historyTab}
                        onTabChange={setHistoryTab}
                        initialScope={
                            params.get('scope') === 'fleet' ||
                            params.get('scope') === 'equipment'
                                ? (params.get('scope') as 'fleet' | 'equipment')
                                : 'all'
                        }
                        period={period.all ? null : days}
                        onOpenAsset={(assetId) =>
                            router.visit(`/?view=assets&asset=${assetId}`)
                        }
                    />
                );
            case 'utilization':
            case 'equipment':
                return (
                    <UtilizationReport
                        key={view}
                        days={days}
                        group={view === 'equipment' ? 'equipment' : 'fleet'}
                    />
                );
            case 'asset':
                return (
                    <AssetWeeklyReportView
                        key={period.from}
                        initialAssetId={initialAssetId}
                        initialWeek={period.from}
                        longerDays={
                            period.to > weekOf(period.from).to
                                ? periodLabel(period.from, period.to)
                                : undefined
                        }
                    />
                );
            case 'fuel':
                return <WeeklyFuelReportCard />;
            case 'sos':
                return (
                    <SosIncidentsLog
                        activeIncidents={activeSosIncidents}
                        history={sosHistory}
                    />
                );
            case 'exports':
                return (
                    <ExportsSurface
                        exports={exports}
                        capabilities={capabilities}
                    />
                );
        }
    };

    return (
        <div className="min-w-0">
            <div className="space-y-3 px-4 pt-1 pb-2 sm:px-5 lg:px-7">
                <ReportNav
                    capabilities={capabilities}
                    view={view}
                    counts={{
                        sos: sosCount > 0 ? sosCount : undefined,
                        exports: readyExports > 0 ? readyExports : undefined,
                    }}
                    onChange={changeView}
                />
                <div className="flex flex-wrap items-end justify-between gap-3">
                    {definition.period !== 'none' && (
                        <ReportPeriodControl
                            period={period}
                            allowAll={definition.period === 'records'}
                            onChange={changePeriod}
                        />
                    )}
                    {canExport && (
                        <Button
                            size="sm"
                            variant={
                                view === 'exports' ? 'primary' : 'secondary'
                            }
                            className="ml-auto"
                            onClick={openExport}
                        >
                            <Download
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                            />
                            {view === 'exports'
                                ? 'New export'
                                : 'Export report'}
                        </Button>
                    )}
                </div>
            </div>

            <div
                role="tabpanel"
                id={`reports-panel-${view}`}
                aria-label={definition.label}
                className="p-4 md:p-6"
            >
                <div className="mx-auto max-w-[1600px]">
                    <h2
                        ref={headingRef}
                        tabIndex={-1}
                        className="sr-only focus:not-sr-only focus:mb-3 focus:text-base focus:font-semibold focus:text-ink"
                    >
                        {definition.label}
                    </h2>
                    {canExport && !exportPreset && (
                        <ExportDraftNote dataset={presetFor(href).dataset} />
                    )}
                    {content()}
                </div>
            </div>

            {exportPreset && capabilities.export_reports && (
                <ReportExportDialog
                    preset={exportPreset}
                    capabilities={capabilities}
                    exports={exports}
                    onClose={() => setExportPreset(null)}
                />
            )}
        </div>
    );
}
