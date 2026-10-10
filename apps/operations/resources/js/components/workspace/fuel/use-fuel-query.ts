import { useServerListQuery } from '@/components/workspace/use-server-list-query';
import {
    defaultFilter,
    FUEL_PROPS,
    fuelUrl,
    readFuelUrl,
} from './fuel-helpers';
import type { FuelStatusFilter, FuelTab } from './fuel-helpers';

/**
 * The fuel view lives in the URL (tab, stage, search, page and the open
 * request). Stage, search and page are applied by the server, so counts and
 * totals cover every request.
 */
export function useFuelQuery() {
    const list = useServerListQuery({
        read: readFuelUrl,
        write: fuelUrl,
        props: FUEL_PROPS,
    });

    return {
        state: list.state,
        searchDraft: list.searchDraft,
        pending: list.pending,
        changeSearch: list.changeSearch,
        selectRequest: list.select,
        setPage: list.setPage,
        setStatus: (status: FuelStatusFilter) => list.update({ status }),
        setTab: (tab: FuelTab, status: FuelStatusFilter = defaultFilter(tab)) =>
            list.update({ tab, status }),
        clearFilters: () =>
            list.update({
                status: defaultFilter(list.current().tab),
                search: '',
            }),
    };
}
