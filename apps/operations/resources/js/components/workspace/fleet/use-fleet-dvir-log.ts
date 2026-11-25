import { useMemo } from 'react';
import { useCursorFeed } from '@/hooks/use-cursor-feed';
import type { DvirInspectionViewModel } from '@/types/workspace';

export type FleetDvirScope = 'all' | 'fleet' | 'equipment';
export type FleetDvirStatusFilter =
    'all' | 'needs_attention' | 'pre_trip' | 'post_trip';
export type FleetDvirCategory =
    'all' | 'tower_cranes' | 'mobile_cranes' | 'heavy_equipment' | 'transport';
export type FleetDvirRange = 'all' | '7' | '30' | '90' | '365';

export interface FleetDvirAssetRef {
    id: number;
    code: string;
    name: string;
    kind: string | null;
    subtype: string | null;
}

export interface FleetDvirRecord extends DvirInspectionViewModel {
    asset: FleetDvirAssetRef | null;
}

export interface FleetDvirQuery {
    scope: FleetDvirScope;
    filter: FleetDvirStatusFilter;
    category: FleetDvirCategory;
    range: FleetDvirRange;
    search: string;
}

export const FLEET_DVIR_PAGE_SIZE = 20;

/** Build the `/operations/dvir-history` query string for a filter set. */
export function fleetDvirParams(query: FleetDvirQuery): URLSearchParams {
    const params = new URLSearchParams({ limit: String(FLEET_DVIR_PAGE_SIZE) });
    const search = query.search.trim();

    if (query.scope !== 'all') {
        params.set('scope', query.scope);
    }

    if (query.filter !== 'all') {
        params.set('filter', query.filter);
    }

    if (query.category !== 'all') {
        params.set('category', query.category);
    }

    if (query.range !== 'all') {
        params.set('days', query.range);
    }

    if (search !== '') {
        params.set('search', search);
    }

    return params;
}

/** Server-paged fleet-wide DVIR log; `query` must be state (stable identity). */
export function useFleetDvirLog(query: FleetDvirQuery) {
    const params = useMemo(() => fleetDvirParams(query), [query]);

    return useCursorFeed<FleetDvirRecord>(
        '/operations/dvir-history',
        params,
        'Unable to load DVIR history. Try again.',
    );
}
