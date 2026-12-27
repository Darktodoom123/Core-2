import { router, usePage } from '@inertiajs/react';
import { useMemo, useState } from 'react';
import { isFleetAssetCategory } from '@/components/workspace/fleet/fleet-asset-classification';
import { FLEET_PROPS } from '@/components/workspace/fleet/fleet-helpers';
import type { FleetViewMode } from '@/components/workspace/fleet/fleet-helpers';
import type { FleetCategoryFilter } from '@/components/workspace/fleet/fleet-queue';
import { useFleetQuery } from '@/components/workspace/fleet/use-fleet-query';
import { localDateTimeToIso, toLocalDateTimeInput } from '@/lib/date-utils';
import { LIST_TITLES, readFleetFilterFromUrl } from './fleet-surface-filters';
import type { FleetAttentionFilter } from './fleet-surface-filters';
import type { FleetSurfaceHookInputs } from './fleet-surface-hook-inputs';

export function useFleetSurfaceFilters({
    assets,
    initialViewMode,
    pagination,
    selectedAssetProp,
}: FleetSurfaceHookInputs) {
    const page = usePage();
    const isServerPaginated = pagination !== undefined;
    const fleetQuery = useFleetQuery(initialViewMode);
    const initialFleetFilter = readFleetFilterFromUrl(
        typeof window === 'undefined' ? page.url : window.location.href,
    );
    const scopeParam =
        new URLSearchParams(
            (typeof window === 'undefined'
                ? page.url
                : window.location.href
            ).split('?')[1] ?? '',
        ).get('asset_scope') ?? '';
    // The page title is in the shell header; this names the list on it.
    const listTitle = LIST_TITLES[scopeParam] ?? 'All assets';
    const [viewMode, setViewMode] = useState<FleetViewMode>(
        initialFleetFilter.view ?? initialViewMode,
    );
    const [localSearchQuery, setLocalSearchQuery] = useState(
        initialFleetFilter.search,
    );
    const [localCategoryFilter, setLocalCategoryFilter] =
        useState<FleetCategoryFilter>(initialFleetFilter.category);
    const searchQuery = isServerPaginated
        ? fleetQuery.searchDraft
        : localSearchQuery;
    const categoryFilter = isServerPaginated
        ? fleetQuery.state.category
        : localCategoryFilter;
    const [windowOpen, setWindowOpen] = useState(
        Boolean(initialFleetFilter.freeFrom && initialFleetFilter.freeUntil),
    );
    const [freeFromDraft, setFreeFromDraft] = useState(
        toLocalDateTimeInput(initialFleetFilter.freeFrom),
    );
    const [freeUntilDraft, setFreeUntilDraft] = useState(
        toLocalDateTimeInput(initialFleetFilter.freeUntil),
    );
    const [appliedFreeFrom, setAppliedFreeFrom] = useState(
        initialFleetFilter.freeFrom,
    );
    const [appliedFreeUntil, setAppliedFreeUntil] = useState(
        initialFleetFilter.freeUntil,
    );
    const [windowError, setWindowError] = useState<string | null>(null);
    const [prevPageUrl, setPrevPageUrl] = useState(page.url);
    const mapCategoryFilter = isFleetAssetCategory(categoryFilter)
        ? categoryFilter
        : null;

    const [localTriageFilter, setLocalTriageFilter] =
        useState<FleetAttentionFilter | null>(null);
    // With server pages the attention filter narrows the whole list, via the URL.
    // Tracking freshness lives in the tracking service, so that one filter stays
    // on the loaded page and says so in its label.
    const triageFilter =
        isServerPaginated && localTriageFilter !== 'stale_gps'
            ? fleetQuery.state.attention
            : localTriageFilter;
    const setTriageFilter = (filter: FleetAttentionFilter | null) => {
        setLocalTriageFilter(filter);

        if (isServerPaginated) {
            const serverFilter = filter === 'stale_gps' ? null : filter;

            if (serverFilter !== fleetQuery.state.attention) {
                fleetQuery.setAttention(serverFilter);
            }
        }
    };
    const [localScopeTab, setLocalScopeTab] = useState<
        'all' | 'fleet' | 'equipment'
    >(
        scopeParam === 'fleet' || scopeParam === 'equipment'
            ? scopeParam
            : 'all',
    );

    if (page.url !== prevPageUrl) {
        setPrevPageUrl(page.url);
        const synced = readFleetFilterFromUrl(page.url);
        const nextView = synced.view ?? initialViewMode;

        if (nextView !== viewMode) {
            setViewMode(nextView);
        }

        if (
            synced.freeFrom !== appliedFreeFrom ||
            synced.freeUntil !== appliedFreeUntil
        ) {
            setAppliedFreeFrom(synced.freeFrom);
            setFreeFromDraft(toLocalDateTimeInput(synced.freeFrom));
            setAppliedFreeUntil(synced.freeUntil);
            setFreeUntilDraft(toLocalDateTimeInput(synced.freeUntil));
            setWindowOpen(Boolean(synced.freeFrom && synced.freeUntil));
        }

        if (!isServerPaginated) {
            if (synced.search !== localSearchQuery) {
                setLocalSearchQuery(synced.search);
            }

            if (synced.category !== localCategoryFilter) {
                setLocalCategoryFilter(synced.category);
            }

            const nextScope: 'all' | 'fleet' | 'equipment' =
                scopeParam === 'fleet' || scopeParam === 'equipment'
                    ? scopeParam
                    : 'all';

            if (nextScope !== localScopeTab) {
                setLocalScopeTab(nextScope);
            }
        }
    }

    const scopeTab = isServerPaginated ? fleetQuery.state.scope : localScopeTab;
    const [fallbackDefaultAssetId] = useState<number | null>(() => {
        if (
            fleetQuery.state.selectedId !== null &&
            (assets.some((asset) => asset.id === fleetQuery.state.selectedId) ||
                selectedAssetProp?.id === fleetQuery.state.selectedId)
        ) {
            return fleetQuery.state.selectedId;
        }

        return assets.length > 0 ? assets[0].id : null;
    });
    const [isMobileDetailOpen, setIsMobileDetailOpen] = useState(false);

    const handleScopeTabChange = (nextScope: 'all' | 'fleet' | 'equipment') => {
        setLocalScopeTab(nextScope);
        setIsMobileDetailOpen(false);

        if (isServerPaginated) {
            fleetQuery.setScope(nextScope);

            return;
        }

        if (scopeParam !== '') {
            // The current server response was pre-filtered by ?asset_scope=;
            // reload without asset_scope so unified Fleet has all units loaded.
            const url = new URL(window.location.href);

            if (nextScope === 'all') {
                url.searchParams.delete('asset_scope');
            } else {
                url.searchParams.set('asset_scope', nextScope);
            }

            router.get(
                `${url.pathname}${url.search}${url.hash}`,
                {},
                {
                    only: FLEET_PROPS,
                    preserveState: true,
                    preserveScroll: true,
                    replace: true,
                },
            );
        }
    };

    const scopeCounts = useMemo(() => {
        let vehicles = 0;
        let equipment = 0;

        for (const a of assets) {
            if (a.kind === 'truck' || a.kind === 'vehicle') {
                vehicles += 1;
            } else {
                equipment += 1;
            }
        }

        return {
            all: assets.length,
            fleet: vehicles,
            equipment,
        };
    }, [assets]);

    const buildFleetFilterUrl = (
        nextSearch: string,
        nextCategory: FleetCategoryFilter,
        nextView: FleetViewMode = viewMode,
        nextFreeFrom: string = appliedFreeFrom,
        nextFreeUntil: string = appliedFreeUntil,
    ): string | null => {
        if (typeof window === 'undefined') {
            return null;
        }

        const url = new URL(window.location.href);

        if (nextSearch.trim() !== '') {
            url.searchParams.set('asset_search', nextSearch);
        } else {
            url.searchParams.delete('asset_search');
        }

        if (nextCategory !== 'all') {
            url.searchParams.set('asset_category', nextCategory);
        } else {
            url.searchParams.delete('asset_category');
        }

        if (nextFreeFrom.trim() !== '' && nextFreeUntil.trim() !== '') {
            url.searchParams.set('asset_free_from', nextFreeFrom);
            url.searchParams.set('asset_free_until', nextFreeUntil);
        } else {
            url.searchParams.delete('asset_free_from');
            url.searchParams.delete('asset_free_until');
        }

        // The tracking section opens on the map, so its list view is explicit.
        if (nextView !== initialViewMode) {
            url.searchParams.set('asset_view', nextView);
        } else {
            url.searchParams.delete('asset_view');
        }

        const nextRelative = `${url.pathname}${url.search}${url.hash}`;

        router.replace({
            url: nextRelative,
            preserveScroll: true,
            preserveState: true,
        });

        return nextRelative;
    };

    const syncFleetFilterUrl = (
        nextSearch: string,
        nextCategory: FleetCategoryFilter,
        nextView: FleetViewMode = viewMode,
        nextFreeFrom: string = appliedFreeFrom,
        nextFreeUntil: string = appliedFreeUntil,
    ) => {
        buildFleetFilterUrl(
            nextSearch,
            nextCategory,
            nextView,
            nextFreeFrom,
            nextFreeUntil,
        );
    };

    const reloadAssetsWithWindow = (nextFrom: string, nextUntil: string) => {
        setAppliedFreeFrom(nextFrom);
        setAppliedFreeUntil(nextUntil);

        if (isServerPaginated) {
            fleetQuery.setWindow(nextFrom, nextUntil);

            return;
        }

        const nextUrl = buildFleetFilterUrl(
            searchQuery,
            categoryFilter,
            viewMode,
            nextFrom,
            nextUntil,
        );

        if (nextUrl) {
            router.get(
                nextUrl,
                {},
                {
                    only: FLEET_PROPS,
                    preserveState: true,
                    preserveScroll: true,
                    replace: true,
                },
            );
        }
    };

    const handleApplyWindow = () => {
        const trimmedFrom = freeFromDraft.trim();
        const trimmedUntil = freeUntilDraft.trim();

        if (!trimmedFrom || !trimmedUntil) {
            setWindowError('Choose both a start and end time.');

            return;
        }

        const startMs = Date.parse(trimmedFrom);
        const endMs = Date.parse(trimmedUntil);

        if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
            setWindowError('End time must be after start time.');

            return;
        }

        setWindowError(null);
        reloadAssetsWithWindow(
            localDateTimeToIso(trimmedFrom),
            localDateTimeToIso(trimmedUntil),
        );
    };

    const handleClearWindow = () => {
        setWindowError(null);
        setFreeFromDraft('');
        setFreeUntilDraft('');
        setWindowOpen(false);

        if (appliedFreeFrom || appliedFreeUntil) {
            reloadAssetsWithWindow('', '');
        }
    };

    const handleSearchChange = (query: string) => {
        if (isServerPaginated) {
            fleetQuery.changeSearch(query);

            return;
        }

        setLocalSearchQuery(query);
        syncFleetFilterUrl(query, categoryFilter);
    };

    const handleCategoryFilterChange = (category: FleetCategoryFilter) => {
        if (isServerPaginated) {
            fleetQuery.setCategory(category);

            return;
        }

        setLocalCategoryFilter(category);
        syncFleetFilterUrl(searchQuery, category);
    };

    return {
        page,
        isServerPaginated,
        fleetQuery,
        initialFleetFilter,
        scopeParam,
        listTitle,
        viewMode,
        setViewMode,
        localSearchQuery,
        setLocalSearchQuery,
        localCategoryFilter,
        setLocalCategoryFilter,
        searchQuery,
        categoryFilter,
        windowOpen,
        setWindowOpen,
        freeFromDraft,
        setFreeFromDraft,
        freeUntilDraft,
        setFreeUntilDraft,
        appliedFreeFrom,
        setAppliedFreeFrom,
        appliedFreeUntil,
        setAppliedFreeUntil,
        windowError,
        setWindowError,
        prevPageUrl,
        setPrevPageUrl,
        mapCategoryFilter,
        triageFilter,
        setTriageFilter,
        setLocalTriageFilter,
        localScopeTab,
        setLocalScopeTab,
        scopeTab,
        fallbackDefaultAssetId,
        isMobileDetailOpen,
        setIsMobileDetailOpen,
        handleScopeTabChange,
        scopeCounts,
        buildFleetFilterUrl,
        syncFleetFilterUrl,
        reloadAssetsWithWindow,
        handleApplyWindow,
        handleClearWindow,
        handleSearchChange,
        handleCategoryFilterChange,
    };
}

export type FleetSurfaceFilterState = ReturnType<typeof useFleetSurfaceFilters>;
