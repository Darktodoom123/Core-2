import { ChevronDown, ListFilter, Search, SearchX } from 'lucide-react';
import React, { useEffect, useId, useRef, useState } from 'react';
import { Button, EmptyState, SectionCard } from '@/components/ui';
import { FleetAssetCard } from '@/components/workspace/fleet/fleet-asset-card';
import type { FleetAssetCategory } from '@/components/workspace/fleet/fleet-asset-classification';
import { FleetTriageBar } from '@/components/workspace/fleet/fleet-triage-bar';
import type {
    FleetTriageCounts,
    FleetTriageException,
} from '@/components/workspace/fleet/fleet-triage-bar';
import { ListPager } from '@/components/workspace/list-pager';
import { cn } from '@/lib/utils';
import type {
    AssetViewModel,
    LocationUpdateViewModel,
    PaginationMeta,
} from '@/types/workspace';

export type FleetCategoryFilter =
    | 'all'
    | FleetAssetCategory
    | 'available'
    | 'working'
    | 'maintenance'
    | 'inspection';

export interface FleetAssetFilterCounts {
    total: number;
    towerCranes?: number;
    mobileCranes?: number;
    heavyEquipment?: number;
    transport?: number;
    other?: number;
    ready?: number;
    working?: number;
    maintenance?: number;
    inspection?: number;
}

interface FleetCategoryFilterMenuProps {
    categoryFilter: FleetCategoryFilter;
    onCategoryFilterChange: (category: FleetCategoryFilter) => void;
    counts: FleetAssetFilterCounts;
}

