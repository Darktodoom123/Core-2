import {
    isFuelWeekDate,
    manilaToday,
    readFuelWeek,
} from '@/components/workspace/fuel/weekly/fuel-week';
import { OUTCOME_FILTERS } from './dispatch-report';
import type { ReportExportPreset } from './export/report-export-dialog';
import { readReportPeriod, weekOf } from './report-period';
import { REPORT_VIEWS } from './report-views';
import type { ReportView } from './report-views';

const SCOPE_LABELS: Record<string, string> = {
    fleet: 'Fleet',
    equipment: 'Cranes & equipment',
    cranes: 'Cranes only',
};

function filtersOf(
    view: ReportView,
    params: URLSearchParams,
): Array<[string, string, string]> {
    const scope = params.get('scope') ?? '';

    if (view === 'dispatch') {
        const outcome = OUTCOME_FILTERS.find(
            ([value]) => value !== 'all' && value === params.get('outcome'),
        );

        return outcome ? [['outcome', outcome[0], outcome[1]]] : [];
    }

    if (view === 'utilization' || view === 'equipment') {
        const fallback = view === 'equipment' ? 'equipment' : 'fleet';
        const chosen = SCOPE_LABELS[scope] ? scope : fallback;

        return scope === 'all' && view === 'utilization'
            ? []
            : [['scope', chosen, SCOPE_LABELS[chosen]]];
    }

    if (view === 'inspections') {
        return scope === 'fleet' || scope === 'equipment'
            ? [['scope', scope, SCOPE_LABELS[scope]]]
            : [];
    }

    if (view !== 'hours') {
        return [];
    }

    const filters: Array<[string, string, string]> = [];
    const operator = params.get('operator_id') ?? '';
    const flag = params.get('flag') ?? '';

    if (/^[1-9]\d*$/.test(operator)) {
        filters.push(['operator_id', operator, 'One operator']);
    }

    if (['near_limit', 'cap_reached', 'uncertified', 'open'].includes(flag)) {
        filters.push([
            'flag',
            flag,
            {
                near_limit: 'Reached 9h warning',
                cap_reached: 'Hit 10h cap',
                uncertified: 'Not certified',
                open: 'Open now',
            }[flag] as string,
        ]);
    }

    return filters;
}

/** The export form's starting point: the open report, its days and filters. */
export function reportExportPreset(
    view: ReportView,
    href: string,
    { maintenance = false }: { maintenance?: boolean } = {},
): ReportExportPreset {
    const params = new URL(href, 'http://localhost').searchParams;
    const dataset =
        view === 'inspections' && maintenance
            ? 'maintenance_logs'
            : (REPORT_VIEWS[view].dataset ?? 'dispatch_outcomes');
    const period = readReportPeriod(href);
    let days = period.all ? { from: '', to: '' } : period;

    if (view === 'fuel') {
        const week = readFuelWeek(href);
        days = weekOf(isFuelWeekDate(week) ? week : manilaToday());
    }

    // The SOS log shows every incident, so its file starts with no days.
    if (view === 'sos' && !params.has('from')) {
        days = { from: '', to: '' };
    }

    const filters = maintenance ? [] : filtersOf(view, params);

    return {
        dataset,
        from: days.from,
        to: days.to,
        filters: Object.fromEntries(
            filters.map(([key, value]) => [key, value]),
        ),
        filterLabels: filters.map(([, , label]) => label),
    };
}
