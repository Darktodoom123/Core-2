import { useCallback } from 'react';
import { useServerListQuery } from '@/components/workspace/use-server-list-query';
import { FLEET_PROPS, fleetUrl, readFleetUrl } from './fleet-helpers';
import type { FleetScope, FleetViewMode } from './fleet-helpers';
import type { FleetCategoryFilter } from './fleet-queue';
import type { FleetAttentionFilter } from './surface/fleet-surface-filters';

/**
 * Keeps the fleet registry's scope, search, category, availability window,
 * view mode, page, and selected asset synchronized with the URL and backed by
 * Inertia partial reloads against WorkspaceAssetsQuery.
 */
export function useFleetQuery(defaultView: FleetViewMode = 'list') {
    const write = useCallback(
        (state: Parameters<typeof fleetUrl>[0], href: string) =>
            fleetUrl(state, href, defaultView),
        [defaultView],
    );

    const list = useServerListQuery({
        read: readFleetUrl,
        write,
        props: FLEET_PROPS,
    });

    const hasFilters =
        list.state.scope !== 'all' ||
        list.state.category !== 'all' ||
        list.state.attention !== null ||
        list.state.search.trim() !== '' ||
        (list.state.freeFrom.trim() !== '' &&
            list.state.freeUntil.trim() !== '');

    return {
        state: list.state,
        searchDraft: list.searchDraft,
        pending: list.pending,
        hasFilters,
        changeSearch: list.changeSearch,
        selectAsset: list.select,
        setPage: list.setPage,
        setScope: (scope: FleetScope) => list.update({ scope }),
        setCategory: (category: FleetCategoryFilter) =>
            list.update({ category }),
        setAttention: (attention: FleetAttentionFilter | null) =>
            list.update({ attention }),
        setWindow: (freeFrom: string, freeUntil: string) =>
            list.update({ freeFrom, freeUntil }),
        setView: (view: FleetViewMode) => {
            const current = list.current();
            list.update({
                view,
                selectedId: current.selectedId,
            });
        },
        clearFilters: () =>
            list.update({
                search: '',
                category: 'all',
                attention: null,
                freeFrom: '',
                freeUntil: '',
            }),
        /** Drops every filter, scope included, but keeps the given asset open. */
        showAsset: (selectedId: number) =>
            list.update({
                scope: 'all',
                search: '',
                category: 'all',
                attention: null,
                freeFrom: '',
                freeUntil: '',
                selectedId,
            }),
    };
}
