import { router, usePage } from '@inertiajs/react';
import {
    CalendarClock,
    ClipboardCheck,
    List,
    Map as MapIcon,
    Truck,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { Button, EmptyState, InlineNotice, SectionCard } from '@/components/ui';
import { FilterBar, SegmentedTabs } from '@/components/ui/surface';
import {
    classifyFleetAsset,
    isFleetAssetCategory,
} from '@/components/workspace/fleet/fleet-asset-classification';
import { FleetDetailPane } from '@/components/workspace/fleet/fleet-detail-pane';
import {
    FleetHistoryView,
    isFleetHistoryView,
} from '@/components/workspace/fleet/fleet-history-view';
import type { FleetHistoryTab } from '@/components/workspace/fleet/fleet-history-view';
import { FleetMapView } from '@/components/workspace/fleet/fleet-map-view';
import type { FleetPermitIssue } from '@/components/workspace/fleet/fleet-permit-status';
import { getFleetPermitIssue } from '@/components/workspace/fleet/fleet-permit-status';
import type { FleetCategoryFilter } from '@/components/workspace/fleet/fleet-queue';
import { FleetQueue } from '@/components/workspace/fleet/fleet-queue';
import { FleetTriageBar } from '@/components/workspace/fleet/fleet-triage-bar';
import type { FleetTriageException } from '@/components/workspace/fleet/fleet-triage-bar';
import { localDateTimeToIso, toLocalDateTimeInput } from '@/lib/date-utils';
import { cn } from '@/lib/utils';
import type {
    AssetViewModel,
    LocationUpdateViewModel,
    PaginationMeta,
    SosIncidentViewModel,
    WorkspaceCapabilities,
    WorkspaceSection,
} from '@/types/workspace';

export interface FleetSurfaceProps {
    assets: AssetViewModel[];
    assetsTotal?: number;
    locations?: LocationUpdateViewModel[];
    activeSosIncidents?: SosIncidentViewModel[];
    capabilities: WorkspaceCapabilities;
    onSectionChange?: (section: WorkspaceSection) => void;
    onPrimaryBlockerChange?: (hasPrimaryBlocker: boolean) => void;
    initialViewMode?: 'list' | 'map';
    trackingServiceAvailable?: boolean;
    pagination?: PaginationMeta;
}

/** List names for the sidebar's asset pages (`asset_scope`). */
const LIST_TITLES: Record<string, string> = {
    fleet: 'Trucks and vehicles',
    equipment: 'Cranes and equipment',
};

const QUEUE_TITLES: Record<string, string> = {
    fleet: 'Trucks & vehicles',
    equipment: 'Cranes & lifting equipment',
};

const FLEET_FILTER_VALUES: readonly FleetCategoryFilter[] = [
    'all',
    'tower_cranes',
    'mobile_cranes',
    'heavy_equipment',
    'transport',
    'other',
    'available',
    'working',
    'maintenance',
    'inspection',
];

const PERMIT_FILTER_ISSUE = {
    permit_expired: 'expired',
    permit_expiring: 'expiring',
    permit_missing: 'missing',
} as const satisfies Partial<Record<FleetTriageException, FleetPermitIssue>>;

/** The exception menu's filters, plus the "Needs attention" chip. */
type FleetAttentionFilter = FleetTriageException | 'needs_attention';

/** History views: fleet-wide DVIR, workshop inspection and maintenance logs. */
type FleetViewMode = 'list' | 'map' | FleetHistoryTab;

interface FleetFilterUrlState {
    search: string;
    category: FleetCategoryFilter;
    view: FleetViewMode | null;
    freeFrom: string;
    freeUntil: string;
}

function hasDvirDefect(asset: AssetViewModel): boolean {
    return Boolean(
        asset.latest_dvir &&
        (asset.latest_dvir.has_defects ||
            asset.latest_dvir.critical_defects_count > 0 ||
            asset.latest_dvir.status === 'critical_defect' ||
            asset.latest_dvir.status === 'defect_flagged'),
    );
}

/** Anything a manager should act on before this asset can work. */
function needsAttention(asset: AssetViewModel, isStale: boolean): boolean {
    const permitIssue = getFleetPermitIssue(asset);
    const status = asset.status?.value;

    return Boolean(
        asset.lockout?.is_locked_out ||
        status === 'under_inspection' ||
        status === 'under_maintenance' ||
        asset.blocking_work_orders_count > 0 ||
        hasDvirDefect(asset) ||
        isStale ||
        permitIssue === 'expired' ||
        permitIssue === 'expiring' ||
        asset.permit_compliance?.blocks_dispatch,
    );
}

function readFleetFilterFromUrl(url: string | undefined): FleetFilterUrlState {
    if (!url) {
        return {
            search: '',
            category: 'all',
            view: null,
            freeFrom: '',
            freeUntil: '',
        };
    }

    try {
        const parsed = new URL(
            url,
            typeof window === 'undefined'
                ? 'http://localhost'
                : window.location.origin,
        );
        const category = parsed.searchParams.get('asset_category');
        const view = parsed.searchParams.get('asset_view');

        return {
            view:
                view === 'map' || view === 'list' || isFleetHistoryView(view)
                    ? view
                    : null,
            search: parsed.searchParams.get('asset_search') ?? '',
            category: FLEET_FILTER_VALUES.includes(
                category as FleetCategoryFilter,
            )
                ? (category as FleetCategoryFilter)
                : 'all',
            freeFrom: parsed.searchParams.get('asset_free_from') ?? '',
            freeUntil: parsed.searchParams.get('asset_free_until') ?? '',
        };
    } catch {
        return {
            search: '',
            category: 'all',
            view: null,
            freeFrom: '',
            freeUntil: '',
        };
    }
}

export function FleetSurface({
    assets,
    assetsTotal,
    locations = [],
    activeSosIncidents = [],
    capabilities,
    onSectionChange,
    onPrimaryBlockerChange,
    initialViewMode = 'list',
    trackingServiceAvailable = true,
}: FleetSurfaceProps) {
    const page = usePage();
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
    const [searchQuery, setSearchQuery] = useState(initialFleetFilter.search);
    const [categoryFilter, setCategoryFilter] = useState<FleetCategoryFilter>(
        initialFleetFilter.category,
    );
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
    const mapCategoryFilter = isFleetAssetCategory(categoryFilter)
        ? categoryFilter
        : null;

    const [triageFilter, setTriageFilter] =
        useState<FleetAttentionFilter | null>(null);
    const [scopeTab, setScopeTab] = useState<'all' | 'fleet' | 'equipment'>(
        scopeParam === 'fleet' || scopeParam === 'equipment'
            ? scopeParam
            : 'all',
    );
    const [selectedAssetId, setSelectedAssetId] = useState<number | null>(
        () => {
            // `?asset=<id>` opens that unit, e.g. from a notification or Today.
            const requested = Number(
                new URLSearchParams(
                    (typeof window === 'undefined'
                        ? page.url
                        : window.location.href
                    ).split('?')[1] ?? '',
                ).get('asset'),
            );

            if (
                Number.isInteger(requested) &&
                assets.some((asset) => asset.id === requested)
            ) {
                return requested;
            }

            return assets.length > 0 ? assets[0].id : null;
        },
    );
    const [isMobileDetailOpen, setIsMobileDetailOpen] = useState(false);

    const handleScopeTabChange = (nextScope: 'all' | 'fleet' | 'equipment') => {
        setScopeTab(nextScope);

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
                    only: ['assets', 'assets_total', 'assets_pagination'],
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

        window.history.replaceState(window.history.state, '', nextRelative);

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
                    only: ['assets', 'assets_total', 'assets_pagination'],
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
        setSearchQuery(query);
        syncFleetFilterUrl(query, categoryFilter);
    };

    const handleCategoryFilterChange = (category: FleetCategoryFilter) => {
        setCategoryFilter(category);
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
        searchQuery,
        triageFilter,
        locations,
        scopeParam,
        scopeTab,
    ]);

    // Keep the selected asset stable while registry filters change. Map selection
    // is authoritative; filtering must not silently move the detail pane.
    const selectedAsset = useMemo(() => {
        if (selectedAssetId !== null) {
            return assets.find((asset) => asset.id === selectedAssetId) ?? null;
        }

        return filteredAssets[0] ?? assets[0] ?? null;
    }, [assets, filteredAssets, selectedAssetId]);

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
        selectedAssetId !== null &&
        !assets.some((asset) => asset.id === selectedAssetId);

    const handleSelectAsset = (assetId: number) => {
        setSelectedAssetId(assetId);
        setIsMobileDetailOpen(true);
    };

    const handleLocationSelect = (locationId: number) => {
        const matchedLocation = locations.find((l) => l.id === locationId);

        if (matchedLocation?.asset?.id) {
            setSelectedAssetId(matchedLocation.asset.id);
            setIsMobileDetailOpen(true);
        }
    };

    const changeView = (next: FleetViewMode) => {
        setViewMode(next);
        syncFleetFilterUrl(searchQuery, categoryFilter, next);
    };

    const handleClearFilters = () => {
        setSearchQuery('');
        setCategoryFilter('all');
        setTriageFilter(null);
        setWindowError(null);
        setFreeFromDraft('');
        setFreeUntilDraft('');
        setWindowOpen(false);

        if (appliedFreeFrom || appliedFreeUntil) {
            setAppliedFreeFrom('');
            setAppliedFreeUntil('');

            const nextUrl = buildFleetFilterUrl('', 'all', viewMode, '', '');

            if (nextUrl) {
                router.get(
                    nextUrl,
                    {},
                    {
                        only: ['assets', 'assets_total', 'assets_pagination'],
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

    const hasActiveWindow = Boolean(appliedFreeFrom && appliedFreeUntil);
    const showFilters =
        viewMode === 'list' && (assets.length > 0 || hasActiveWindow);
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
        setSelectedAssetId(assetId);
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

    return (
        <div>
            {/* The shell header names the page; the list name is for screen readers. */}
            <h2 className="sr-only">{listTitle}</h2>
            {!showFilters && (
                <div className="flex justify-end gap-2 border-b border-line bg-surface px-4 py-2 sm:px-5 lg:px-7">
                    {historyToggle}
                    {viewToggle}
                </div>
            )}
            {showFilters && (
                <>
                    <div className="px-4 pt-1 pb-3 sm:px-5 lg:px-7">
                        <SegmentedTabs<'all' | 'fleet' | 'equipment'>
                            label="Fleet scope"
                            mode="group"
                            value={scopeTab}
                            onChange={handleScopeTabChange}
                            options={[
                                {
                                    value: 'all',
                                    label: 'All',
                                    count:
                                        scopeParam === ''
                                            ? scopeCounts.all
                                            : undefined,
                                },
                                {
                                    value: 'fleet',
                                    label: 'Vehicles',
                                    count:
                                        scopeParam === ''
                                            ? scopeCounts.fleet
                                            : undefined,
                                },
                                {
                                    value: 'equipment',
                                    label: 'Cranes & equipment',
                                    count:
                                        scopeParam === ''
                                            ? scopeCounts.equipment
                                            : undefined,
                                },
                            ]}
                        />
                    </div>
                    <FilterBar
                        label="Fleet filters"
                        className="px-4 sm:px-5 lg:px-7"
                    >
                        {chips.map((chip) => {
                            const selected = triageFilter === chip.value;

                            return (
                                <Button
                                    key={chip.label}
                                    size="sm"
                                    variant="secondary"
                                    aria-pressed={selected}
                                    className={cn(
                                        'h-9 text-xs font-medium',
                                        selected &&
                                            chip.value === 'needs_attention'
                                            ? 'border-warning/50 bg-warning-soft font-semibold text-warning-strong'
                                            : selected &&
                                                  'border-ink bg-surface-subtle font-semibold text-ink',
                                    )}
                                    onClick={() => setTriageFilter(chip.value)}
                                >
                                    {`${chip.label} (${chip.count})`}
                                </Button>
                            );
                        })}
                        <Button
                            size="sm"
                            variant="secondary"
                            aria-expanded={windowOpen}
                            aria-pressed={hasActiveWindow}
                            className={cn(
                                'h-9 text-xs font-medium',
                                hasActiveWindow &&
                                    'border-ink bg-surface-subtle font-semibold text-ink',
                            )}
                            onClick={() => setWindowOpen((open) => !open)}
                        >
                            <CalendarClock
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                            />
                            Free in window
                        </Button>
                        <FleetTriageBar
                            activeFilter={
                                triageFilter === 'needs_attention'
                                    ? null
                                    : triageFilter
                            }
                            onFilterChange={setTriageFilter}
                            counts={triageCounts}
                        />
                        <div className="ml-auto flex gap-2">
                            {historyToggle}
                            {viewToggle}
                        </div>
                    </FilterBar>

                    {windowOpen && (
                        <div
                            role="group"
                            aria-label="Availability window filter"
                            className="flex flex-wrap items-end gap-3 border-b border-line bg-surface-subtle/50 px-4 py-2.5 sm:px-5 lg:px-7"
                        >
                            <label className="flex flex-col gap-1 text-xs font-medium text-ink-soft">
                                <span>Window start</span>
                                <input
                                    type="datetime-local"
                                    value={freeFromDraft}
                                    onChange={(event) => {
                                        setWindowError(null);
                                        setFreeFromDraft(event.target.value);
                                    }}
                                    className="min-h-11 rounded-md border border-line-strong bg-surface px-2.5 text-sm text-ink focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring/20 focus-visible:outline-hidden lg:min-h-9"
                                />
                            </label>
                            <label className="flex flex-col gap-1 text-xs font-medium text-ink-soft">
                                <span>Window end</span>
                                <input
                                    type="datetime-local"
                                    value={freeUntilDraft}
                                    onChange={(event) => {
                                        setWindowError(null);
                                        setFreeUntilDraft(event.target.value);
                                    }}
                                    className="min-h-11 rounded-md border border-line-strong bg-surface px-2.5 text-sm text-ink focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring/20 focus-visible:outline-hidden lg:min-h-9"
                                />
                            </label>
                            <div className="flex items-center gap-2">
                                <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={handleApplyWindow}
                                >
                                    Apply window
                                </Button>
                                <Button
                                    size="sm"
                                    variant="quiet"
                                    onClick={handleClearWindow}
                                >
                                    Clear window
                                </Button>
                            </div>
                            {windowError && (
                                <p
                                    role="alert"
                                    className="w-full text-xs font-medium text-danger"
                                >
                                    {windowError}
                                </p>
                            )}
                        </div>
                    )}
                </>
            )}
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
                        locations={locations}
                        categoryFilter={mapCategoryFilter}
                        activeSosIncidents={activeSosIncidents}
                        onSectionChange={onSectionChange}
                        selectedLocationId={selectedAssetLocation?.id ?? null}
                        onSelectedLocationChange={handleLocationSelect}
                        serviceAvailable={trackingServiceAvailable}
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
                            onClick={() => changeView('list')}
                        >
                            {`Open ${selectedAsset.code} details`}
                        </Button>
                    </div>
                )}

                {viewMode === 'list' &&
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
                            fleet assets. Newer assets may not be listed — use
                            the search field to find a specific asset.
                        </InlineNotice>
                    )}

                {viewMode !== 'list' ? null : assets.length === 0 ? (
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
                                title={
                                    QUEUE_TITLES[scopeParam] ?? 'Fleet registry'
                                }
                                assets={filteredAssets}
                                selectedAssetId={selectedAsset?.id ?? null}
                                onSelectAsset={handleSelectAsset}
                                locations={locations}
                                searchQuery={searchQuery}
                                onSearchChange={handleSearchChange}
                                categoryFilter={categoryFilter}
                                onCategoryFilterChange={
                                    handleCategoryFilterChange
                                }
                                counts={counts}
                                onClearFilters={handleClearFilters}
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
                                                    onClick={handleClearFilters}
                                                >
                                                    Show selected asset
                                                </Button>
                                            }
                                        >
                                            Clear the search and filters to see
                                            it in the fleet list.
                                        </InlineNotice>
                                    )}
                                    <FleetDetailPane
                                        key={selectedAsset.id}
                                        asset={selectedAsset}
                                        assetLocation={selectedAssetLocation}
                                        activeSosIncidents={activeSosIncidents}
                                        capabilities={capabilities}
                                        onViewFullTracking={() =>
                                            changeView('map')
                                        }
                                        onBackToList={() =>
                                            setIsMobileDetailOpen(false)
                                        }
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
        </div>
    );
}
