import {
    AlertTriangle,
    Check,
    ChevronUp,
    Layers,
    LocateFixed,
    MapPin,
    Maximize,
    Maximize2,
    Minimize,
    Search,
    ZoomIn,
    ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import { Button } from '@/components/ui';
import { FleetAssetCategoryIcon } from '@/components/workspace/fleet/fleet-asset-category-icon';
import { FLEET_ASSET_CATEGORY_LABELS } from '@/components/workspace/fleet/fleet-asset-classification';
import type { FleetAssetCategory } from '@/components/workspace/fleet/fleet-asset-classification';
import { cn } from '@/lib/utils';
import type {
    LocationUpdateViewModel,
    SosIncidentViewModel,
} from '@/types/workspace';
import type { LngLat } from '../maplibre/geojson';
import type { MapStyleVariant } from '../maplibre/map-config';
import { useMapLibre } from '../maplibre/maplibre-map';
import { getSosMarkerPosition } from '../maplibre/markers';
import { FOCHUN_WAREHOUSE } from '../maplibre/warehouse-location';
import { DEFAULT_ZOOM, toLngLat } from './map-helpers';

export type MapActions = {
    fitAll: () => void;
};

export function MapActionBridge({
    mappedLocations,
    sosLocations,
    activeSosIncidents,
    actionsRef,
    onReady,
}: {
    mappedLocations: LocationUpdateViewModel[];
    sosLocations: LocationUpdateViewModel[];
    activeSosIncidents: SosIncidentViewModel[];
    actionsRef: MutableRefObject<MapActions | null>;
    onReady: (ready: boolean) => void;
}) {
    const { map, maplibregl, prefersReducedMotion } = useMapLibre();

    const fitAll = useCallback(() => {
        const positions = [
            FOCHUN_WAREHOUSE.position,
            ...mappedLocations.map(toLngLat),
            ...activeSosIncidents.flatMap((incident) => {
                const position = getSosMarkerPosition(
                    incident,
                    sosLocations.find(
                        (location) => location.user.id === incident.worker.id,
                    ),
                    incident.asset?.id
                        ? sosLocations.find(
                              (location) =>
                                  location.asset?.id === incident.asset?.id,
                          )
                        : undefined,
                );

                return position ? [position] : [];
            }),
        ];

        if (positions.length === 1) {
            map.easeTo({
                center: positions[0],
                zoom: 13,
                duration: prefersReducedMotion ? 0 : 350,
            });

            return;
        }

        const bounds = new maplibregl.LngLatBounds();
        positions.forEach((position) => bounds.extend(position));
        map.fitBounds(bounds, {
            padding: 40,
            maxZoom: 15,
            duration: prefersReducedMotion ? 0 : 350,
        });
    }, [
        activeSosIncidents,
        map,
        maplibregl,
        mappedLocations,
        prefersReducedMotion,
        sosLocations,
    ]);

    useEffect(() => {
        actionsRef.current = { fitAll };
        onReady(true);

        return () => {
            actionsRef.current = null;
            onReady(false);
        };
    }, [actionsRef, fitAll, onReady]);

    return null;
}

export function LiveMapControls({
    compact,
    activeSosIncidents,
    mappedLocations,
    sosLocations,
    mapCenter,
    styleVariant,
    onStyleVariantChange,
    isFullscreen,
    onToggleFullscreen,
}: {
    compact: boolean;
    activeSosIncidents: SosIncidentViewModel[];
    mappedLocations: LocationUpdateViewModel[];
    sosLocations: LocationUpdateViewModel[];
    mapCenter: LngLat;
    styleVariant: MapStyleVariant;
    onStyleVariantChange: (variant: MapStyleVariant) => void;
    isFullscreen: boolean;
    onToggleFullscreen: () => void;
}) {
    const { map, maplibregl, prefersReducedMotion } = useMapLibre();
    const [showStyleMenu, setShowStyleMenu] = useState(false);

    useEffect(() => {
        if (!showStyleMenu) {
            return;
        }

        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                setShowStyleMenu(false);
            }
        };

        document.addEventListener('keydown', closeOnEscape);

        return () => document.removeEventListener('keydown', closeOnEscape);
    }, [showStyleMenu]);

    const fitAll = () => {
        const positions = [
            FOCHUN_WAREHOUSE.position,
            ...mappedLocations.map(toLngLat),
            ...activeSosIncidents.flatMap((incident) => {
                const position = getSosMarkerPosition(
                    incident,
                    sosLocations.find(
                        (location) => location.user.id === incident.worker.id,
                    ),
                    incident.asset?.id
                        ? sosLocations.find(
                              (location) =>
                                  location.asset?.id === incident.asset?.id,
                          )
                        : undefined,
                );

                return position ? [position] : [];
            }),
        ];

        if (positions.length === 1) {
            map.easeTo({
                center: positions[0],
                zoom: 13,
                duration: prefersReducedMotion ? 0 : 350,
            });

            return;
        }

        const bounds = new maplibregl.LngLatBounds();
        positions.forEach((position) => bounds.extend(position));
        map.fitBounds(bounds, {
            padding: 40,
            maxZoom: 15,
            duration: prefersReducedMotion ? 0 : 350,
        });
    };

    const controlClass =
        'h-11 min-h-[44px] w-11 min-w-[44px] rounded-lg text-ink transition-transform active:scale-95';

    if (compact) {
        return (
            <MapZoomControls
                onZoomIn={() =>
                    map.zoomIn({ duration: prefersReducedMotion ? 0 : 200 })
                }
                onZoomOut={() =>
                    map.zoomOut({ duration: prefersReducedMotion ? 0 : 200 })
                }
            />
        );
    }

    return (
        <div className="absolute top-3 left-3 z-[3] flex flex-col gap-1.5">
            <div className="flex flex-col gap-1 rounded-xl border border-line bg-surface/95 p-1 shadow-sm backdrop-blur-md">
                <Button
                    size="icon"
                    variant="secondary"
                    onClick={() =>
                        map.zoomIn({ duration: prefersReducedMotion ? 0 : 200 })
                    }
                    aria-label="Zoom in"
                    title="Zoom in"
                    className={controlClass}
                >
                    <ZoomIn className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Button
                    size="icon"
                    variant="secondary"
                    onClick={() =>
                        map.zoomOut({
                            duration: prefersReducedMotion ? 0 : 200,
                        })
                    }
                    aria-label="Zoom out"
                    title="Zoom out"
                    className={controlClass}
                >
                    <ZoomOut className="h-4 w-4" aria-hidden="true" />
                </Button>
            </div>
            <div className="flex flex-col gap-1 rounded-xl border border-line bg-surface/95 p-1 shadow-sm backdrop-blur-md">
                <Button
                    size="icon"
                    variant="secondary"
                    onClick={() =>
                        map.easeTo({
                            center: mapCenter,
                            zoom: DEFAULT_ZOOM,
                            duration: prefersReducedMotion ? 0 : 350,
                        })
                    }
                    aria-label="Center live map"
                    title="Center map"
                    className={controlClass}
                >
                    <LocateFixed className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Button
                    size="icon"
                    variant="secondary"
                    onClick={fitAll}
                    aria-label="Fit all locations on map"
                    title="Fit all markers"
                    className={controlClass}
                >
                    <Maximize2 className="h-4 w-4" aria-hidden="true" />
                </Button>
                <div className="relative">
                    <Button
                        size="icon"
                        variant={showStyleMenu ? 'primary' : 'secondary'}
                        onClick={() => setShowStyleMenu((value) => !value)}
                        aria-label="Switch map style"
                        aria-haspopup="menu"
                        aria-expanded={showStyleMenu}
                        title="Basemap styles"
                        className={controlClass}
                    >
                        <Layers className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    {showStyleMenu && (
                        <div
                            className="absolute top-0 left-12 z-[4] w-36 rounded-xl border border-line bg-surface p-1 shadow-lg"
                            role="menu"
                            aria-label="Basemap styles"
                        >
                            {(['light', 'dark'] as const).map((variant) => (
                                <button
                                    key={variant}
                                    type="button"
                                    role="menuitemradio"
                                    aria-checked={styleVariant === variant}
                                    onClick={() => {
                                        onStyleVariantChange(variant);
                                        setShowStyleMenu(false);
                                    }}
                                    className={cn(
                                        'min-h-[44px] w-full rounded-lg px-2.5 py-1.5 text-left text-xs font-medium capitalize transition-colors focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none',
                                        styleVariant === variant
                                            ? 'bg-surface-subtle font-semibold text-ink'
                                            : 'text-ink-soft hover:bg-surface-subtle hover:text-ink',
                                    )}
                                >
                                    {variant}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
                <Button
                    size="icon"
                    variant="secondary"
                    onClick={onToggleFullscreen}
                    aria-label={
                        isFullscreen
                            ? 'Exit fullscreen'
                            : 'Expand map fullscreen'
                    }
                    aria-expanded={isFullscreen}
                    title={isFullscreen ? 'Minimize' : 'Maximize map'}
                    className={controlClass}
                >
                    {isFullscreen ? (
                        <Minimize className="h-4 w-4" aria-hidden="true" />
                    ) : (
                        <Maximize className="h-4 w-4" aria-hidden="true" />
                    )}
                </Button>
            </div>
        </div>
    );
}

function MapZoomControls({
    onZoomIn,
    onZoomOut,
}: {
    onZoomIn: () => void;
    onZoomOut: () => void;
}) {
    return (
        <div className="absolute top-3 left-3 z-[3] flex flex-col overflow-hidden rounded-lg border border-line bg-surface/95 shadow-sm backdrop-blur-md">
            <Button
                size="icon"
                variant="quiet"
                className="h-11 w-11 rounded-none"
                onClick={onZoomIn}
                aria-label="Zoom in"
                title="Zoom in"
            >
                <ZoomIn className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
                size="icon"
                variant="quiet"
                className="h-11 w-11 rounded-none border-t border-line"
                onClick={onZoomOut}
                aria-label="Zoom out"
                title="Zoom out"
            >
                <ZoomOut className="h-4 w-4" aria-hidden="true" />
            </Button>
        </div>
    );
}

export function CompactMapToolbar({
    searchQuery,
    onSearchQueryChange,
    onFitAll,
    fitAllDisabled,
    isFullscreen,
    onToggleFullscreen,
    styleVariant,
    onStyleVariantChange,
    mobileView,
    onMobileViewChange,
    showLocationList,
    onCollapse,
    onSectionChange,
}: {
    searchQuery: string;
    onSearchQueryChange: (query: string) => void;
    onFitAll: () => void;
    fitAllDisabled: boolean;
    isFullscreen: boolean;
    onToggleFullscreen: () => void;
    styleVariant: MapStyleVariant;
    onStyleVariantChange: (variant: MapStyleVariant) => void;
    mobileView: 'map' | 'list';
    onMobileViewChange: (view: 'map' | 'list') => void;
    showLocationList: boolean;
    onCollapse?: () => void;
    onSectionChange?: (section: 'tracking') => void;
}) {
    const menuId = `fleet-map-options-${useId().replace(/:/g, '')}`;
    const menuRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [isMapKeyOpen, setIsMapKeyOpen] = useState(false);
    const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0 });

    useEffect(() => {
        if (!isMenuOpen) {
            return;
        }

        const handlePointerDown = (event: PointerEvent) => {
            if (
                event.target instanceof Node &&
                !menuRef.current?.contains(event.target) &&
                !triggerRef.current?.contains(event.target)
            ) {
                setIsMenuOpen(false);
            }
        };

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                setIsMenuOpen(false);
                triggerRef.current?.focus();
            }
        };

        document.addEventListener('pointerdown', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown);

        return () => {
            document.removeEventListener('pointerdown', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isMenuOpen]);

    return (
        <div className="shrink-0 space-y-2 border-b border-line bg-surface p-2.5">
            <div className="flex flex-wrap items-center gap-2">
                <label className="relative min-w-[min(100%,14rem)] flex-1">
                    <span className="sr-only">Search fleet map</span>
                    <Search
                        className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-soft"
                        aria-hidden="true"
                    />
                    <input
                        type="search"
                        value={searchQuery}
                        onChange={(event) =>
                            onSearchQueryChange(event.target.value)
                        }
                        placeholder="Search asset code, name, or operator…"
                        className="h-11 w-full rounded-lg border border-line bg-surface-subtle py-2 pr-3 pl-9 text-sm text-ink placeholder:text-ink-soft focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring md:h-10"
                    />
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                        variant="secondary"
                        size="sm"
                        className="min-h-11 px-2.5 text-xs md:min-h-10"
                        onClick={onFitAll}
                        disabled={fitAllDisabled}
                        aria-label="Fit all assets and yard"
                    >
                        <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Fit all
                    </Button>
                    <Button
                        variant="secondary"
                        size="icon"
                        className="h-11 w-11 md:h-10 md:w-10"
                        aria-label={
                            isFullscreen
                                ? 'Exit fullscreen'
                                : 'Expand map fullscreen'
                        }
                        title={
                            isFullscreen
                                ? 'Exit fullscreen'
                                : 'Expand fullscreen'
                        }
                        onClick={onToggleFullscreen}
                    >
                        {isFullscreen ? (
                            <Minimize className="h-4 w-4" aria-hidden="true" />
                        ) : (
                            <Maximize className="h-4 w-4" aria-hidden="true" />
                        )}
                    </Button>
                    <Button
                        ref={triggerRef}
                        variant="secondary"
                        size="sm"
                        className="min-h-11 px-2.5 text-xs md:min-h-10"
                        aria-haspopup="menu"
                        aria-controls={menuId}
                        aria-expanded={isMenuOpen}
                        onClick={() => {
                            const rect =
                                triggerRef.current?.getBoundingClientRect();

                            if (rect) {
                                setMenuPosition({
                                    left: Math.max(
                                        8,
                                        Math.min(
                                            rect.right - 192,
                                            window.innerWidth - 200,
                                        ),
                                    ),
                                    top: Math.min(
                                        rect.bottom + 8,
                                        window.innerHeight - 260,
                                    ),
                                });
                            }

                            setIsMenuOpen((value) => !value);
                        }}
                    >
                        <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                        Map options
                    </Button>
                    {onCollapse && (
                        <Button
                            variant="secondary"
                            size="sm"
                            className="min-h-11 px-2.5 text-xs md:min-h-10"
                            onClick={onCollapse}
                            aria-label="Collapse fleet map"
                        >
                            <ChevronUp
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                            />
                            Collapse
                        </Button>
                    )}
                </div>
            </div>

            {showLocationList && (
                <div
                    className="flex w-full gap-1 rounded-lg bg-surface-subtle p-1 @lg:hidden"
                    role="group"
                    aria-label="Fleet map view"
                >
                    {(['map', 'list'] as const).map((view) => (
                        <button
                            key={view}
                            type="button"
                            aria-pressed={mobileView === view}
                            onClick={() => onMobileViewChange(view)}
                            className={cn(
                                'min-h-11 flex-1 rounded-md px-3 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none md:min-h-9',
                                mobileView === view
                                    ? 'bg-surface text-ink shadow-sm'
                                    : 'text-ink-soft hover:text-ink',
                            )}
                        >
                            {view === 'map' ? 'Map' : 'Units'}
                        </button>
                    ))}
                </div>
            )}

            {isMenuOpen && (
                <div
                    ref={menuRef}
                    id={menuId}
                    role="menu"
                    aria-label="Map options"
                    className="fixed z-50 m-0 w-48 rounded-lg border border-line bg-surface p-1 text-ink shadow-lg"
                    style={menuPosition}
                >
                    <p className="px-3 py-2 text-xs font-medium text-ink-soft">
                        Basemap
                    </p>
                    <button
                        type="button"
                        role="menuitem"
                        className="flex min-h-11 w-full items-center gap-2 rounded-md border-b border-line px-3 text-left text-sm hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-focus-ring"
                        onClick={() => {
                            setIsMenuOpen(false);
                            setIsMapKeyOpen((value) => !value);
                            triggerRef.current?.focus();
                        }}
                    >
                        Map key
                    </button>
                    {(['light', 'dark'] as const).map((variant) => (
                        <button
                            key={variant}
                            type="button"
                            role="menuitemradio"
                            aria-checked={variant === styleVariant}
                            className="flex min-h-11 w-full items-center justify-between rounded-md px-3 text-left text-sm capitalize hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-focus-ring"
                            onClick={() => {
                                setIsMenuOpen(false);
                                triggerRef.current?.focus();
                                onStyleVariantChange(variant);
                            }}
                        >
                            {variant}
                            {styleVariant === variant && (
                                <Check className="h-4 w-4" aria-hidden="true" />
                            )}
                        </button>
                    ))}
                    {onSectionChange && (
                        <button
                            type="button"
                            role="menuitem"
                            className="flex min-h-11 w-full items-center gap-2 rounded-md border-t border-line px-3 text-left text-sm hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-focus-ring"
                            onClick={() => {
                                setIsMenuOpen(false);
                                triggerRef.current?.focus();
                                onSectionChange('tracking');
                            }}
                        >
                            Open operations tracking
                        </button>
                    )}
                </div>
            )}
            {isMapKeyOpen && (
                <div
                    role="region"
                    aria-label="Map key"
                    className="absolute top-full right-2 z-40 mt-2 w-[min(20rem,calc(100vw-1rem))] rounded-xl border border-line bg-surface p-3 text-xs text-ink shadow-lg"
                >
                    <div className="mb-2 flex items-center justify-between gap-3">
                        <h3 className="font-semibold">Map key</h3>
                        <button
                            type="button"
                            className="min-h-8 rounded-md px-2 text-ink-soft hover:bg-surface-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-focus-ring"
                            onClick={() => setIsMapKeyOpen(false)}
                        >
                            Close
                        </button>
                    </div>
                    <MapKeyContent />
                </div>
            )}
        </div>
    );
}

export function MapLegend() {
    return (
        <div
            role="region"
            aria-label="Map key"
            className="absolute bottom-3 left-3 z-[2] max-w-[calc(100%-1.5rem)] rounded-xl border border-line/70 bg-surface/95 px-3 py-2 text-[11px] text-ink shadow-sm backdrop-blur-md"
        >
            <MapKeyContent />
        </div>
    );
}

function MapKeyContent() {
    const categories = Object.keys(
        FLEET_ASSET_CATEGORY_LABELS,
    ) as FleetAssetCategory[];

    return (
        <div
            className="space-y-2"
            role="group"
            aria-label="Asset categories and map states"
        >
            <div className="flex flex-wrap gap-x-3 gap-y-2">
                {categories.map((category) => (
                    <span
                        key={category}
                        className="inline-flex items-center gap-1.5 font-medium"
                    >
                        <FleetAssetCategoryIcon
                            category={category}
                            className="h-3.5 w-3.5 text-ink-soft"
                        />
                        {FLEET_ASSET_CATEGORY_LABELS[category]}
                    </span>
                ))}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line pt-2 text-ink-soft">
                <span className="inline-flex items-center gap-1.5">
                    <span
                        className="h-3 w-3 rounded-full border-2 border-success-strong"
                        aria-hidden="true"
                    />
                    GPS current
                </span>
                <span className="inline-flex items-center gap-1.5">
                    <span
                        className="h-3 w-3 rounded-full border-2 border-warning-strong"
                        aria-hidden="true"
                    />
                    Late ping
                </span>
                <span className="inline-flex items-center gap-1.5">
                    <span
                        className="border-ink-muted h-3 w-3 rounded-full border-2 border-dashed"
                        aria-hidden="true"
                    />
                    Stale / offline
                </span>
                <span className="inline-flex items-center gap-1.5">
                    <span
                        className="h-3 w-3 rounded-full border-2 border-ink"
                        aria-hidden="true"
                    />
                    Selected
                </span>
                <span className="inline-flex items-center gap-1.5">
                    <AlertTriangle
                        className="h-3.5 w-3.5 text-danger-strong"
                        aria-hidden="true"
                    />
                    SOS
                </span>
                <span className="inline-flex items-center gap-1.5">
                    <MapPin
                        className="h-3.5 w-3.5 text-ink-soft"
                        aria-hidden="true"
                    />
                    Yard / warehouse
                </span>
            </div>
        </div>
    );
}
