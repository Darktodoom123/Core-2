import { ChevronLeft, ChevronRight, MapPin, Search } from 'lucide-react';
import {
    useCallback,
    useEffect,
    useId,
    useMemo,
    useRef,
    useState,
} from 'react';
import { ActiveSosMark } from '@/components/sos/active-sos';
import { Button } from '@/components/ui';
import { FleetAssetCategoryIcon } from '@/components/workspace/fleet/fleet-asset-category-icon';
import {
    classifyFleetAsset,
    filterFleetLocationsByCategory,
    FLEET_ASSET_CATEGORY_LABELS,
} from '@/components/workspace/fleet/fleet-asset-classification';
import type { FleetAssetCategory } from '@/components/workspace/fleet/fleet-asset-classification';
import {
    getFleetLocationFreshnessDescription,
    getFleetLocationFreshnessLabel,
    hasLocationCoordinates,
} from '@/components/workspace/fleet/fleet-location-labels';
import { mappedUnitStatus } from '@/components/workspace/fleet/fleet-readiness';
import { formatCoordinates } from '@/lib/coordinates';
import { useTheme } from '@/lib/use-theme';
import { cn } from '@/lib/utils';
import {
    primePlace,
    reverseGeocode,
    usePreciseLocation,
} from '@/services/reverse-geocoder';
import type {
    LocationUpdateViewModel,
    SosIncidentViewModel,
} from '@/types/workspace';
import {
    CompactMapToolbar,
    LiveMapControls,
    MapActionBridge,
    MapLegend,
} from './live-tracking-map/map-controls';
import type { MapActions } from './live-tracking-map/map-controls';
import {
    DEFAULT_ZOOM,
    EMPTY_SOS_INCIDENTS,
    averagePosition,
    averageSosPosition,
} from './live-tracking-map/map-helpers';
import { TrackingMapContent } from './live-tracking-map/tracking-map-content';
import { getMapProviderConfiguration } from './maplibre/map-config';
import type { MapStyleVariant } from './maplibre/map-config';
import { MapLibreMap } from './maplibre/maplibre-map';
import { getSosMarkerPosition } from './maplibre/markers';
import { formatReportAge } from './maplibre/tracking-map-popups';

export type { AssetKind } from '@/lib/asset-kind';
export {
    getAssetKind,
    getAssetKindLabel,
    resolveLocationName,
} from '@/lib/asset-kind';
function PreciseLocationDisplay({
    location,
    isMapped,
}: {
    location: LocationUpdateViewModel;
    isMapped: boolean;
}) {
    const locationName = usePreciseLocation(location);

    return (
        <span
            className="flex min-w-0 items-center gap-1.5"
            title={
                isMapped &&
                location.latitude !== null &&
                location.longitude !== null
                    ? `${getFleetLocationFreshnessDescription(location)} · ${formatCoordinates(location.latitude, location.longitude)}`
                    : undefined
            }
        >
            <MapPin
                className="h-3.5 w-3.5 shrink-0 text-ink-soft"
                aria-hidden="true"
            />
            <span className="min-w-0 truncate font-medium text-ink">
                {isMapped
                    ? locationName
                    : location.recorded_location
                      ? `No map position · Recorded location: ${location.recorded_location}`
                      : 'No map position'}
            </span>
        </span>
    );
}

