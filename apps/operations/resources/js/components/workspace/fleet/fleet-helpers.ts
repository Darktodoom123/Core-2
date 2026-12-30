import type {
    FleetAttentionFilter,
    FleetCategoryFilter,
} from '@/components/workspace/fleet/fleet-filter-options';
import { isFleetHistoryView } from '@/components/workspace/fleet/fleet-history-view';
import type { FleetHistoryTab } from '@/components/workspace/fleet/fleet-history-view';

export type FleetScope = 'all' | 'fleet' | 'equipment';
export type FleetViewMode = 'list' | 'map' | FleetHistoryTab;

/**
 * `asset_attention` values, mirroring WorkspaceAssetsQuery::ATTENTION.
 * `stale_gps` is the exception: the server ignores it and the browser narrows
 * the loaded page, so it is kept in the address with the rest.
 */
const ATTENTION_VALUES = [
    'needs_attention',
    'due_soon',
    'stale_gps',
    'lockouts',
    'blocking_orders',
    'dvir_defects',
    'permit_expired',
    'permit_expiring',
    'permit_missing',
] as const;

export const FLEET_FILTER_VALUES: readonly FleetCategoryFilter[] = [
    'all',
    'tower_cranes',
    'mobile_cranes',
    'heavy_equipment',
    'transport',
    'other',
    'available',
    'working',
    'maintenance',
    'inspection',
];

/** The Fleet page's answer line: how big the register is and what is blocked. */
export function fleetSubtitle(
    total: number,
    blocked: number,
    scope: string | null,
): string {
    const [one, many] =
        scope === 'fleet'
            ? ['truck or vehicle', 'trucks and vehicles']
            : scope === 'equipment'
              ? ['crane or equipment unit', 'cranes and equipment']
              : ['asset', 'assets'];

    return `${total} ${total === 1 ? one : many} · ${blocked} ${blocked === 1 ? 'needs' : 'need'} attention · register from Core 3`;
}

/** Says the unit panel is open where it replaces the list. */
const ASSET_OPEN_PARAM = 'asset_open';

export function isAssetOpen(href: string): boolean {
    const params = new URL(href, 'http://localhost').searchParams;

    return params.has(ASSET_OPEN_PARAM) && params.has('asset');
}

export function assetOpenHref(href: string, open: boolean): string {
    const url = new URL(href, 'http://localhost');

    if (open) {
        url.searchParams.set(ASSET_OPEN_PARAM, '1');
    } else {
        url.searchParams.delete(ASSET_OPEN_PARAM);
    }

    return `${url.pathname}${url.search}${url.hash}`;
}

/** The props a fleet filter, scope, search, window, page, or deep-link reload requests. */
export const FLEET_PROPS = [
    'assets',
    'assets_total',
    'assets_pagination',
    'selectedAsset',
];

/**
 * What a save in the unit panel asks back. A full answer would defer the list,
 * and its loading screen would take the panel, its open tab, its message and
 * the keyboard's place away.
 */
export const FLEET_SAVE_PROPS = [
    ...FLEET_PROPS,
    'locations',
    'badges',
    'errors',
    'flash',
];

export interface FleetUrlState {
    scope: FleetScope;
    search: string;
    category: FleetCategoryFilter;
    attention: FleetAttentionFilter | null;
    view: FleetViewMode | null;
    freeFrom: string;
    freeUntil: string;
    page: number;
    selectedId: number | null;
}

function isScope(value: string | null): value is Exclude<FleetScope, 'all'> {
    return value === 'fleet' || value === 'equipment';
}

function isCategory(value: string | null): value is FleetCategoryFilter {
    return (
        value !== null &&
        FLEET_FILTER_VALUES.includes(value as FleetCategoryFilter)
    );
}

function readAttention(value: string | null): FleetAttentionFilter | null {
    return ATTENTION_VALUES.find((known) => known === value) ?? null;
}

/** Reads the fleet view from a URL; unknown values fall back to defaults. */
export function readFleetUrl(href: string): FleetUrlState {
    try {
        const params = new URL(href, 'http://localhost').searchParams;
        const scopeParam = params.get('asset_scope');
        const category = params.get('asset_category');
        const view = params.get('asset_view');
        const page = Number(params.get('asset_page') ?? params.get('page'));
        const selectedId = Number(params.get('asset'));

        return {
            scope: isScope(scopeParam) ? scopeParam : 'all',
            search: params.get('asset_search') ?? '',
            category: isCategory(category) ? category : 'all',
            attention: readAttention(params.get('asset_attention')),
            view:
                view === 'map' || view === 'list' || isFleetHistoryView(view)
                    ? view
                    : null,
            freeFrom: params.get('asset_free_from') ?? '',
            freeUntil: params.get('asset_free_until') ?? '',
            page: Number.isInteger(page) && page > 1 ? page : 1,
            selectedId:
                Number.isInteger(selectedId) && selectedId > 0
                    ? selectedId
                    : null,
        };
    } catch {
        return {
            scope: 'all',
            search: '',
            category: 'all',
            attention: null,
            view: null,
            freeFrom: '',
            freeUntil: '',
            page: 1,
            selectedId: null,
        };
    }
}

/** The current URL with the fleet view written into it. */
export function fleetUrl(
    state: FleetUrlState,
    href: string,
    defaultView: FleetViewMode = 'list',
): string {
    const url = new URL(href, 'http://localhost');
    const params = url.searchParams;
    const hasWindow =
        state.freeFrom.trim() !== '' && state.freeUntil.trim() !== '';
    const values: Array<[string, string, boolean]> = [
        ['asset_scope', state.scope, state.scope !== 'all'],
        ['asset_search', state.search.trim(), state.search.trim() !== ''],
        ['asset_category', state.category, state.category !== 'all'],
        ['asset_attention', state.attention ?? '', state.attention !== null],
        ['asset_free_from', state.freeFrom.trim(), hasWindow],
        ['asset_free_until', state.freeUntil.trim(), hasWindow],
        [
            'asset_view',
            state.view ?? defaultView,
            state.view !== null && state.view !== defaultView,
        ],
        ['asset_page', String(state.page), state.page > 1],
        ['asset', String(state.selectedId ?? ''), state.selectedId !== null],
    ];

    ['page'].forEach((key) => params.delete(key));

    if (state.selectedId === null) {
        params.delete(ASSET_OPEN_PARAM);
    }

    values.forEach(([key, value, keep]) => {
        if (keep) {
            params.set(key, value);
        } else {
            params.delete(key);
        }
    });

    const search = params.toString();

    return `${url.pathname}${search ? `?${search}` : ''}${url.hash}`;
}
