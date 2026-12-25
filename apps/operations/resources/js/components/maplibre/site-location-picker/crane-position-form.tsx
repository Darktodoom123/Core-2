import { Loader2, Navigation, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui';
import type { SiteLocationPickerState } from './use-site-location-picker';

export function CranePositionForm({
    state,
}: {
    state: SiteLocationPickerState;
}) {
    // Split out of SiteLocationPicker, which React Compiler cannot compile (its try/finally), so this code has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const {
        siteName,
        isSaving,
        setSlotsState,
        selectedSlotId,
        activeSlot,
        customLat,
        customLon,
        jibRadiusInput,
        slotNameInput,
        error,
        setError,
        updateSlotField,
        handleApplyCustom,
    } = state;

    return (
        <>
            {/* Selected Crane Position Form */}
            <form
                onSubmit={handleApplyCustom}
                className="space-y-3 rounded-lg border border-line bg-surface-subtle p-3"
            >
                <div className="flex items-center justify-between">
                    <span className="text-content text-xs font-semibold">
                        Foundation Anchor: {activeSlot?.slotKey} (
                        {slotNameInput || 'Crane Position'})
                    </span>
                    {siteName && (
                        <span className="text-xs font-medium text-brand-strong">
                            {siteName}
                        </span>
                    )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                    <div>
                        <label
                            htmlFor="slot-name-input"
                            className="text-content-muted block text-[11px] font-medium"
                        >
                            Position Label
                        </label>
                        <input
                            data-testid="slot-name-input"
                            id="slot-name-input"
                            type="text"
                            value={slotNameInput}
                            onChange={(e) =>
                                updateSlotField('name', e.target.value)
                            }
                            placeholder="e.g. North Core Tower Crane"
                            className="text-content mt-1 w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                        />
                    </div>
                    <div>
                        <label
                            htmlFor="site-lat-input"
                            className="text-content-muted block text-[11px] font-medium"
                        >
                            Latitude (°N)
                        </label>
                        <input
                            data-testid="site-lat-input"
                            id="site-lat-input"
                            type="text"
                            value={customLat}
                            onChange={(e) =>
                                updateSlotField('lat', e.target.value)
                            }
                            placeholder="e.g. 14.5547"
                            className="text-content mt-1 w-full rounded-md border border-line bg-surface px-2.5 py-1.5 font-mono text-xs focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                        />
                    </div>
                    <div>
                        <label
                            htmlFor="site-lon-input"
                            className="text-content-muted block text-[11px] font-medium"
                        >
                            Longitude (°E)
                        </label>
                        <input
                            data-testid="site-lon-input"
                            id="site-lon-input"
                            type="text"
                            value={customLon}
                            onChange={(e) =>
                                updateSlotField('lon', e.target.value)
                            }
                            placeholder="e.g. 121.0509"
                            className="text-content mt-1 w-full rounded-md border border-line bg-surface px-2.5 py-1.5 font-mono text-xs focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                        />
                    </div>
                    <div>
                        <label
                            htmlFor="jib-radius-input"
                            className="text-content-muted block text-[11px] font-medium"
                        >
                            Jib Working Radius (Meters)
                        </label>
                        <input
                            data-testid="jib-radius-input"
                            id="jib-radius-input"
                            type="number"
                            min="10"
                            max="120"
                            value={jibRadiusInput}
                            onChange={(e) =>
                                updateSlotField(
                                    'radius',
                                    parseInt(e.target.value, 10) || 60,
                                )
                            }
                            className="text-content mt-1 w-full rounded-md border border-line bg-surface px-2.5 py-1.5 font-mono text-xs focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                        />
                    </div>
                </div>

                {error && (
                    <p
                        data-testid="site-error-message"
                        className="text-xs text-rose-600 dark:text-rose-400"
                    >
                        {error}
                    </p>
                )}

                <div className="flex items-center justify-between pt-1">
                    <p className="text-content-muted text-[11px]">
                        Tip: Click lot to drop pin, drag marker, or enter
                        foundation coordinates.
                    </p>
                    <div className="flex gap-2">
                        <Button
                            data-testid="clear-coordinates-button"
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                                setError(null);
                                setSlotsState((prev) =>
                                    prev.map((s) =>
                                        s.id === selectedSlotId
                                            ? {
                                                  ...s,
                                                  latitude: null,
                                                  longitude: null,
                                              }
                                            : s,
                                    ),
                                );
                            }}
                        >
                            <RotateCcw className="mr-1 size-3" /> Clear
                        </Button>
                        <Button
                            data-testid="apply-pin-button"
                            type="submit"
                            size="sm"
                            disabled={isSaving}
                        >
                            {isSaving ? (
                                <>
                                    <Loader2 className="mr-1 size-3 animate-spin" />{' '}
                                    Saving…
                                </>
                            ) : (
                                <>
                                    <Navigation className="mr-1 size-3" /> Apply
                                    Pin & Save Layout
                                </>
                            )}
                        </Button>
                    </div>
                </div>
            </form>
        </>
    );
}
