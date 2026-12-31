import type {
    WorkspaceNavigationGroup,
    WorkspaceNavigationItem,
    WorkspaceSection,
} from '@/types/workspace';

/**
 * Sidebar helpers for the v2 shell (Docs/design/Design.md, "Web redesign v2").
 *
 * The server's navigation is the role and permission source. Several items can
 * open the same section with different query parameters (Fleet and Cranes &
 * equipment both open `assets`), so items are told apart by `key`.
 */

export const NAV_GROUP_LABELS: Record<WorkspaceNavigationGroup, string> = {
    operations: 'Operations',
    records: 'Records',
    administration: 'Administration',
};

const GROUP_ORDER: Array<WorkspaceNavigationGroup | null> = [
    null,
    'operations',
    'records',
    'administration',
];

/**
 * Filter params a section keeps in the URL. They are cleared when an item
 * switches the section to another view, so a search or page from one view is
 * not applied to the next.
 */
const SECTION_FILTER_PARAMS: Partial<Record<WorkspaceSection, string[]>> = {
    assets: [
        'asset_scope',
        'asset_search',
        'asset_category',
        'asset_attention',
        'asset_free_from',
        'asset_free_until',
        'asset_page',
        'asset_view',
        'asset',
    ],
    assign: [
        'assign_tab',
        'operator_search',
        'operator_state',
        'operator_date',
        'operator_page',
        'project',
        'phase',
        'crew_week',
    ],
    archive: ['archive_search', 'archive_page'],
    dispatch: [
        'dispatch_workspace',
        'dispatch_intake',
        'dispatch_job',
        'dispatch_q',
        'dispatch_page',
        'dispatch_period',
        'dispatch_source',
        'dispatch_tab',
        'dispatch_view',
        'dispatch_mode',
        'dispatch_date',
        'dispatch_attention',
        'dispatch_delayed',
        'dispatch_stage',
        'dispatch_outcome',
        'dispatch_needs_assignment',
        'dispatch_intake_mode',
    ],
    fuel: [
        'fuel_tab',
        'fuel_status',
        'fuel_source',
        'fuel_search',
        'fuel_page',
        'fuel_request',
        'fuel_week',
    ],
    'gpt-recommendations': ['selected', 'gpt_history_page'],
    reports: [
        'report',
        'asset_id',
        'report_search',
        'report_page',
        'report_meter_flagged',
        'report_from',
        'report_to',
        'from',
        'to',
        'outcome',
        'scope',
        'sort',
        'list_page',
        'first',
        'fuel_week',
        'job_id',
        'job_report',
        'operator_id',
        'flag',
        'days',
        'search',
    ],
    sos: ['sos_tab', 'sos_incident'],
    users: ['user_search'],
};

export interface NavigationGroup {
    id: WorkspaceNavigationGroup | 'main';
    label: string | null;
    items: WorkspaceNavigationItem[];
}

export function navKey(item: WorkspaceNavigationItem): string {
    return item.key ?? item.id;
}

function paramsMatch(
    item: WorkspaceNavigationItem,
    search: URLSearchParams,
): boolean {
    return Object.entries(item.params ?? {}).every(
        ([name, value]) => search.get(name) === value,
    );
}

/**
 * The item the sidebar marks as current: among the items that open `section`,
 * the one whose params all match the URL, preferring the most specific. An
 * item without params is the section's default. Null when nothing fits, such
 * as an old `view=assets` link that shows every asset.
 */
export function activeNavigationItem(
    navigation: ReadonlyArray<WorkspaceNavigationItem>,
    section: WorkspaceSection | null,
    search: string,
): WorkspaceNavigationItem | null {
    if (section === null) {
        return null;
    }

    const params = new URLSearchParams(search);
    const candidates = navigation
        .filter((item) => item.id === section && paramsMatch(item, params))
        .sort(
            (left, right) =>
                Object.keys(right.params ?? {}).length -
                Object.keys(left.params ?? {}).length,
        );

    return candidates[0] ?? null;
}

/** Items in sidebar order: the ungrouped top block, then Records, then Administration. */
export function groupNavigation(
    navigation: ReadonlyArray<WorkspaceNavigationItem>,
): NavigationGroup[] {
    return GROUP_ORDER.map((group) => ({
        id: group ?? ('main' as const),
        label: group === null ? null : NAV_GROUP_LABELS[group],
        items: navigation.filter((item) => (item.group ?? null) === group),
    })).filter((group) => group.items.length > 0);
}

