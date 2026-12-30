import { describe, expect, it } from 'vitest';
import {
    activeNavigationItem,
    clearOtherSectionParams,
    clearSectionFilterParams,
    filterNavigation,
    groupNavigation,
    navigationUrl,
    navKey,
} from '@/lib/workspace-navigation';
import type { WorkspaceNavigationItem } from '@/types/workspace';

const manager: WorkspaceNavigationItem[] = [
    { id: 'overview', key: 'overview', label: 'Today', group: null },
    { id: 'dispatch', key: 'dispatch', label: 'Dispatch', group: null },
    {
        id: 'dispatch',
        key: 'assign',
        label: 'Assign',
        group: null,
        params: { dispatch_view: 'schedule', dispatch_mode: 'resources' },
    },
    {
        id: 'assets',
        key: 'fleet',
        label: 'Fleet',
        group: null,
        params: { asset_scope: 'fleet' },
    },
    {
        id: 'assets',
        key: 'equipment',
        label: 'Cranes & equipment',
        group: null,
        params: { asset_scope: 'equipment' },
    },
    { id: 'fuel', key: 'fuel', label: 'Fuel', group: null },
    {
        id: 'reports',
        key: 'reports',
        label: 'Completion records',
        group: 'records',
    },
    {
        id: 'reports',
        key: 'asset-reports',
        label: 'Reports',
        group: 'records',
        params: { report: 'asset' },
    },
    {
        id: 'sos',
        key: 'sos',
        label: 'SOS incidents',
        group: 'records',
    },
];

const keyOf = (item: WorkspaceNavigationItem | null) =>
    item === null ? null : navKey(item);

describe('activeNavigationItem', () => {
    it('picks the item whose params match the URL, most specific first', () => {
        expect(
            keyOf(
                activeNavigationItem(
                    manager,
                    'dispatch',
                    '?view=dispatch&dispatch_view=schedule&dispatch_mode=resources',
                ),
            ),
        ).toBe('assign');
        expect(
            keyOf(
                activeNavigationItem(
                    manager,
                    'dispatch',
                    '?view=dispatch&dispatch_view=schedule&dispatch_mode=list',
                ),
            ),
        ).toBe('dispatch');
        expect(
            keyOf(
                activeNavigationItem(
                    manager,
                    'assets',
                    '?view=assets&asset_scope=fleet',
                ),
            ),
        ).toBe('fleet');
        expect(
            keyOf(
                activeNavigationItem(
                    manager,
                    'assets',
                    '?view=assets&asset_scope=equipment',
                ),
            ),
        ).toBe('equipment');
        expect(
            keyOf(activeNavigationItem(manager, 'reports', '?report=asset')),
        ).toBe('asset-reports');
        expect(keyOf(activeNavigationItem(manager, 'reports', ''))).toBe(
            'reports',
        );
    });

    it('leaves both scoped asset items inactive for unscoped all-assets URLs and returns null with no section', () => {
        expect(activeNavigationItem(manager, 'assets', '?view=assets')).toBe(
            null,
        );
        expect(activeNavigationItem(manager, null, '')).toBe(null);
    });

    it('falls back to the section id for items without a key', () => {
        expect(
            keyOf(
                activeNavigationItem(
                    [{ id: 'audit', label: 'Audit trail' }],
                    'audit',
                    '',
                ),
            ),
        ).toBe('audit');
    });
});

describe('groupNavigation', () => {
    it('keeps the ungrouped block first, then Records, then Administration', () => {
        const groups = groupNavigation([
            {
                id: 'audit',
                key: 'audit',
                label: 'Audit trail',
                group: 'administration',
            },
            ...manager,
        ]);

        expect(groups.map((group) => [group.id, group.label])).toEqual([
            ['main', null],
            ['records', 'Records'],
            ['administration', 'Administration'],
        ]);
        expect(groups[0].items.map(navKey)).toEqual([
            'overview',
            'dispatch',
            'assign',
            'fleet',
            'equipment',
            'fuel',
        ]);
    });
});