function FleetCategoryFilterMenu({
    categoryFilter,
    onCategoryFilterChange,
    counts,
}: FleetCategoryFilterMenuProps) {
    const [isOpen, setIsOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const menuId = `fleet-category-menu-${useId().replace(/:/g, '')}`;

    const typeOptions = [
        {
            key: 'tower_cranes' as const,
            label: 'Tower cranes',
            count: counts.towerCranes ?? 0,
        },
        {
            key: 'mobile_cranes' as const,
            label: 'Mobile cranes',
            count: counts.mobileCranes ?? 0,
        },
        {
            key: 'heavy_equipment' as const,
            label: 'Heavy equipment',
            count: counts.heavyEquipment ?? 0,
        },
        {
            key: 'transport' as const,
            label: 'Transport',
            count: counts.transport ?? 0,
        },
        {
            key: 'other' as const,
            label: 'Other assets',
            count: counts.other ?? 0,
        },
    ].filter(({ key, count }) => count > 0 || categoryFilter === key);
    const stateOptions = [
        {
            key: 'available' as const,
            label: 'Ready for dispatch',
            count: counts.ready ?? 0,
        },
        {
            key: 'working' as const,
            label: 'Working / assigned',
            count: counts.working ?? 0,
        },
        {
            key: 'maintenance' as const,
            label: 'Holds / maintenance',
            count: counts.maintenance ?? 0,
        },
        {
            key: 'inspection' as const,
            label: 'Inspection required',
            count: counts.inspection ?? 0,
        },
    ];
    const options = [
        { key: 'all' as const, label: 'All assets', count: counts.total },
        ...typeOptions,
        ...stateOptions,
    ];
    const activeOption =
        options.find((option) => option.key === categoryFilter) ?? options[0];

    useEffect(() => {
        if (!isOpen) {
            return;
        }

        const handlePointerDown = (event: PointerEvent) => {
            if (
                event.target instanceof Node &&
                !containerRef.current?.contains(event.target)
            ) {
                setIsOpen(false);
            }
        };

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setIsOpen(false);
                triggerRef.current?.focus();
            }
        };

        document.addEventListener('pointerdown', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown);

        return () => {
            document.removeEventListener('pointerdown', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isOpen]);

    const handleSelect = (category: FleetCategoryFilter) => {
        onCategoryFilterChange(category);
        setIsOpen(false);
    };

    return (
        <div ref={containerRef} className="relative shrink-0">
            <button
                ref={triggerRef}
                type="button"
                aria-label={`Filter assets: ${activeOption.label}`}
                aria-expanded={isOpen}
                aria-haspopup="menu"
                aria-controls={menuId}
                onClick={() => setIsOpen((value) => !value)}
                className={cn(
                    'inline-flex min-h-9 items-center gap-1.5 rounded-md border px-2.5 py-1 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden',
                    categoryFilter === 'all'
                        ? 'border-line-strong bg-surface-subtle text-ink hover:bg-surface'
                        : 'border-ink bg-surface-subtle font-semibold text-ink hover:bg-surface',
                )}
            >
                <ListFilter
                    className="h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                />
                <span>Filter</span>
                <span className="max-w-24 truncate text-ink-soft">
                    {activeOption.label}
                </span>
                <ChevronDown
                    className={cn(
                        'h-3.5 w-3.5 shrink-0 transition-transform',
                        isOpen && 'rotate-180',
                    )}
                    aria-hidden="true"
                />
            </button>

            {isOpen && (
                <div
                    id={menuId}
                    role="menu"
                    aria-label="Fleet asset category and state filters"
                    className="absolute top-full left-0 z-30 mt-2 w-64 rounded-lg border border-line bg-surface p-1.5 shadow-lg"
                >
                    <p className="px-2 py-1.5 text-[11px] font-semibold text-ink-soft">
                        Filter fleet assets
                    </p>
                    <div className="space-y-0.5">
                        {options.slice(0, 1).map(({ key, label, count }) => (
                            <button
                                key={key}
                                type="button"
                                role="menuitemradio"
                                aria-checked={categoryFilter === key}
                                onClick={() => {
                                    handleSelect(key);
                                    triggerRef.current?.focus();
                                }}
                                className={cn(
                                    'flex min-h-9 w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden',
                                    categoryFilter === key
                                        ? 'bg-surface-subtle font-semibold text-ink'
                                        : 'text-ink hover:bg-surface-subtle',
                                )}
                            >
                                <span className="min-w-0 flex-1">
                                    {label} ({count})
                                </span>
                            </button>
                        ))}
                    </div>
                    <div className="mt-2 border-t border-line pt-2">
                        <p className="px-2 py-1 text-[10px] font-bold tracking-[0.08em] text-ink-soft uppercase">
                            Asset type
                        </p>
                        {typeOptions.map(({ key, label, count }) => (
                            <button
                                key={key}
                                type="button"
                                role="menuitemradio"
                                aria-checked={categoryFilter === key}
                                onClick={() => {
                                    handleSelect(key);
                                    triggerRef.current?.focus();
                                }}
                                className={cn(
                                    'flex min-h-9 w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden',
                                    categoryFilter === key
                                        ? 'bg-surface-subtle font-semibold text-ink'
                                        : 'text-ink hover:bg-surface-subtle',
                                )}
                            >
                                <span className="min-w-0 flex-1">
                                    {label} ({count})
                                </span>
                            </button>
                        ))}
                    </div>
                    <div className="mt-2 border-t border-line pt-2">
                        <p className="px-2 py-1 text-[10px] font-bold tracking-[0.08em] text-ink-soft uppercase">
                            Operational state
                        </p>
                        {stateOptions.map(({ key, label, count }) => (
                            <button
                                key={key}
                                type="button"
                                role="menuitemradio"
                                aria-checked={categoryFilter === key}
                                onClick={() => {
                                    handleSelect(key);
                                    triggerRef.current?.focus();
                                }}
                                className={cn(
                                    'flex min-h-9 w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden',
                                    categoryFilter === key
                                        ? 'bg-surface-subtle font-semibold text-ink'
                                        : 'text-ink hover:bg-surface-subtle',
                                )}
                            >
                                <span className="min-w-0 flex-1">
                                    {label} ({count})
                                </span>
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}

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
    triageFilter?: FleetTriageException | null;
    onTriageFilterChange?: (filter: FleetTriageException | null) => void;
    triageCounts?: FleetTriageCounts;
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
    pagination,
    pending = false,
    onPageChange,
}: FleetQueueProps) {
    const searchInputId = useId();
    const totalCount = pagination?.total ?? counts.total;
    const resultLabel =
        pagination && pagination.last_page > 1
            ? `${(pagination.current_page - 1) * pagination.per_page + 1}–${Math.min(pagination.current_page * pagination.per_page, pagination.total)} of ${pagination.total} assets`
            : assets.length === totalCount
              ? `${totalCount} assets`
              : `${assets.length} of ${totalCount} assets`;

    return (
        <SectionCard
            elevation={1}
            className="flex max-h-[calc(100dvh-7rem)] min-h-0 flex-col overflow-hidden p-0 lg:h-full lg:max-h-none"
        >
            <div className="shrink-0 space-y-2.5 border-b border-line bg-surface-subtle px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                        <h2 className="text-sm font-semibold text-ink">
                            {title}
                        </h2>
                        <span
                            className="text-xs font-medium text-ink-soft tabular-nums"
                            aria-live="polite"
                        >
                            {resultLabel}
                        </span>
                    </div>
                    {triageCounts && onTriageFilterChange && (
                        <FleetTriageBar
                            activeFilter={triageFilter}
                            onFilterChange={onTriageFilterChange}
                            counts={triageCounts}
                        />
                    )}
                </div>

                <search className="flex flex-wrap items-center gap-2">
                    <div className="relative min-w-48 flex-1">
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
                            className="h-9 w-full rounded-lg border border-border-control bg-surface pr-3 pl-9 text-sm text-ink placeholder:text-ink-soft focus-visible:border-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        />
                    </div>
                    <FleetCategoryFilterMenu
                        categoryFilter={categoryFilter}
                        onCategoryFilterChange={onCategoryFilterChange}
                        counts={counts}
                    />
                </search>
            </div>

            {assets.length > 0 && (
                <div
                    aria-hidden="true"
                    className="hidden shrink-0 border-b border-line bg-surface-subtle/60 px-4 py-2 text-[11px] font-semibold tracking-[0.06em] text-ink-soft uppercase md:grid md:grid-cols-[minmax(0,1.45fr)_minmax(7.5rem,0.65fr)_minmax(0,1fr)] md:items-center md:gap-3"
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