export function LiveTrackingMap({
    locations,
    activeSosIncidents = EMPTY_SOS_INCIDENTS,
    categoryFilter = null,
    compact = false,
    showLocationList = true,
    selectedLocationId,
    onSelectedLocationChange,
    onCollapse,
    onSectionChange,
    className,
}: {
    locations: LocationUpdateViewModel[];
    activeSosIncidents?: SosIncidentViewModel[];
    categoryFilter?: FleetAssetCategory | null;
    compact?: boolean;
    showLocationList?: boolean;
    selectedLocationId?: number | null;
    onSelectedLocationChange?: (id: number) => void;
    onCollapse?: () => void;
    onSectionChange?: (section: 'tracking') => void;
    className?: string;
}) {
    const { resolvedTheme } = useTheme();
    const [internalSelectedId, setInternalSelectedId] = useState<number | null>(
        null,
    );
    const [styleVariantOverride, setStyleVariant] =
        useState<MapStyleVariant | null>(null);
    const styleVariant = styleVariantOverride ?? resolvedTheme;
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [mobileView, setMobileView] = useState<'map' | 'list'>('map');
    const [isLocationListCollapsed, setIsLocationListCollapsed] =
        useState(false);
    const [mapActionsReady, setMapActionsReady] = useState(false);
    const mapActionsRef = useRef<MapActions | null>(null);
    const fullscreenSurfaceRef = useRef<HTMLDivElement>(null);
    const locationListId = useId();

    useEffect(() => {
        if (!isFullscreen) {
            return;
        }

        const previousActiveElement =
            document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;

        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        const focusFrame = window.requestAnimationFrame(() =>
            fullscreenSurfaceRef.current
                ?.querySelector<HTMLButtonElement>(
                    'button[aria-label="Exit fullscreen"]',
                )
                ?.focus(),
        );
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                if (
                    fullscreenSurfaceRef.current?.querySelector(':popover-open')
                ) {
                    return;
                }

                event.preventDefault();
                setIsFullscreen(false);

                return;
            }

            if (event.key !== 'Tab' || !fullscreenSurfaceRef.current) {
                return;
            }

            const focusableElements = Array.from(
                fullscreenSurfaceRef.current.querySelectorAll<HTMLElement>(
                    'button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])',
                ),
            ).filter(
                (element) =>
                    !element.hasAttribute('disabled') &&
                    element.getClientRects().length > 0,
            );

            if (focusableElements.length === 0) {
                return;
            }

            const firstElement = focusableElements[0];
            const lastElement = focusableElements.at(-1);

            if (
                event.shiftKey &&
                (document.activeElement === firstElement ||
                    document.activeElement === fullscreenSurfaceRef.current)
            ) {
                event.preventDefault();
                lastElement?.focus();
            } else if (
                !event.shiftKey &&
                document.activeElement === lastElement
            ) {
                event.preventDefault();
                firstElement.focus();
            }
        };

        document.addEventListener('keydown', handleKeyDown);

        return () => {
            window.cancelAnimationFrame(focusFrame);
            document.removeEventListener('keydown', handleKeyDown);
            document.body.style.overflow = previousOverflow;
            previousActiveElement?.focus();
        };
    }, [isFullscreen]);

    const assetLocations = useMemo(
        () => filterFleetLocationsByCategory(locations, null),
        [locations],
    );
    const mappedLocations = useMemo(
        () => assetLocations.filter(hasLocationCoordinates),
        [assetLocations],
    );
    const sosLocations = useMemo(
        () => locations.filter(hasLocationCoordinates),
        [locations],
    );

    useEffect(() => {
        for (const location of mappedLocations) {
            if (location.latitude !== null && location.longitude !== null) {
                // Server-sent places need no request; misses resolve once.
                primePlace(
                    location.latitude,
                    location.longitude,
                    location.place,
                );
                void reverseGeocode(location.latitude, location.longitude);
            }
        }
    }, [mappedLocations]);
    const filteredLocations = useMemo(() => {
        const categoryLocations = filterFleetLocationsByCategory(
            locations,
            categoryFilter,
        );

        if (!searchQuery.trim()) {
            return categoryLocations;
        }

        const query = searchQuery.trim().toLowerCase();

        return categoryLocations.filter(
            (location) =>
                location.user.name.toLowerCase().includes(query) ||
                (location.asset?.code ?? '').toLowerCase().includes(query) ||
                (location.asset?.name ?? '').toLowerCase().includes(query),
        );
    }, [categoryFilter, locations, searchQuery]);
    const filteredMappedLocations = useMemo(
        () => filteredLocations.filter(hasLocationCoordinates),
        [filteredLocations],
    );
    const mapCenter = useMemo(
        () =>
            filteredMappedLocations.length > 0
                ? averagePosition(filteredMappedLocations)
                : averageSosPosition(activeSosIncidents, sosLocations),
        [activeSosIncidents, filteredMappedLocations, sosLocations],
    );
    const selectedId =
        selectedLocationId === undefined
            ? (internalSelectedId ?? filteredMappedLocations[0]?.id ?? null)
            : selectedLocationId;
    const selected =
        (selectedId === null
            ? undefined
            : assetLocations.find((location) => location.id === selectedId)) ??
        undefined;

    const selectLocation = useCallback(
        (id: number) => {
            setInternalSelectedId(id);
            onSelectedLocationChange?.(id);
        },
        [onSelectedLocationChange],
    );

    const provider = getMapProviderConfiguration(styleVariant);
    const mapHeight = isFullscreen
        ? 'fixed inset-x-4 top-[calc(var(--sos-strip-offset,var(--sos-strip-h,0px))+1rem)] bottom-4 z-[55] h-[calc(100vh-var(--sos-strip-offset,var(--sos-strip-h,0px))-2rem)] rounded-xl shadow-2xl ring-1 ring-line/50'
        : compact
          ? 'h-[560px] md:h-[680px]'
          : 'h-[560px] lg:h-[620px]';

    return (
        <div
            ref={fullscreenSurfaceRef}
            data-testid="live-tracking-map"
            data-map-provider={provider.provider}
            data-map-plan={provider.plan}
            data-map-use-case={provider.useCase}
            role={isFullscreen ? 'dialog' : undefined}
            aria-modal={isFullscreen ? 'true' : undefined}
            aria-label={
                isFullscreen ? 'Fullscreen live tracking map' : undefined
            }
            className={cn(
                '@container relative flex flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-sm',
                mapHeight,
                !isFullscreen && className,
            )}
        >
            {compact && (
                <CompactMapToolbar
                    searchQuery={searchQuery}
                    onSearchQueryChange={setSearchQuery}
                    onFitAll={() => mapActionsRef.current?.fitAll()}
                    fitAllDisabled={!mapActionsReady}
                    isFullscreen={isFullscreen}
                    onToggleFullscreen={() =>
                        setIsFullscreen((value) => !value)
                    }
                    styleVariant={styleVariant}
                    onStyleVariantChange={setStyleVariant}
                    mobileView={mobileView}
                    onMobileViewChange={setMobileView}
                    showLocationList={showLocationList}
                    onCollapse={onCollapse}
                    onSectionChange={onSectionChange}
                />
            )}

            <div
                className={cn(
                    'grid min-h-0 flex-1 grid-cols-1',
                    showLocationList &&
                        !isLocationListCollapsed &&
                        '@lg:grid-cols-[minmax(0,1fr)_22rem]',
                )}
            >
                <div
                    className={cn(
                        'relative min-h-0 w-full overflow-hidden bg-surface-subtle',
                        compact &&
                            showLocationList &&
                            mobileView === 'list' &&
                            'hidden @lg:block',
                    )}
                >
                    {showLocationList && isLocationListCollapsed && (
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            className="absolute top-3 right-3 z-[4] hidden min-h-10 gap-1.5 px-2.5 text-xs @lg:inline-flex"
                            onClick={() => setIsLocationListCollapsed(false)}
                            aria-label="Show asset list"
                            aria-controls={locationListId}
                            aria-expanded={false}
                        >
                            <ChevronRight
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                            />
                            Show list
                        </Button>
                    )}
                    <MapLibreMap
                        center={mapCenter}
                        zoom={DEFAULT_ZOOM}
                        ariaLabel="Interactive live field location map; use the synchronized location list for an accessible alternative"
                        styleVariant={styleVariant}
                    >
                        <TrackingMapContent
                            locations={filteredMappedLocations}
                            sosLocations={sosLocations}
                            activeSosIncidents={activeSosIncidents}
                            selected={
                                selected && hasLocationCoordinates(selected)
                                    ? selected
                                    : undefined
                            }
                            onSelect={selectLocation}
                        />
                        <MapActionBridge
                            mappedLocations={filteredMappedLocations}
                            sosLocations={sosLocations}
                            activeSosIncidents={activeSosIncidents}
                            actionsRef={mapActionsRef}
                            onReady={setMapActionsReady}
                        />
                        <LiveMapControls
                            compact={compact}
                            activeSosIncidents={activeSosIncidents}
                            mappedLocations={filteredMappedLocations}
                            sosLocations={sosLocations}
                            mapCenter={mapCenter}
                            styleVariant={styleVariant}
                            onStyleVariantChange={setStyleVariant}
                            isFullscreen={isFullscreen}
                            onToggleFullscreen={() =>
                                setIsFullscreen((value) => !value)
                            }
                        />
                    </MapLibreMap>

                    {!compact && <MapLegend />}

                    {filteredMappedLocations.length === 0 &&
                        activeSosIncidents.every(
                            (incident) =>
                                getSosMarkerPosition(
                                    incident,
                                    sosLocations.find(
                                        (location) =>
                                            location.user.id ===
                                            incident.worker.id,
                                    ),
                                    incident.asset?.id
                                        ? sosLocations.find(
                                              (location) =>
                                                  location.asset?.id ===
                                                  incident.asset?.id,
                                          )
                                        : undefined,
                                ) === null,
                        ) && (
                            <div className="pointer-events-none absolute inset-0 z-[2] flex items-center justify-center bg-surface/40 p-6 backdrop-blur-xs">
                                <div className="rounded-xl border border-line bg-surface/95 px-5 py-4 text-center text-sm text-ink-soft shadow-lg">
                                    {searchQuery.trim()
                                        ? `No assets match “${searchQuery}”.`
                                        : filteredLocations.length === 0
                                          ? 'No assets match this category or search. The yard and warehouse reference remains on the map.'
                                          : 'Coordinates are unavailable for these assets. The yard and warehouse reference remains on the map.'}
                                </div>
                            </div>
                        )}
                </div>

                {showLocationList && (
                    <aside
                        id={locationListId}
                        className={cn(
                            'flex min-h-0 flex-col overflow-hidden border-t border-line bg-surface @lg:border-t-0 @lg:border-l',
                            compact &&
                                mobileView === 'map' &&
                                (isLocationListCollapsed
                                    ? 'hidden @lg:hidden'
                                    : 'hidden @lg:flex'),
                            isLocationListCollapsed && '@lg:hidden',
                        )}
                        aria-label="Synchronized mapped location list"
                    >
                        <div className="space-y-2 border-b border-line bg-surface p-3.5">
                            <div className="flex items-start justify-between gap-3">
                                <div>
                                    <h3 className="text-sm font-semibold text-ink">
                                        Asset locations
                                    </h3>
                                    <p className="text-xs text-ink-soft">
                                        {filteredMappedLocations.length} mapped
                                        ·{' '}
                                        {Math.max(
                                            0,
                                            filteredLocations.length -
                                                filteredMappedLocations.length,
                                        )}{' '}
                                        without coordinates
                                    </p>
                                </div>
                                {!isLocationListCollapsed && (
                                    <Button
                                        type="button"
                                        variant="quiet"
                                        size="icon"
                                        className="hidden h-9 w-9 shrink-0 @lg:inline-flex"
                                        onClick={() =>
                                            setIsLocationListCollapsed(true)
                                        }
                                        aria-label="Hide asset list"
                                        aria-controls={locationListId}
                                        aria-expanded={true}
                                        title="Hide asset list"
                                    >
                                        <ChevronLeft
                                            className="h-4 w-4"
                                            aria-hidden="true"
                                        />
                                    </Button>
                                )}
                            </div>
                            {!compact && (
                                <div className="relative">
                                    <Search
                                        className="absolute top-3 left-3 h-4 w-4 text-ink-soft"
                                        aria-hidden="true"
                                    />
                                    <input
                                        type="search"
                                        value={searchQuery}
                                        onChange={(event) =>
                                            setSearchQuery(event.target.value)
                                        }
                                        placeholder="Search asset code, name, or operator…"
                                        aria-label="Search mapped locations"
                                        className="min-h-[44px] w-full rounded-lg border border-line bg-surface-subtle py-2 pr-3 pl-10 text-sm text-ink placeholder:text-ink-soft focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                                    />
                                </div>
                            )}
                        </div>

                        <div className="flex-1 divide-y divide-line overflow-y-auto">
                            {filteredLocations.length === 0 ? (
                                <div className="p-6 text-center text-xs text-ink-soft">
                                    {searchQuery
                                        ? `No locations match “${searchQuery}”.`
                                        : 'No location updates match the selected filter.'}
                                </div>
                            ) : (
                                filteredLocations.map((location) => {
                                    const isMapped =
                                        hasLocationCoordinates(location);
                                    const isSelected =
                                        location.id === selectedId;
                                    const category = classifyFleetAsset(
                                        location.asset!,
                                    );
                                    const operationalStatus = mappedUnitStatus(
                                        location.asset!,
                                    );
                                    const freshnessLabel =
                                        getFleetLocationFreshnessLabel(
                                            location,
                                        );
                                    const freshnessTone = !isMapped
                                        ? 'text-ink-soft'
                                        : location.freshness_status === 'fresh'
                                          ? 'text-success-strong'
                                          : location.freshness_status ===
                                              'stale'
                                            ? 'text-danger-strong'
                                            : location.freshness_status ===
                                                'delayed'
                                              ? 'text-warning-strong'
                                              : 'text-ink-soft';
                                    const freshnessDotTone = !isMapped
                                        ? 'bg-muted'
                                        : location.freshness_status === 'fresh'
                                          ? 'bg-success-strong'
                                          : location.freshness_status ===
                                              'stale'
                                            ? 'bg-danger-strong'
                                            : location.freshness_status ===
                                                'delayed'
                                              ? 'bg-warning-strong'
                                              : 'bg-muted';

                                    return (
                                        <button
                                            key={location.id}
                                            type="button"
                                            onClick={() =>
                                                selectLocation(location.id)
                                            }
                                            aria-pressed={isSelected}
                                            className={cn(
                                                'group relative w-full px-3.5 py-3 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-inset',
                                                isSelected
                                                    ? 'bg-row-selected text-ink shadow-[inset_0_0_0_1px_var(--color-row-selected-border)]'
                                                    : 'text-ink-soft hover:bg-surface-subtle',
                                                !isMapped &&
                                                    !isSelected &&
                                                    'bg-surface-subtle/50',
                                            )}
                                        >
                                            <div className="flex min-w-0 items-start gap-3">
                                                <span
                                                    className={cn(
                                                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border bg-surface-subtle text-ink-soft',
                                                        isSelected
                                                            ? 'border-line-strong bg-surface text-ink'
                                                            : 'border-line',
                                                    )}
                                                >
                                                    <span className="flex items-center justify-center">
                                                        <FleetAssetCategoryIcon
                                                            category={category}
                                                            className="h-4 w-4"
                                                        />
                                                    </span>
                                                </span>

                                                <div className="min-w-0 flex-1">
                                                    <div className="min-w-0">
                                                        <div className="min-w-0">
                                                            <span className="flex flex-wrap items-center gap-1.5">
                                                                <span className="truncate text-sm font-semibold text-ink">
                                                                    {location
                                                                        .asset
                                                                        ?.code ??
                                                                        location
                                                                            .asset
                                                                            ?.name ??
                                                                        'Asset'}
                                                                </span>
                                                                <ActiveSosMark
                                                                    assetId={
                                                                        location
                                                                            .asset
                                                                            ?.id
                                                                    }
                                                                    jobId={
                                                                        location
                                                                            .job
                                                                            ?.id
                                                                    }
                                                                />
                                                            </span>
                                                            <span className="mt-0.5 line-clamp-2 block text-xs leading-4 text-ink-soft">
                                                                {location.asset
                                                                    ?.name ??
                                                                    FLEET_ASSET_CATEGORY_LABELS[
                                                                        category
                                                                    ]}
                                                            </span>
                                                            <span className="text-ink-muted mt-1 block text-[11px] font-medium">
                                                                {
                                                                    FLEET_ASSET_CATEGORY_LABELS[
                                                                        category
                                                                    ]
                                                                }
                                                            </span>
                                                        </div>
                                                    </div>

                                                    <div className="mt-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                                                        <span className="inline-flex min-w-0 items-center gap-1.5 text-ink">
                                                            <span
                                                                className="bg-ink-muted h-1.5 w-1.5 shrink-0 rounded-full"
                                                                aria-hidden="true"
                                                            />
                                                            <span className="truncate">
                                                                <span className="text-ink-soft">
                                                                    Operational
                                                                </span>{' '}
                                                                {
                                                                    operationalStatus
                                                                }
                                                            </span>
                                                        </span>
                                                        <span
                                                            className={cn(
                                                                'inline-flex min-w-0 items-center gap-1.5',
                                                                freshnessTone,
                                                            )}
                                                        >
                                                            <span
                                                                className={cn(
                                                                    'h-1.5 w-1.5 shrink-0 rounded-full',
                                                                    freshnessDotTone,
                                                                )}
                                                                aria-hidden="true"
                                                            />
                                                            <span className="truncate">
                                                                <span className="text-ink-soft">
                                                                    GPS
                                                                </span>{' '}
                                                                {freshnessLabel}
                                                            </span>
                                                        </span>
                                                    </div>

                                                    <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-soft">
                                                        <span>
                                                            Reported{' '}
                                                            {formatReportAge(
                                                                location.received_at ??
                                                                    location.captured_at,
                                                            )}
                                                        </span>
                                                        {location.user
                                                            ?.name && (
                                                            <>
                                                                <span aria-hidden="true">
                                                                    ·
                                                                </span>
                                                                <span className="min-w-0 truncate">
                                                                    Operator:{' '}
                                                                    {
                                                                        location
                                                                            .user
                                                                            .name
                                                                    }
                                                                    {location.reported_via_phone && (
                                                                        <span className="text-ink-muted ml-1">
                                                                            (via
                                                                            phone)
                                                                        </span>
                                                                    )}
                                                                </span>
                                                            </>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="mt-2.5 min-w-0 border-t border-line/70 pt-2 text-xs text-ink-soft">
                                                <PreciseLocationDisplay
                                                    location={location}
                                                    isMapped={isMapped}
                                                />
                                            </div>
                                        </button>
                                    );
                                })
                            )}
                        </div>
                    </aside>
                )}
            </div>
        </div>
    );
}