describe('filterNavigation', () => {
    it('matches labels, group names, and search aliases, ignoring case', () => {
        expect(filterNavigation(manager, 'CRANE').map(navKey)).toEqual([
            'fleet',
            'equipment',
        ]);
        expect(filterNavigation(manager, 'truck').map(navKey)).toEqual([
            'fleet',
        ]);
        expect(filterNavigation(manager, 'weekly').map(navKey)).toEqual([
            'fuel',
            'reports',
            'asset-reports',
        ]);
        expect(filterNavigation(manager, 'records').map(navKey)).toEqual([
            'reports',
            'asset-reports',
            'sos',
        ]);
        expect(filterNavigation(manager, 'emergency').map(navKey)).toEqual([
            'sos',
        ]);
        expect(filterNavigation(manager, 'false alarm').map(navKey)).toEqual([
            'sos',
        ]);
        expect(filterNavigation(manager, '  ')).toHaveLength(manager.length);
        expect(filterNavigation(manager, 'zzz')).toEqual([]);
    });
});

describe('navigationUrl', () => {
    it('sets asset_scope and drops prior asset filters when opening Fleet or Cranes & equipment', () => {
        const fleetUrl = navigationUrl(
            manager,
            manager[3],
            'https://ops.test/?view=assets&asset_scope=equipment&asset_search=TRK&asset_page=3&dispatch_date=2026-11-13&utm_source=email',
        );

        expect(fleetUrl.searchParams.get('view')).toBe('assets');
        expect(fleetUrl.searchParams.get('asset_scope')).toBe('fleet');
        expect(fleetUrl.searchParams.has('asset_search')).toBe(false);
        expect(fleetUrl.searchParams.has('asset_page')).toBe(false);
        expect(fleetUrl.searchParams.has('dispatch_date')).toBe(false);
        expect(fleetUrl.searchParams.get('utm_source')).toBe('email');

        const equipmentUrl = navigationUrl(
            manager,
            manager[4],
            fleetUrl.toString(),
        );

        expect(equipmentUrl.searchParams.get('view')).toBe('assets');
        expect(equipmentUrl.searchParams.get('asset_scope')).toBe('equipment');
        expect(equipmentUrl.searchParams.get('utm_source')).toBe('email');
    });

    it('clears the days of the reports and the fuel week when another view opens', () => {
        const from =
            'https://ops.test/?view=reports&report_from=2026-10-19&report_to=2026-10-25&fuel_week=2026-10-19&custom_flag=keep';

        ['dispatch', 'fuel', 'reports'].forEach((key) => {
            const item = manager.find((entry) => navKey(entry) === key);
            const url = navigationUrl(manager, item!, from);

            expect([...url.searchParams.keys()].sort()).toEqual([
                'custom_flag',
                'view',
            ]);
        });
    });

    it('drops another section’s view and filter params while preserving unrelated params', () => {
        const url = navigationUrl(
            manager,
            manager[1],
            'https://ops.test/?view=reports&report=asset&asset_scope=fleet&dispatch_date=2026-11-13&dispatch_attention=1&dispatch_delayed=1&dispatch_stage=active&dispatch_outcome=ok&dispatch_needs_assignment=1&dispatch_intake_mode=manual&gpt_history_page=2&project=4&phase=7&crew_week=2026-11-16&archive_search=old&archive_page=3&custom_flag=keep',
        );

        expect(url.searchParams.has('report')).toBe(false);
        expect(url.searchParams.has('asset_scope')).toBe(false);
        expect(url.searchParams.has('dispatch_date')).toBe(false);
        expect(url.searchParams.has('dispatch_attention')).toBe(false);
        expect(url.searchParams.has('dispatch_delayed')).toBe(false);
        expect(url.searchParams.has('dispatch_stage')).toBe(false);
        expect(url.searchParams.has('dispatch_outcome')).toBe(false);
        expect(url.searchParams.has('dispatch_needs_assignment')).toBe(false);
        expect(url.searchParams.has('dispatch_intake_mode')).toBe(false);
        expect(url.searchParams.has('gpt_history_page')).toBe(false);
        expect(url.searchParams.has('project')).toBe(false);
        expect(url.searchParams.has('phase')).toBe(false);
        expect(url.searchParams.has('crew_week')).toBe(false);
        expect(url.searchParams.has('archive_search')).toBe(false);
        expect(url.searchParams.has('archive_page')).toBe(false);
        expect(url.searchParams.get('custom_flag')).toBe('keep');
    });

    it('clearSectionFilterParams clears only the requested section’s filter params', () => {
        const url = new URL(
            'https://ops.test/?view=assets&asset=99&asset_page=2&asset_view=map&asset_scope=fleet&custom_flag=keep',
        );

        clearSectionFilterParams('assets', url);

        expect(url.searchParams.has('asset')).toBe(false);
        expect(url.searchParams.has('asset_page')).toBe(false);
        expect(url.searchParams.has('asset_view')).toBe(false);
        expect(url.searchParams.has('asset_scope')).toBe(false);
        expect(url.searchParams.get('custom_flag')).toBe('keep');
    });

    it('clears a stale asset scope when a section is opened directly', () => {
        const url = new URL(
            'https://ops.test/?view=reports&report=asset&asset_scope=fleet',
        );

        clearOtherSectionParams(manager, 'assets', url);

        expect(url.searchParams.get('asset_scope')).toBe('fleet');
        expect(url.searchParams.has('report')).toBe(false);

        clearOtherSectionParams(manager, 'overview', url);

        expect(url.searchParams.has('asset_scope')).toBe(false);
    });

    it('returns Dispatch to its default view after Assign', () => {
        const url = navigationUrl(
            manager,
            manager[1],
            'https://ops.test/?view=dispatch&dispatch_view=schedule&dispatch_mode=resources&tab=x',
        );

        expect(url.searchParams.get('view')).toBe('dispatch');
        expect(url.searchParams.has('dispatch_mode')).toBe(false);
        expect(url.searchParams.has('dispatch_view')).toBe(false);
        expect(url.searchParams.has('tab')).toBe(false);
    });

    it('clears fuel and other section filter params when switching to another section via sidebar', () => {
        const url = navigationUrl(
            manager,
            manager[7],
            'https://ops.test/?view=fuel&fuel_request=2&fuel_status=pending&fuel_tab=logs&fuel_search=pump&fuel_page=2',
        );

        expect(url.searchParams.get('view')).toBe('reports');
        expect(url.searchParams.get('report')).toBe('asset');
        expect(url.searchParams.has('fuel_request')).toBe(false);
        expect(url.searchParams.has('fuel_status')).toBe(false);
        expect(url.searchParams.has('fuel_tab')).toBe(false);
        expect(url.searchParams.has('fuel_search')).toBe(false);
        expect(url.searchParams.has('fuel_page')).toBe(false);
    });

    it('clears sos_tab when leaving or reopening SOS incidents from the sidebar', () => {
        const toOverview = navigationUrl(
            manager,
            manager[0],
            'https://ops.test/?view=sos&sos_tab=history',
        );
        expect(toOverview.searchParams.get('view')).toBe('overview');
        expect(toOverview.searchParams.has('sos_tab')).toBe(false);

        const toSos = navigationUrl(
            manager,
            manager[8],
            'https://ops.test/?view=sos&sos_tab=history',
        );
        expect(toSos.searchParams.get('view')).toBe('sos');
        expect(toSos.searchParams.has('sos_tab')).toBe(false);
    });

    it('clears report_meter_flagged, job_id, user_search, and operator_search when switching sections', () => {
        const fromReports = navigationUrl(
            manager,
            manager[0],
            'https://ops.test/?view=reports&report_meter_flagged=1&job_id=42&user_search=Maria&operator_search=Carlos',
        );

        expect(fromReports.searchParams.get('view')).toBe('overview');
        expect(fromReports.searchParams.has('report_meter_flagged')).toBe(
            false,
        );
        expect(fromReports.searchParams.has('job_id')).toBe(false);
        expect(fromReports.searchParams.has('user_search')).toBe(false);
        expect(fromReports.searchParams.has('operator_search')).toBe(false);
    });

    it('leaves no report days or filters behind when switching sections', () => {
        const next = navigationUrl(
            manager,
            manager[0],
            'https://ops.test/?view=reports&report=dispatch&from=2026-12-21&to=2026-12-27&outcome=late&scope=cranes&sort=lowest&list_page=2',
        );

        expect(next.search).toBe('?view=overview');
    });
});
