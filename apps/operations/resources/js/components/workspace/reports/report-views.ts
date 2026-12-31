import type { WorkspaceCapabilities } from '@/types/workspace';

export type ReportView =
    | 'overview'
    | 'dispatch'
    | 'jobs'
    | 'operators'
    | 'hours'
    | 'inspections'
    | 'utilization'
    | 'asset'
    | 'equipment'
    | 'fuel'
    | 'sos'
    | 'exports';

export type ReportCapabilities = Pick<
    WorkspaceCapabilities,
    | 'view_dispatch_report'
    | 'view_operator_report'
    | 'view_asset_reports'
    | 'view_fuel_summary'
    | 'view_sos'
    | 'export_reports'
>;

interface ReportViewDefinition {
    label: string;
    /** `range`: figures for the days; `records`: a list that can also show all dates. */
    period: 'range' | 'records' | 'none';
    /** What the Export button starts with; null has its own downloads or none. */
    dataset: string | null;
    requires?: keyof ReportCapabilities;
}

export const REPORT_VIEWS: Record<ReportView, ReportViewDefinition> = {
    overview: {
        label: 'Overview',
        period: 'range',
        dataset: 'dispatch_outcomes',
    },
    dispatch: {
        label: 'Dispatch results',
        period: 'range',
        dataset: 'dispatch_outcomes',
        requires: 'view_dispatch_report',
    },
    jobs: {
        label: 'Completion records',
        period: 'records',
        dataset: 'job_reports',
    },
    operators: {
        label: 'Operators',
        period: 'range',
        dataset: 'operator_summary',
        requires: 'view_operator_report',
    },
    hours: { label: 'Hours', period: 'records', dataset: 'duty_hours' },
    inspections: {
        label: 'Inspections & maintenance',
        period: 'records',
        dataset: 'inspections',
    },
    utilization: {
        label: 'Fleet use',
        period: 'range',
        dataset: 'utilization',
        requires: 'view_asset_reports',
    },
    asset: {
        label: 'Asset weekly',
        period: 'none',
        dataset: null,
        requires: 'view_asset_reports',
    },
    equipment: {
        label: 'Equipment use',
        period: 'range',
        dataset: 'utilization',
        requires: 'view_asset_reports',
    },
    fuel: {
        label: 'Fuel summary',
        period: 'none',
        dataset: 'weekly_fuel_consumption',
        requires: 'view_fuel_summary',
    },
    sos: {
        label: 'SOS incidents',
        period: 'none',
        dataset: 'sos_incidents',
        requires: 'view_sos',
    },
    exports: {
        label: 'Generated files',
        period: 'none',
        dataset: null,
        requires: 'export_reports',
    },
};

export interface ReportGroup {
    id: string;
    label: string;
    views: ReportView[];
}

const REPORT_GROUPS: ReportGroup[] = [
    { id: 'overview', label: 'Overview', views: ['overview'] },
    { id: 'dispatch', label: 'Dispatch', views: ['dispatch', 'jobs'] },
    { id: 'assignment', label: 'Assignment', views: ['operators', 'hours'] },
    { id: 'fleet', label: 'Fleet', views: ['utilization', 'inspections'] },
    {
        id: 'equipment',
        label: 'Cranes & equipment',
        views: ['equipment', 'asset'],
    },
    { id: 'fuel', label: 'Fuel', views: ['fuel'] },
    { id: 'safety', label: 'Safety', views: ['sos'] },
    { id: 'files', label: 'Generated files', views: ['exports'] },
];

export function canOpenReport(
    view: ReportView,
    capabilities: ReportCapabilities,
): boolean {
    const { requires } = REPORT_VIEWS[view];

    return !requires || Boolean(capabilities[requires]);
}

export function visibleReportGroups(
    capabilities: ReportCapabilities,
): ReportGroup[] {
    return REPORT_GROUPS.map((group) => ({
        ...group,
        views: group.views.filter((view) => canOpenReport(view, capabilities)),
    })).filter((group) => group.views.length > 0);
}

const EQUIPMENT_SCOPES = ['equipment', 'cranes'];

function requestedView(params: URLSearchParams): ReportView {
    const report = params.get('report');

    if (report === 'utilization') {
        return EQUIPMENT_SCOPES.includes(params.get('scope') ?? '')
            ? 'equipment'
            : 'utilization';
    }

    if (report !== null) {
        return report in REPORT_VIEWS && report !== 'equipment'
            ? (report as ReportView)
            : 'overview';
    }

    if ((params.get('view') ?? params.get('section')) === 'exports') {
        return 'exports';
    }

    // Older links name a record, a search or an asset without the report.
    if (
        ['job_report', 'job_id', 'report_search', 'report_page'].some((key) =>
            params.has(key),
        ) ||
        params.has('report_meter_flagged')
    ) {
        return 'jobs';
    }

    return params.has('asset_id') ? 'asset' : 'overview';
}

export function resolveReportView(
    href: string,
    capabilities: ReportCapabilities,
): ReportView {
    const view = requestedView(new URL(href, 'http://localhost').searchParams);

    return canOpenReport(view, capabilities) ? view : 'overview';
}

/** Filters that belong to one report and are dropped on the way to another. */
const REPORT_FILTERS = [
    'report_search',
    'report_page',
    'report_meter_flagged',
    'job_report',
    'job_id',
    'operator_id',
    'flag',
    'search',
    'outcome',
    'scope',
    'sort',
    'list_page',
    'asset_id',
    'first',
];

export function reportViewUrl(view: ReportView, href: string): string {
    const url = new URL(href, 'http://localhost');
    const params = url.searchParams;

    REPORT_FILTERS.forEach((key) => params.delete(key));

    if (REPORT_VIEWS[view].period !== 'records') {
        params.delete('days');
    }

    if (view === 'overview') {
        params.delete('report');
    } else if (view === 'equipment') {
        params.set('report', 'utilization');
        params.set('scope', 'equipment');
    } else {
        params.set('report', view);
    }

    return `${url.pathname}${url.search}${url.hash}`;
}
