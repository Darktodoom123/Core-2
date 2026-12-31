import { useServerListQuery } from '@/components/workspace/use-server-list-query';
import {
    defaultFilter,
    FUEL_PROPS,
    fuelUrl,
    readFuelUrl,
} from './fuel-helpers';
import type {
    FuelSourceFilter,
    FuelStatusFilter,
    FuelTab,
} from './fuel-helpers';

/**
 * The fuel view lives in the URL (tab, stage, source, search, page and the open
 * request). Stage, source, search and page are applied by the server, so counts
 * and totals cover every request.
 */
export function useFuelQuery() {
    const list = useServerListQuery({
        read: readFuelUrl,
        write: fuelUrl,
        props: FUEL_PROPS,
    });

    const hasFilters =
        list.state.status !== defaultFilter(list.state.tab) ||
        list.state.fuelSource !== 'all' ||
        list.state.search.trim() !== '';

    return {
        state: list.state,
        searchDraft: list.searchDraft,
        pending: list.pending,
        hasFilters,
        changeSearch: list.changeSearch,
        selectRequest: list.select,
        /** Loads and opens a request that may not be in the current list. */
        openRequest: (selectedId: number) => list.update({ selectedId }),
        jumpToRequest: (selectedId: number, search?: string) =>
            list.update({
                tab: 'requests',
                status: 'all',
                fuelSource: 'all',
                search: search ?? '',
                selectedId,
            }),
        setPage: list.setPage,
        setStatus: (status: FuelStatusFilter) => list.update({ status }),
        setFuelSource: (fuelSource: FuelSourceFilter) =>
            list.update({ fuelSource }),
        setTab: (tab: FuelTab, status: FuelStatusFilter = defaultFilter(tab)) =>
            list.update({ tab, status }),
        clearFilters: () =>
            list.update({
                status: defaultFilter(list.current().tab),
                fuelSource: 'all',
                search: '',
            }),
    };
}
