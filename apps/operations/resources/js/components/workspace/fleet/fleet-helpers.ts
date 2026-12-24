import { isFleetHistoryView } from '@/components/workspace/fleet/fleet-history-view';
import type { FleetHistoryTab } from '@/components/workspace/fleet/fleet-history-view';
import type { FleetCategoryFilter } from '@/components/workspace/fleet/fleet-queue';

export type FleetScope = 'all' | 'fleet' | 'equipment';
export type FleetViewMode = 'list' | 'map' | FleetHistoryTab;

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

/** The props a fleet filter, scope, search, window, page, or deep-link reload requests. */
export const FLEET_PROPS = [
    'assets',
    'assets_total',
    'assets_pagination',
    'selectedAsset',
];

export interface FleetUrlState {
    scope: FleetScope;
    search: string;
    category: FleetCategoryFilter;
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
