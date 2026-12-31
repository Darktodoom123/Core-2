import { useCallback } from 'react';
import { useServerListQuery } from '@/components/workspace/use-server-list-query';
import type {
    FleetAttentionFilter,
    FleetCategoryFilter,
} from './fleet-filter-options';
import {
    assetOpenHref,
    FLEET_PROPS,
    fleetUrl,
    readFleetUrl,
} from './fleet-helpers';
import type { FleetScope, FleetViewMode } from './fleet-helpers';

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
        stepPerChange: true,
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
        /** `view` switches to that view in the same navigation. */
        selectAsset: (selectedId: number | null, view?: FleetViewMode) =>
            list.remember(view ? { selectedId, view } : { selectedId }),
        /** Selects the asset as a new history step, with its panel open. */
        openAsset: (
            selectedId: number,
            view?: FleetViewMode,
            onOpened?: () => void,
        ) =>
            list.remember(
                view ? { selectedId, view } : { selectedId },
                (url) => assetOpenHref(url, true),
                onOpened,
            ),
        /** Switches the view, keeping the filters, page and open asset. */
        showView: (view: FleetViewMode) =>
            list.remember({ view: view === defaultView ? null : view }),
        setPage: list.setPage,
        setScope: (scope: FleetScope) => list.update({ scope }),
        setCategory: (category: FleetCategoryFilter) =>
            list.update({ category }),
        setAttention: (attention: FleetAttentionFilter | null) => {
            const previous = list.current().attention;

            if (attention === previous) {
                return;
            }

            // Stale GPS is judged in the browser, so it only rewrites the
            // address unless a server filter has to come off.
            const isLocalChange =
                (attention === 'stale_gps' || previous === 'stale_gps') &&
                (attention === null || attention === 'stale_gps') &&
                (previous === null || previous === 'stale_gps');

            if (isLocalChange) {
                list.remember({ attention });
            } else {
                list.update({ attention });
            }
        },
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
            list.update(
                {
                    scope: 'all',
                    search: '',
                    category: 'all',
                    attention: null,
                    freeFrom: '',
                    freeUntil: '',
                    selectedId,
                },
                // The unit is already open here, so Back must not show it twice.
                true,
            ),
    };
}
