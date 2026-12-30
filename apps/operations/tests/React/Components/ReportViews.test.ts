import { describe, expect, it } from 'vitest';
import {
    reportViewUrl,
    resolveReportView,
    visibleReportGroups,
} from '@/components/workspace/reports/report-views';

const all = {
    view_dispatch_report: true,
    view_operator_report: true,
    view_asset_reports: true,
    view_fuel_summary: true,
    view_sos: true,
    export_reports: true,
};

const none = {
    view_dispatch_report: false,
    view_operator_report: false,
    view_asset_reports: false,
    view_fuel_summary: false,
    view_sos: false,
    export_reports: false,
};

const resolve = (query: string, capabilities = all) =>
    resolveReportView(`/?${query}`, capabilities);

describe('report views', () => {
    it('opens on the overview', () => {
        expect(resolve('view=reports')).toBe('overview');
        expect(resolve('view=reports&report=nonsense')).toBe('overview');
    });

    it('keeps every older report link working', () => {
        for (const report of [
            'jobs',
            'inspections',
            'hours',
            'sos',
            'asset',
            'fuel',
            'exports',
        ]) {
            expect(resolve(`view=reports&report=${report}`)).toBe(report);
        }

        expect(resolve('view=exports')).toBe('exports');
        expect(resolve('view=reports&job_report=4')).toBe('jobs');
        expect(resolve('view=reports&report_search=crane')).toBe('jobs');
        expect(resolve('view=reports&asset_id=4')).toBe('asset');
    });

    it('keeps cranes and equipment use apart from fleet use', () => {
        expect(resolve('report=utilization')).toBe('utilization');
        expect(resolve('report=utilization&scope=fleet')).toBe('utilization');
        expect(resolve('report=utilization&scope=equipment')).toBe('equipment');
        expect(resolve('report=utilization&scope=cranes')).toBe('equipment');
    });

    it('falls back to the overview for a report the person may not open', () => {
        for (const report of [
            'dispatch',
            'operators',
            'utilization',
            'asset',
            'fuel',
            'sos',
            'exports',
        ]) {
            expect(resolve(`report=${report}`, none)).toBe('overview');
        }
    });

    it('groups the reports by module and drops empty groups', () => {
        expect(visibleReportGroups(all).map((group) => group.label)).toEqual([
            'Overview',
            'Dispatch',
            'Assignment',
            'Fleet',
            'Cranes & equipment',
            'Fuel',
            'Safety',
            'Generated files',
        ]);
        expect(
            visibleReportGroups(none).map((group) => [
                group.label,
                group.views,
            ]),
        ).toEqual([
            ['Overview', ['overview']],
            ['Dispatch', ['jobs']],
            ['Assignment', ['hours']],
            ['Fleet', ['inspections']],
        ]);
    });

    it('opens the Fleet and Cranes & equipment groups on their use', () => {
        const views = Object.fromEntries(
            visibleReportGroups(all).map((group) => [group.id, group.views]),
        );

        expect(views.fleet).toEqual(['utilization', 'inspections']);
        expect(views.equipment).toEqual(['equipment', 'asset']);
    });

    it('drops the filters of the report being left', () => {
        expect(
            reportViewUrl(
                'dispatch',
                '/?view=reports&report=hours&operator_id=3&flag=open&days=all&search=Ana&from=2026-12-21&to=2026-12-27',
            ),
        ).toBe('/?view=reports&report=dispatch&from=2026-12-21&to=2026-12-27');
        expect(
            reportViewUrl(
                'overview',
                '/?view=reports&report=jobs&report_search=x&job_report=4&report_page=2',
            ),
        ).toBe('/?view=reports');
        expect(
            reportViewUrl(
                'equipment',
                '/?view=reports&report=utilization&scope=fleet&sort=lowest&list_page=2',
            ),
        ).toBe('/?view=reports&report=utilization&scope=equipment');
        expect(
            reportViewUrl('jobs', '/?view=reports&report=hours&days=all'),
        ).toBe('/?view=reports&report=jobs&days=all');
    });
});
