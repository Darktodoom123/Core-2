import { Search, SearchX } from 'lucide-react';
import { useId } from 'react';
import { Button, EmptyState, SectionCard } from '@/components/ui';
import { FleetAssetCard } from '@/components/workspace/fleet/fleet-asset-card';
import { FleetFilter } from '@/components/workspace/fleet/fleet-filter';
import type {
    FleetAssetFilterCounts,
    FleetAttentionFilter,
    FleetCategoryFilter,
    FleetTriageCounts,
    FleetWindowFilter,
} from '@/components/workspace/fleet/fleet-filter-options';
import { ListPager } from '@/components/workspace/list-pager';
import type {
    AssetViewModel,
    LocationUpdateViewModel,
    PaginationMeta,
} from '@/types/workspace';

export type {
    FleetAssetFilterCounts,
    FleetCategoryFilter,
} from '@/components/workspace/fleet/fleet-filter-options';

export interface FleetQueueProps {
    title?: string;
    assets: AssetViewModel[];
    selectedAssetId: number | null;
    onSelectAsset: (assetId: number) => void;
    locations?: LocationUpdateViewModel[];
    searchQuery: string;
    onSearchChange: (query: string) => void;
    categoryFilter: FleetCategoryFilter;
    onCategoryFilterChange: (category: FleetCategoryFilter) => void;
    counts: FleetAssetFilterCounts;
    onClearFilters: () => void;
    triageFilter?: FleetAttentionFilter | null;
    onTriageFilterChange?: (filter: FleetAttentionFilter | null) => void;
    triageCounts?: FleetTriageCounts;
    windowFilter?: FleetWindowFilter;
    /** More pages exist than the server can filter for stale GPS. */
    isPaged?: boolean;
    pagination?: PaginationMeta;
    pending?: boolean;
    onPageChange?: (page: number) => void;
}

export function FleetQueue({
    title = 'Fleet registry',
    assets,
    selectedAssetId,
    onSelectAsset,
    locations = [],
    searchQuery,
    onSearchChange,
    categoryFilter,
    onCategoryFilterChange,
    counts,
    onClearFilters,
    triageFilter = null,
    onTriageFilterChange,
    triageCounts,
    windowFilter,
    isPaged = false,
    pagination,
    pending = false,
    onPageChange,
}: FleetQueueProps) {
    const searchInputId = useId();
    const totalCount = pagination?.total ?? counts.total;
    const noun = totalCount === 1 ? 'asset' : 'assets';
    const resultLabel =
        pagination && pagination.last_page > 1
            ? `${(pagination.current_page - 1) * pagination.per_page + 1}–${Math.min(pagination.current_page * pagination.per_page, pagination.total)} of ${pagination.total} ${noun}`
            : assets.length === totalCount
              ? `${totalCount} ${noun}`
              : `${assets.length} of ${totalCount} ${noun}`;

    return (
        <SectionCard
            elevation={1}
            className="flex max-h-[calc(100dvh-7rem)] min-h-0 flex-col overflow-hidden p-0 lg:h-full lg:max-h-none"
        >
            <div className="shrink-0 space-y-2.5 border-b border-line bg-surface-subtle px-4 py-3">
                <div className="flex items-center gap-2.5">
                    <h2 className="text-sm font-semibold text-ink">{title}</h2>
                    <span
                        className="text-xs font-medium text-ink-soft tabular-nums"
                        aria-live="polite"
                    >
                        {resultLabel}
                    </span>
                </div>

                <FleetFilter
                    category={categoryFilter}
                    onCategoryChange={onCategoryFilterChange}
                    counts={counts}
                    attention={triageFilter}
                    onAttentionChange={onTriageFilterChange}
                    attentionCounts={triageCounts}
                    isPaged={isPaged}
                    window={windowFilter}
                    onClearAll={onClearFilters}
                    search={
                        <search className="relative min-w-0 flex-1">
                            <label htmlFor={searchInputId} className="sr-only">
                                Search assets
                            </label>
                            <Search
                                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-soft"
                                aria-hidden="true"
                            />
                            <input
                                id={searchInputId}
                                name="asset_search"
                                type="search"
                                autoCorrect="off"
                                autoCapitalize="none"
                                spellCheck={false}
                                value={searchQuery}
                                onChange={(e) => onSearchChange(e.target.value)}
                                placeholder="Search code, name, model, plate, category…"
                                className="h-9 w-full rounded-lg border border-border-control bg-surface pr-3 pl-9 text-sm text-ink placeholder:text-ink-soft focus-visible:border-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:h-11 [@media(pointer:coarse)]:h-11"
                            />
                        </search>
                    }
                />
            </div>

            {assets.length > 0 && (
                <div
                    aria-hidden="true"
                    className="hidden shrink-0 border-b border-line bg-surface-subtle/60 px-4 py-2 text-xs font-semibold text-ink-soft md:grid md:grid-cols-[minmax(0,1.45fr)_minmax(7.5rem,0.65fr)_minmax(0,1fr)] md:items-center md:gap-3"
                >
                    <span>Asset</span>
                    <span>Status</span>
                    <span>Compliance &amp; operator</span>
                </div>
            )}

            {assets.length === 0 ? (
                <EmptyState
                    compact
                    icon={SearchX}
                    title={
                        searchQuery.trim()
                            ? `No units match "${searchQuery.trim()}"`
                            : 'No matching assets'
                    }
                    message={
                        searchQuery.trim()
                            ? 'Check the unit code, model, or clear the search to see the full fleet.'
                            : 'Try another asset code, model, or filter category.'
                    }
                    primaryAction={
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={onClearFilters}
                        >
                            {searchQuery.trim()
                                ? 'Clear search'
                                : 'Clear filters'}
                        </Button>
                    }
                />
            ) : (
                <ul
                    aria-label="Fleet assets"
                    aria-busy={pending || undefined}
                    // Inertia keeps its scroll place with the history entry.
                    scroll-region=""
                    className="min-h-0 flex-1 divide-y divide-line overflow-y-auto overscroll-contain"
                >
                    {assets.map((asset) => {
                        const matchingLoc = locations.find(
                            (l) => l.asset?.id === asset.id,
                        );

                        return (
                            <li key={asset.id}>
                                <FleetAssetCard
                                    asset={asset}
                                    compact
                                    isSelected={asset.id === selectedAssetId}
                                    location={matchingLoc}
                                    onSelect={onSelectAsset}
                                />
                            </li>
                        );
                    })}
                </ul>
            )}

            {pagination && onPageChange && (
                <div className="shrink-0">
                    <ListPager
                        noun={['asset', 'assets']}
                        label="Fleet asset pages"
                        page={pagination}
                        shown={assets.length}
                        pending={pending}
                        onPage={onPageChange}
                    />
                </div>
            )}
        </SectionCard>
    );
}
