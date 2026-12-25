import { AlertTriangle, Check, Crosshair, MapPin, Radio } from 'lucide-react';
import { LocationLabel } from '@/components/location/location-label';
import { cn } from '@/lib/utils';
import { MapLibreMap } from './maplibre-map';
import { CranePositionForm } from './site-location-picker/crane-position-form';
import { CraneSlotSwitcher } from './site-location-picker/crane-slot-switcher';
import { MultiSlotMapLayer } from './site-location-picker/multi-slot-map-layer';
import { SiteAddressSearch } from './site-location-picker/site-address-search';
import type { SiteLocationPickerProps } from './site-location-picker/site-location-types';
import { useSiteLocationPicker } from './site-location-picker/use-site-location-picker';

export type {
    PinnedSlotData,
    SiteLocationPickerProps,
} from './site-location-picker/site-location-types';
export {
    buildCraneSlotMarkerElement,
    buildSinglePinMarkerElement,
} from './site-location-picker/site-location-markers';

export function SiteLocationPicker(props: SiteLocationPickerProps) {
    // React Compiler cannot compile the try/finally in useSiteLocationPicker, so this picker has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const state = useSiteLocationPicker(props);
    const {
        className,
        slotsState,
        setSelectedSlotId,
        selectedSlotId,
        activeSlot,
        jibRadiusInput,
        showJibRadius,
        setShowJibRadius,
        targetFlyTo,
        collisionOverlap,
        isAllPinned,
        hasPinnedSlot,
        defaultCenter,
        handlePinDrop,
    } = state;

    return (
        <div
            data-testid="site-location-picker"
            className={cn(
                'text-content space-y-4 rounded-xl border border-line bg-surface p-4 shadow-xs',
                className,
            )}
        >
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                    <div className="bg-brand-subtle flex size-8 items-center justify-center rounded-lg text-brand-strong">
                        <Crosshair className="size-4" />
                    </div>
                    <div>
                        <h4 className="text-content text-sm font-semibold">
                            Project Site & Crane Slots Layout (Method 1)
                        </h4>
                        <p className="text-content-muted text-xs">
                            {slotsState.length > 1
                                ? `Multi-Crane Layout (${slotsState.length} positions): Click lot to anchor each crane foundation.`
                                : 'Centered on project site lot. Click directly on property footprint to drop crane anchor.'}
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => setShowJibRadius((prev) => !prev)}
                        className="text-content inline-flex items-center gap-1 rounded-md border border-line bg-surface px-2 py-1 text-xs font-medium hover:bg-surface-subtle"
                    >
                        <Radio className="size-3 text-brand-strong" />
                        {showJibRadius
                            ? 'Hide Jib Radiuses'
                            : 'Show Jib Radiuses'}
                    </button>
                    {isAllPinned ? (
                        <span
                            data-testid="pinned-badge"
                            className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                        >
                            <Check className="size-3" /> Pinned & Anchored
                        </span>
                    ) : (
                        <span
                            data-testid="pending-badge"
                            className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2.5 py-1 text-xs font-semibold text-warning-strong dark:bg-warning/15 dark:text-warning-on-dark"
                        >
                            Pending Site Pin
                        </span>
                    )}
                </div>
            </div>

            <CraneSlotSwitcher state={state} />

            {/* Anti-Collision Overlap Warning */}
            {collisionOverlap && (
                <div
                    data-testid="anti-collision-warning"
                    className="flex items-center gap-2 rounded-lg border border-warning/40 bg-warning-soft/80 p-2.5 text-xs text-warning-strong dark:border-warning/30 dark:bg-warning/10 dark:text-warning-on-dark"
                >
                    <AlertTriangle className="size-4 shrink-0 text-warning-strong dark:text-warning-on-dark" />
                    <span>
                        <strong>Anti-Collision Zone Detected:</strong>{' '}
                        {collisionOverlap.slot1} and {collisionOverlap.slot2}{' '}
                        are {collisionOverlap.distanceMeters}m apart with{' '}
                        {collisionOverlap.overlapMeters}m slewing jib overlap.
                        Verify boom clearance heights.
                    </span>
                </div>
            )}

            <SiteAddressSearch state={state} />

            {/* Interactive Map Canvas */}
            <div
                data-testid="site-map-container"
                className="relative h-76 w-full overflow-hidden rounded-lg border border-line shadow-inner"
            >
                <MapLibreMap
                    center={defaultCenter}
                    zoom={isAllPinned ? 16 : hasPinnedSlot ? 15 : 11}
                    ariaLabel="Interactive project site coordinate picker. Click to place the tower crane anchor."
                >
                    <MultiSlotMapLayer
                        slots={slotsState}
                        selectedSlotId={selectedSlotId}
                        singlePosition={
                            activeSlot?.latitude && activeSlot?.longitude
                                ? [activeSlot.longitude, activeSlot.latitude]
                                : null
                        }
                        targetFlyTo={targetFlyTo}
                        showJibRadius={showJibRadius}
                        onPinDrop={handlePinDrop}
                        onSelectSlot={(id) => setSelectedSlotId(id)}
                    />
                </MapLibreMap>

                {/* Floating Helper Overlay */}
                <div className="text-content pointer-events-none absolute top-3 left-3 z-[2] flex items-center gap-1.5 rounded-md border border-line/80 bg-surface/90 px-2.5 py-1.5 text-[11px] font-medium shadow-sm backdrop-blur-xs">
                    <MapPin className="size-3.5 text-brand-strong" />
                    <span>
                        Click lot to position{' '}
                        <strong>{activeSlot?.slotKey}</strong> base anchor (
                        {jibRadiusInput}m Jib)
                    </span>
                </div>

                {activeSlot?.latitude && activeSlot?.longitude && (
                    <div
                        data-testid="coordinates-overlay"
                        className="text-content pointer-events-none absolute right-3 bottom-3 z-[2] rounded-md border border-line/80 bg-surface/95 px-3 py-1.5 font-mono text-xs shadow-sm backdrop-blur-xs"
                    >
                        <span className="font-semibold">
                            {activeSlot.slotKey}:
                        </span>{' '}
                        <LocationLabel
                            latitude={activeSlot.latitude}
                            longitude={activeSlot.longitude}
                            variant="inline"
                            showIcon={false}
                        />
                    </div>
                )}
            </div>

            <CranePositionForm state={state} />
        </div>
    );
}
