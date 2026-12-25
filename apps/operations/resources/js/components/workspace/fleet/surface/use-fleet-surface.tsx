import { router, usePage } from '@inertiajs/react';
import { ClipboardCheck, List, Map as MapIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui';
import {
    classifyFleetAsset,
    isFleetAssetCategory,
} from '@/components/workspace/fleet/fleet-asset-classification';
import { FLEET_PROPS } from '@/components/workspace/fleet/fleet-helpers';
import type { FleetViewMode } from '@/components/workspace/fleet/fleet-helpers';
import { isFleetHistoryView } from '@/components/workspace/fleet/fleet-history-view';
import { getFleetPermitIssue } from '@/components/workspace/fleet/fleet-permit-status';
import type { FleetCategoryFilter } from '@/components/workspace/fleet/fleet-queue';
import { useFleetQuery } from '@/components/workspace/fleet/use-fleet-query';
import { localDateTimeToIso, toLocalDateTimeInput } from '@/lib/date-utils';
import {
    LIST_TITLES,
    PERMIT_FILTER_ISSUE,
    hasDvirDefect,
    needsAttention,
    readFleetFilterFromUrl,
} from './fleet-surface-filters';
import type {
    FleetAttentionFilter,
    FleetSurfaceProps,
} from './fleet-surface-filters';

export function useFleetSurface({
    assets,
    assetsTotal,
    locations = [],
    activeSosIncidents = [],
    capabilities,
    onSectionChange,
    onPrimaryBlockerChange,
    initialViewMode = 'list',
    pagination,
    selectedAsset: selectedAssetProp = null,
}: FleetSurfaceProps) {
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

    const [triageFilter, setTriageFilter] =
        useState<FleetAttentionFilter | null>(null);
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

        if (!isServerPaginated) {
            if (synced.search !== localSearchQuery) {
                setLocalSearchQuery(synced.search);
            }

            if (synced.category !== localCategoryFilter) {
                setLocalCategoryFilter(synced.category);
            }

            if (synced.freeFrom !== appliedFreeFrom) {
                setAppliedFreeFrom(synced.freeFrom);
                setFreeFromDraft(toLocalDateTimeInput(synced.freeFrom));
            }

            if (synced.freeUntil !== appliedFreeUntil) {
                setAppliedFreeUntil(synced.freeUntil);
                setFreeUntilDraft(toLocalDateTimeInput(synced.freeUntil));
            }

            if (Boolean(synced.freeFrom && synced.freeUntil) !== windowOpen) {
                setWindowOpen(Boolean(synced.freeFrom && synced.freeUntil));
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

    const counts = useMemo(() => {
        let ready = 0;
        let working = 0;
        let maintenance = 0;
        let inspection = 0;
        let towerCranes = 0;
        let mobileCranes = 0;
        let heavyEquipment = 0;
        let transport = 0;
        let other = 0;

        for (const a of assets) {
            const v = a.status?.value;
            const category = classifyFleetAsset(a);

            if (category === 'tower_cranes') {
                towerCranes += 1;
            } else if (category === 'mobile_cranes') {
                mobileCranes += 1;
            } else if (category === 'heavy_equipment') {
                heavyEquipment += 1;
            } else if (category === 'transport') {
                transport += 1;
            } else {
                other += 1;
            }

            if (a.is_dispatchable === true) {
                ready += 1;
            }

            if (
                v === 'working' ||
                v === 'assigned' ||
                v === 'in_transit' ||
                v === 'on_site'
            ) {
                working += 1;
            }

            if (
                v === 'maintenance' ||
                v === 'out_of_service' ||
                v === 'under_maintenance' ||
                v === 'awaiting_parts' ||
                a.blocking_work_orders_count > 0
            ) {
                maintenance += 1;
            }

            if (
                a.dispatchability?.blockers?.some(
                    (blocker) => blocker.code === 'inspection',
                )
            ) {
                inspection += 1;
            }
        }

        return {
            total: assets.length,
            ready,
            working,
            maintenance,
            inspection,
            towerCranes,
            mobileCranes,
            heavyEquipment,
            transport,
            other,
        };
    }, [assets]);

    const triageCounts = useMemo(() => {
        let needs_attention = 0;
        let lockouts = 0;
        let blocking_orders = 0;
        let dvir_defects = 0;
        let stale_gps = 0;
        let permit_expired = 0;
        let permit_expiring = 0;
        let permit_missing = 0;

        for (const asset of assets) {
            const permitIssue = getFleetPermitIssue(asset);

            if (permitIssue === 'expired') {
                permit_expired += 1;
            } else if (permitIssue === 'expiring') {
                permit_expiring += 1;
            } else if (permitIssue === 'missing') {
                permit_missing += 1;
            }

            if (asset.lockout?.is_locked_out) {
                lockouts += 1;
            }

            if (asset.blocking_work_orders_count > 0) {
                blocking_orders += 1;
            }

            if (hasDvirDefect(asset)) {
                dvir_defects += 1;
            }

            const loc = locations.find((l) => l.asset?.id === asset.id);
            const isStale = loc?.freshness_status === 'stale';

            if (isStale) {
                stale_gps += 1;
            }

            if (needsAttention(asset, isStale)) {
                needs_attention += 1;
            }
        }

        return {
            needs_attention,
            lockouts,
            blocking_orders,
            dvir_defects,
            stale_gps,
            permit_expired,
            permit_expiring,
            permit_missing,
        };
    }, [assets, locations]);

    const filteredAssets = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();

        return assets.filter((asset) => {
            if (!isServerPaginated) {
                if (
                    scopeParam === '' &&
                    scopeTab === 'fleet' &&
                    asset.kind !== 'truck' &&
                    asset.kind !== 'vehicle'
                ) {
                    return false;
                }

                if (
                    scopeParam === '' &&
                    scopeTab === 'equipment' &&
                    (asset.kind === 'truck' || asset.kind === 'vehicle')
                ) {
                    return false;
                }

                const assetCategory = classifyFleetAsset(asset);
                const status = asset.status?.value;
                const isAvailable = asset.is_dispatchable === true;
                const isWorking = [
                    'working',
                    'assigned',
                    'in_transit',
                    'on_site',
                ].includes(status);
                const isMaintenance =
                    status === 'maintenance' ||
                    status === 'out_of_service' ||
                    status === 'under_maintenance' ||
                    status === 'awaiting_parts' ||
                    asset.blocking_work_orders_count > 0;
                const needsInspection = Boolean(
                    asset.dispatchability?.blockers?.some(
                        (blocker) => blocker.code === 'inspection',
                    ),
                );

                const matchesCategory =
                    categoryFilter === 'all'
                        ? true
                        : categoryFilter === 'available'
                          ? isAvailable
                          : categoryFilter === 'working'
                            ? isWorking
                            : categoryFilter === 'maintenance'
                              ? isMaintenance
                              : categoryFilter === 'inspection'
                                ? needsInspection
                                : assetCategory === categoryFilter;

                const matchesQuery =
                    q === '' ||
                    `${asset.code} ${asset.name} ${asset.model ?? ''} ${asset.manufacturer ?? ''} ${asset.registration_number ?? ''} ${asset.kind} ${asset.subtype ?? ''} ${asset.rated_capacity ?? ''}`
                        .toLowerCase()
                        .includes(q);

                if (!matchesCategory || !matchesQuery) {
                    return false;
                }
            }

            if (triageFilter === 'needs_attention') {
                const loc = locations.find((l) => l.asset?.id === asset.id);

                if (!needsAttention(asset, loc?.freshness_status === 'stale')) {
                    return false;
                }
            } else if (triageFilter === 'lockouts') {
                if (!asset.lockout?.is_locked_out) {
                    return false;
                }
            } else if (triageFilter === 'blocking_orders') {
                if (!(asset.blocking_work_orders_count > 0)) {
                    return false;
                }
            } else if (triageFilter === 'dvir_defects') {
                if (!hasDvirDefect(asset)) {
                    return false;
                }
            } else if (triageFilter === 'stale_gps') {
                const loc = locations.find((l) => l.asset?.id === asset.id);
                const isStale = loc?.freshness_status === 'stale';

                if (!isStale) {
                    return false;
                }
            } else if (
                triageFilter === 'permit_expired' ||
                triageFilter === 'permit_expiring' ||
                triageFilter === 'permit_missing'
            ) {
                if (
                    getFleetPermitIssue(asset) !==
                    PERMIT_FILTER_ISSUE[triageFilter]
                ) {
                    return false;
                }
            }

            return true;
        });
    }, [
        assets,
        categoryFilter,
        isServerPaginated,
        searchQuery,
        triageFilter,
        locations,
        scopeParam,
        scopeTab,
    ]);

    const selectedAssetId =
        fleetQuery.state.selectedId ??
        (isServerPaginated ? null : fallbackDefaultAssetId);

    // Keep the selected asset stable while registry filters change and honor
    // deep-linked page-2+ assets passed in via selectedAssetProp.
    const selectedAsset = useMemo(() => {
        if (selectedAssetId !== null) {
            const onPage = assets.find((asset) => asset.id === selectedAssetId);

            if (onPage) {
                return onPage;
            }

            if (selectedAssetProp?.id === selectedAssetId) {
                return selectedAssetProp;
            }

            return null;
        }

        return filteredAssets[0] ?? assets[0] ?? null;
    }, [assets, filteredAssets, selectedAssetId, selectedAssetProp]);

    const selectedAssetLocation = useMemo(
        () =>
            selectedAsset
                ? (locations.find((l) => l.asset?.id === selectedAsset.id) ??
                  null)
                : null,
        [locations, selectedAsset],
    );
    const selectionOutsideFilters = Boolean(
        selectedAsset &&
        !filteredAssets.some((asset) => asset.id === selectedAsset.id),
    );
    const selectedAssetUnavailable =
        selectedAssetId !== null && selectedAsset === null;

    const handleSelectAsset = (assetId: number) => {
        fleetQuery.selectAsset(assetId);
        setIsMobileDetailOpen(true);
    };

    const handleLocationSelect = (locationId: number) => {
        const matchedLocation = locations.find((l) => l.id === locationId);

        if (matchedLocation?.asset?.id) {
            fleetQuery.selectAsset(matchedLocation.asset.id);
            setIsMobileDetailOpen(true);
        }
    };

    const changeView = (next: FleetViewMode) => {
        setViewMode(next);

        if (
            next === 'list' &&
            initialViewMode === 'map' &&
            !isServerPaginated
        ) {
            fleetQuery.setView('list');

            return;
        }

        syncFleetFilterUrl(searchQuery, categoryFilter, next);
    };

    const handleClearFilters = () => {
        setTriageFilter(null);
        setWindowError(null);
        setFreeFromDraft('');
        setFreeUntilDraft('');
        setWindowOpen(false);
        setAppliedFreeFrom('');
        setAppliedFreeUntil('');

        if (isServerPaginated) {
            fleetQuery.clearFilters();

            return;
        }

        setLocalSearchQuery('');
        setLocalCategoryFilter('all');

        if (appliedFreeFrom || appliedFreeUntil) {
            const nextUrl = buildFleetFilterUrl('', 'all', viewMode, '', '');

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

            return;
        }

        syncFleetFilterUrl('', 'all', viewMode, '', '');
    };

    const hasActiveWindow = isServerPaginated
        ? Boolean(fleetQuery.state.freeFrom && fleetQuery.state.freeUntil)
        : Boolean(appliedFreeFrom && appliedFreeUntil);
    const showFilters =
        viewMode === 'list' &&
        (assets.length > 0 || hasActiveWindow || fleetQuery.hasFilters);
    const viewToggle = (
        <Button
            size="sm"
            variant="secondary"
            className="h-9 text-xs font-medium"
            onClick={() => changeView(viewMode === 'list' ? 'map' : 'list')}
        >
            {viewMode === 'list' ? (
                <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
                <List className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {viewMode === 'list' ? 'Show map' : 'Show list'}
        </Button>
    );
    const isHistoryView = isFleetHistoryView(viewMode);
    const historyToggle = isHistoryView ? null : (
        <Button
            size="sm"
            variant="secondary"
            className="h-9 text-xs font-medium"
            onClick={() => changeView('dvir')}
        >
            <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
            History
        </Button>
    );
    const handleOpenAssetFromLog = (assetId: number) => {
        fleetQuery.selectAsset(assetId);
        setIsMobileDetailOpen(true);
        changeView('list');
    };
    const chips: Array<{
        label: string;
        value: FleetAttentionFilter | null;
        count: number;
    }> = [
        { label: 'All', value: null, count: counts.total },
        {
            label: 'Needs attention',
            value: 'needs_attention',
            count: triageCounts.needs_attention,
        },
    ];

    return {
        assets,
        assetsTotal,
        locations,
        activeSosIncidents,
        capabilities,
        onSectionChange,
        onPrimaryBlockerChange,
        initialViewMode,
        pagination,
        selectedAssetProp,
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
        counts,
        triageCounts,
        filteredAssets,
        selectedAssetId,
        selectedAsset,
        selectedAssetLocation,
        selectionOutsideFilters,
        selectedAssetUnavailable,
        handleSelectAsset,
        handleLocationSelect,
        changeView,
        handleClearFilters,
        hasActiveWindow,
        showFilters,
        viewToggle,
        isHistoryView,
        historyToggle,
        handleOpenAssetFromLog,
        chips,
    };
}

export type FleetSurfaceState = ReturnType<typeof useFleetSurface>;