const NAV_SEARCH_ALIASES: Partial<Record<string, string>> = {
    overview: 'today home dashboard kpis',
    dispatch: 'jobs bookings trips schedule incoming work',
    assign: 'assignments coverage drivers operators crew qualifications hos',
    fleet: 'trucks vehicles vans trailers transport cranes tower mobile heavy equipment machinery rigging fleet assets maintenance lockout',
    equipment: 'cranes tower mobile heavy equipment machinery rigging lockout',
    fuel: 'refuel approvals receipts variance logs weekly summary',
    reports:
        'completion records job reports weekly report utilization fuel summary exports analytics',
    'asset-reports': 'weekly report utilization exports analytics',
    archive: 'archived dispatches history',
    sos: 'sos emergency incidents history false alarm safety',
    users: 'roles permissions accounts staff',
    'gpt-recommendations': 'ai advice suggestions',
    audit: 'audit trail history events',
};

/** Items whose label, group, or search aliases contain the query, ignoring case. */
export function filterNavigation(
    navigation: ReadonlyArray<WorkspaceNavigationItem>,
    query: string,
): WorkspaceNavigationItem[] {
    const needle = query.trim().toLowerCase();

    if (needle === '') {
        return [...navigation];
    }

    return navigation.filter((item) =>
        [
            item.label,
            item.group ? NAV_GROUP_LABELS[item.group] : '',
            NAV_SEARCH_ALIASES[navKey(item)] ?? '',
        ]
            .join(' ')
            .toLowerCase()
            .includes(needle),
    );
}

/**
 * The URL for opening `item` from `currentUrl`: sets `view`, removes the
 * params that pick a sibling item's view and the section's own filters, then
 * applies the item's params. Params of other sections are left alone.
 */
export function clearSectionFilterParams(
    section: WorkspaceSection,
    url: URL,
): void {
    (SECTION_FILTER_PARAMS[section] ?? []).forEach((name) =>
        url.searchParams.delete(name),
    );
}

export function navigationUrl(
    navigation: ReadonlyArray<WorkspaceNavigationItem>,
    item: WorkspaceNavigationItem,
    currentUrl: string,
): URL {
    const url = new URL(currentUrl);
    const siblingParams = navigation
        .filter((other) => other.id === item.id)
        .flatMap((other) => Object.keys(other.params ?? {}));

    siblingParams.forEach((name) => url.searchParams.delete(name));
    clearSectionFilterParams(item.id, url);
    clearOtherSectionParams(navigation, item.id, url);
    url.searchParams.set('view', item.id);
    url.searchParams.delete('tab');
    Object.entries(item.params ?? {}).forEach(([name, value]) =>
        url.searchParams.set(name, value),
    );

    return url;
}

/**
 * Removes, in place, the params that pick a sidebar item's view in sections
 * other than `section`. Otherwise an `asset_scope` left from Fleet would scope
 * a later "open assets" link from Today to trucks only.
 */
export function clearOtherSectionParams(
    navigation: ReadonlyArray<WorkspaceNavigationItem>,
    section: WorkspaceSection,
    url: URL,
): void {
    const ownParams = new Set([
        ...navigation
            .filter((item) => item.id === section)
            .flatMap((item) => Object.keys(item.params ?? {})),
        ...(SECTION_FILTER_PARAMS[section] ?? []),
    ]);

    const otherViewParams = navigation
        .filter((item) => item.id !== section)
        .flatMap((item) => Object.keys(item.params ?? {}));

    const otherFilterParams = (
        Object.entries(SECTION_FILTER_PARAMS) as Array<
            [WorkspaceSection, string[]]
        >
    )
        .filter(([otherSection]) => otherSection !== section)
        .flatMap(([, keys]) => keys);

    [...otherViewParams, ...otherFilterParams]
        .filter((name) => !ownParams.has(name))
        .forEach((name) => url.searchParams.delete(name));
}

/**
 * Exempts emergency SOS navigation from unsaved-draft prompts so incident
 * response is never blocked behind a confirmation dialog.
 */
export function isSosNavigationUrl(url: URL): boolean {
    const targetSection =
        url.searchParams.get('view') || url.searchParams.get('section');

    return targetSection === 'sos';
}
