import { Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { SiteLocationPickerState } from './use-site-location-picker';

export function CraneSlotSwitcher({
    state,
}: {
    state: SiteLocationPickerState;
}) {
    // Split out of SiteLocationPicker, which React Compiler cannot compile (its try/finally), so this code has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const {
        slotsState,
        setSelectedSlotId,
        selectedSlotId,
        handleAddSlot,
        handleRemoveSlot,
    } = state;

    return (
        <>
            {/* Crane Slot Switcher Bar */}
            <div
                data-testid="crane-selector-tabs"
                className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface-subtle p-2"
            >
                <span className="text-content-muted text-xs font-semibold">
                    Crane Positions:
                </span>
                {slotsState.map((slot) => {
                    const isSelected = selectedSlotId === slot.id;
                    const isSlotPinned =
                        slot.latitude !== null && slot.longitude !== null;

                    return (
                        <div
                            key={slot.id}
                            className={cn(
                                'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-all',
                                isSelected
                                    ? 'bg-brand text-brand-contrast shadow-xs'
                                    : 'text-content border border-line bg-surface hover:bg-surface-subtle',
                            )}
                        >
                            <button
                                type="button"
                                data-testid={`select-crane-${slot.slotKey}`}
                                onClick={() => setSelectedSlotId(slot.id)}
                                className="flex items-center gap-1.5"
                            >
                                <span>{slot.slotKey}</span>
                                <span className="text-[10px] opacity-85">
                                    ({slot.jibRadiusMeters}m Jib)
                                </span>
                                {isSlotPinned ? (
                                    <span className="size-1.5 rounded-full bg-emerald-400" />
                                ) : (
                                    <span className="size-1.5 rounded-full bg-warning" />
                                )}
                            </button>
                            {slotsState.length > 1 && (
                                <button
                                    type="button"
                                    onClick={(ev) =>
                                        handleRemoveSlot(slot.id, ev)
                                    }
                                    title="Remove this crane position"
                                    className="ml-1 opacity-70 hover:opacity-100"
                                >
                                    <Trash2 className="size-3 text-rose-400" />
                                </button>
                            )}
                        </div>
                    );
                })}

                <button
                    type="button"
                    data-testid="add-crane-slot-button"
                    onClick={handleAddSlot}
                    className="bg-brand-subtle inline-flex items-center gap-1 rounded-md border border-dashed border-brand-strong/50 px-2 py-1 text-xs font-medium text-brand-strong hover:bg-brand/20"
                >
                    <Plus className="size-3" /> Add Crane Position
                </button>
            </div>
        </>
    );
}
