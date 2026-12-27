import { router } from '@inertiajs/react';
import { ClipboardCheck, List, Map as MapIcon } from 'lucide-react';
import { useMemo } from 'react';
import { Button } from '@/components/ui';
import { classifyFleetAsset } from '@/components/workspace/fleet/fleet-asset-classification';
import { FLEET_PROPS } from '@/components/workspace/fleet/fleet-helpers';
import type { FleetViewMode } from '@/components/workspace/fleet/fleet-helpers';
import { isFleetHistoryView } from '@/components/workspace/fleet/fleet-history-view';
import { getFleetPermitIssue } from '@/components/workspace/fleet/fleet-permit-status';
import { getFleetReadiness } from '@/components/workspace/fleet/fleet-readiness';
import {
    PERMIT_FILTER_ISSUE,
    hasDvirDefect,
    needsAttention,
} from './fleet-surface-filters';
import type { FleetAttentionFilter } from './fleet-surface-filters';
import type { FleetSurfaceHookInputs } from './fleet-surface-hook-inputs';
import type { FleetSurfaceFilterState } from './use-fleet-surface-filters';

export function useFleetSurfaceView({
    assets,
    locations,
    initialViewMode,
    pagination,
    selectedAssetProp,
    isServerPaginated,
    fleetQuery,
    scopeParam,
    viewMode,
    setViewMode,
    setLocalSearchQuery,
    setLocalCategoryFilter,
    searchQuery,
    categoryFilter,
    setWindowOpen,
    setFreeFromDraft,
    setFreeUntilDraft,
    appliedFreeFrom,
    setAppliedFreeFrom,
    appliedFreeUntil,
    setAppliedFreeUntil,
    setWindowError,
    triageFilter,
    setLocalTriageFilter,
    scopeTab,
    setLocalScopeTab,
    fallbackDefaultAssetId,
    setIsMobileDetailOpen,
    buildFleetFilterUrl,
    syncFleetFilterUrl,
}: FleetSurfaceHookInputs & FleetSurfaceFilterState) {
    const serverCounts = pagination?.counts ?? null;
    const loadedCounts = useMemo(() => {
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

            if (getFleetReadiness(a).state === 'ready') {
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

    const counts = serverCounts
        ? {
              total: serverCounts.by_category.all,
              ready: serverCounts.by_category.available,
              working: serverCounts.by_category.working,
              maintenance: serverCounts.by_category.maintenance,
              inspection: serverCounts.by_category.inspection,
              towerCranes: serverCounts.by_category.tower_cranes,
              mobileCranes: serverCounts.by_category.mobile_cranes,
              heavyEquipment: serverCounts.by_category.heavy_equipment,
              transport: serverCounts.by_category.transport,
              other: serverCounts.by_category.other,
          }
        : loadedCounts;

    const loadedTriageCounts = useMemo(() => {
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

            if (needsAttention(asset)) {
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

    const triageCounts = serverCounts
        ? {
              needs_attention: serverCounts.needs_attention,
              lockouts: serverCounts.exceptions.lockouts,
              blocking_orders: serverCounts.exceptions.blocking_orders,
              dvir_defects: serverCounts.exceptions.dvir_defects,
              stale_gps: loadedTriageCounts.stale_gps,
              permit_expired: serverCounts.exceptions.permit_expired,
              permit_expiring: serverCounts.exceptions.permit_expiring,
              permit_missing: serverCounts.exceptions.permit_missing,
          }
        : loadedTriageCounts;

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
                const isAvailable = getFleetReadiness(asset).state === 'ready';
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

            if (isServerPaginated && triageFilter !== 'stale_gps') {
                return true;
            }

            if (triageFilter === 'needs_attention') {
                if (!needsAttention(asset)) {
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
    // With server pages and no filter, a missing asset is just on another page.
    const selectionOutsideFilters = Boolean(
        selectedAsset &&
        !filteredAssets.some((asset) => asset.id === selectedAsset.id) &&
        (!isServerPaginated || fleetQuery.hasFilters || triageFilter !== null),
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

    const resetLocalFilters = () => {
        setLocalTriageFilter(null);
        setWindowError(null);
        setFreeFromDraft('');
        setFreeUntilDraft('');
        setWindowOpen(false);
        setAppliedFreeFrom('');
        setAppliedFreeUntil('');
    };

    const handleShowSelectedAsset = () => {
        if (isServerPaginated && selectedAsset) {
            resetLocalFilters();
            fleetQuery.showAsset(selectedAsset.id);

            return;
        }

        setLocalScopeTab('all');
        handleClearFilters();
    };

    const handleClearFilters = () => {
        resetLocalFilters();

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
    const isNarrowed = Boolean(
        serverCounts &&
        (searchQuery.trim() || categoryFilter !== 'all' || hasActiveWindow),
    );
    const chips: Array<{
        label: string;
        value: FleetAttentionFilter | null;
        count: number;
    }> = [
        {
            label: isNarrowed ? 'All matching' : 'All',
            value: null,
            count: serverCounts?.total ?? counts.total,
        },
        {
            label: 'Needs attention',
            value: 'needs_attention',
            count: triageCounts.needs_attention,
        },
    ];

    return {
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
        handleShowSelectedAsset,
        serverScopeCounts: serverCounts?.scopes ?? null,
        hasActiveWindow,
        showFilters,
        viewToggle,
        isHistoryView,
        historyToggle,
        handleOpenAssetFromLog,
        chips,
    };
}

export type FleetSurfaceViewState = ReturnType<typeof useFleetSurfaceView>;
