import { Truck } from 'lucide-react';
import { useMemo } from 'react';
import { Button, EmptyState, InlineNotice, SectionCard } from '@/components/ui';
import { filterFleetLocationsByScope } from '@/components/workspace/fleet/fleet-asset-classification';
import { FleetDetailPane } from '@/components/workspace/fleet/fleet-detail-pane';
import {
    FleetHistoryView,
    isFleetHistoryView,
} from '@/components/workspace/fleet/fleet-history-view';
import { FleetMapView } from '@/components/workspace/fleet/fleet-map-view';
import { FleetQueue } from '@/components/workspace/fleet/fleet-queue';
import { cn } from '@/lib/utils';
import { QUEUE_TITLES } from './fleet-surface-filters';
import type { FleetSurfaceState } from './use-fleet-surface';

export function FleetSurfaceContent({ state }: { state: FleetSurfaceState }) {
    const {
        assets,
        assetsTotal,
        locations,
        activeSosIncidents,
        capabilities,
        onSectionChange,
        onPrimaryBlockerChange,
        pagination,
        isServerPaginated,
        fleetQuery,
        scopeParam,
        viewMode,
        searchQuery,
        categoryFilter,
        mapCategoryFilter,
        triageFilter,
        setTriageFilter,
        triageCounts,
        freeFromDraft,
        setFreeFromDraft,
        freeUntilDraft,
        setFreeUntilDraft,
        appliedFreeFrom,
        appliedFreeUntil,
        windowError,
        setWindowError,
        handleApplyWindow,
        handleClearWindow,
        hasActiveWindow,
        scopeTab,
        isMobileDetailOpen,
        setIsMobileDetailOpen,
        closeDetail,
        handleSearchChange,
        handleCategoryFilterChange,
        counts,
        filteredAssets,
        selectedAsset,
        selectedAssetLocation,
        selectionOutsideFilters,
        selectedAssetUnavailable,
        handleSelectAsset,
        handleLocationSelect,
        changeView,
        handleClearFilters,
        handleShowSelectedAsset,
        handleOpenAssetFromLog,
    } = state;
    const scopedLocations = useMemo(
        () => filterFleetLocationsByScope(locations, scopeTab),
        [locations, scopeTab],
    );

    return (
        <div className="space-y-4 p-4 md:p-6">
            {isFleetHistoryView(viewMode) && (
                <FleetHistoryView
                    tab={viewMode}
                    onTabChange={changeView}
                    initialScope={
                        scopeParam === 'fleet' || scopeParam === 'equipment'
                            ? scopeParam
                            : scopeTab
                    }
                    onOpenAsset={handleOpenAssetFromLog}
                />
            )}
            {viewMode === 'map' && (
                <FleetMapView
                    locations={scopedLocations}
                    categoryFilter={mapCategoryFilter}
                    activeSosIncidents={activeSosIncidents}
                    onSectionChange={onSectionChange}
                    selectedLocationId={selectedAssetLocation?.id ?? null}
                    onSelectedLocationChange={handleLocationSelect}
                    compact={true}
                    showLocationList={true}
                    collapsible={false}
                />
            )}
            {viewMode === 'map' && selectedAsset && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface px-4 py-3 text-sm">
                    <span className="text-ink">
                        <span className="font-semibold">
                            {selectedAsset.code}
                        </span>{' '}
                        {selectedAsset.name}
                    </span>
                    <Button
                        variant="secondary"
                        onClick={() => handleOpenAssetFromLog(selectedAsset.id)}
                    >
                        {`Open ${selectedAsset.code} details`}
                    </Button>
                </div>
            )}

            {viewMode === 'list' &&
                !isServerPaginated &&
                assetsTotal !== undefined &&
                assetsTotal > assets.length && (
                    <InlineNotice tone="info" title="Fleet list truncated">
                        Showing the first{' '}
                        <span className="font-semibold tabular-nums">
                            {assets.length}
                        </span>{' '}
                        of{' '}
                        <span className="font-semibold tabular-nums">
                            {assetsTotal}
                        </span>{' '}
                        fleet assets. Newer assets may not be listed — use the
                        search field to find a specific asset.
                    </InlineNotice>
                )}

            {viewMode !== 'list' ? null : assets.length === 0 &&
              !isServerPaginated &&
              !hasActiveWindow ? (
                <SectionCard>
                    <EmptyState
                        icon={Truck}
                        title="No assets available"
                        message="Assets from the Core 3 register, or assets assigned to your role, will appear here."
                    />
                </SectionCard>
            ) : (
                <div className="grid scroll-mt-24 gap-4 lg:h-[calc(100dvh-12rem)] lg:min-h-96 lg:grid-cols-[minmax(0,1fr)_25.75rem]">
                    {/* Fleet table column (Penpot M05 wide 3-col table) */}
                    <div
                        className={cn(
                            'min-h-0 min-w-0',
                            isMobileDetailOpen && 'hidden lg:block',
                        )}
                    >
                        <FleetQueue
                            title={QUEUE_TITLES[scopeParam] ?? 'Fleet registry'}
                            assets={filteredAssets}
                            selectedAssetId={selectedAsset?.id ?? null}
                            onSelectAsset={handleSelectAsset}
                            locations={locations}
                            searchQuery={searchQuery}
                            onSearchChange={handleSearchChange}
                            categoryFilter={categoryFilter}
                            onCategoryFilterChange={handleCategoryFilterChange}
                            counts={counts}
                            onClearFilters={handleClearFilters}
                            triageFilter={triageFilter}
                            onTriageFilterChange={setTriageFilter}
                            triageCounts={triageCounts}
                            isPaged={isServerPaginated}
                            windowFilter={{
                                fromDraft: freeFromDraft,
                                untilDraft: freeUntilDraft,
                                onFromChange: (value) => {
                                    setWindowError(null);
                                    setFreeFromDraft(value);
                                },
                                onUntilChange: (value) => {
                                    setWindowError(null);
                                    setFreeUntilDraft(value);
                                },
                                appliedFrom: isServerPaginated
                                    ? fleetQuery.state.freeFrom
                                    : appliedFreeFrom,
                                appliedUntil: isServerPaginated
                                    ? fleetQuery.state.freeUntil
                                    : appliedFreeUntil,
                                error: windowError,
                                onApply: handleApplyWindow,
                                onClear: handleClearWindow,
                            }}
                            pagination={pagination}
                            pending={fleetQuery.pending}
                            onPageChange={(nextPage) => {
                                setIsMobileDetailOpen(false);
                                fleetQuery.setPage(nextPage);
                            }}
                        />
                    </div>

                    {/* Docked right inspector column (Penpot M05 412px) */}
                    <div
                        className={cn(
                            'min-h-0 min-w-0',
                            !isMobileDetailOpen && 'hidden lg:block',
                        )}
                    >
                        {selectedAsset ? (
                            <div className="flex min-h-0 flex-col gap-3 lg:h-full">
                                {selectionOutsideFilters && (
                                    <InlineNotice
                                        tone="info"
                                        title="Selected asset is outside the filtered list"
                                        action={
                                            <Button
                                                size="sm"
                                                variant="secondary"
                                                onClick={
                                                    handleShowSelectedAsset
                                                }
                                            >
                                                Show selected asset
                                            </Button>
                                        }
                                    >
                                        Clear the search and filters to see it
                                        in the fleet list.
                                    </InlineNotice>
                                )}
                                <FleetDetailPane
                                    key={selectedAsset.id}
                                    asset={selectedAsset}
                                    assetLocation={selectedAssetLocation}
                                    activeSosIncidents={activeSosIncidents}
                                    capabilities={capabilities}
                                    onViewFullTracking={() => changeView('map')}
                                    onBackToList={closeDetail}
                                    onPrimaryBlockerChange={
                                        onPrimaryBlockerChange
                                    }
                                />
                            </div>
                        ) : selectedAssetUnavailable ? (
                            <SectionCard>
                                <EmptyState
                                    icon={Truck}
                                    title="Selected asset is no longer available"
                                    message="It may have been removed or your access may have changed. Select another asset from the fleet list."
                                    primaryAction={
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="secondary"
                                            onClick={() =>
                                                fleetQuery.selectAsset(null)
                                            }
                                        >
                                            Show available assets
                                        </Button>
                                    }
                                />
                            </SectionCard>
                        ) : (
                            <SectionCard>
                                <EmptyState
                                    icon={Truck}
                                    title="Select an asset"
                                    message="Choose an asset to review its type, specifications, dispatch readiness, and maintenance records."
                                />
                            </SectionCard>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
