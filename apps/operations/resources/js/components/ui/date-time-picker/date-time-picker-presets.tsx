import { cn } from '@/lib/utils';
import type { DateTimePickerState } from './use-date-time-picker';

export function DateTimePickerPresets({
    picker,
}: {
    picker: DateTimePickerState;
}) {
    const { includeTime, showPresets, handlePreset, isNarrow } = picker;

    return (
        <>
            {/* Quick Presets Bar (only when showPresets and includeTime are active) */}
            {showPresets && includeTime && (
                <div
                    className={cn(
                        'flex flex-wrap items-center gap-1 border-line text-xs',
                        isNarrow
                            ? 'mt-2.5 border-t pt-2.5'
                            : 'mb-2.5 border-b pb-2.5',
                    )}
                >
                    <button
                        type="button"
                        onClick={() => handlePreset('now')}
                        className="rounded-md [@media(pointer:coarse)]:min-h-11 border border-line bg-surface-subtle px-2 py-1 font-medium text-ink hover:bg-brand-soft hover:text-brand-strong transition-colors"
                    >
                        Now
                    </button>
                    <button
                        type="button"
                        onClick={() => handlePreset('plus-1h')}
                        className="rounded-md [@media(pointer:coarse)]:min-h-11 border border-line bg-surface-subtle px-2 py-1 font-medium text-ink hover:bg-brand-soft hover:text-brand-strong transition-colors"
                    >
                        +1 Hour
                    </button>
                    <button
                        type="button"
                        onClick={() => handlePreset('time-9')}
                        className="rounded-md [@media(pointer:coarse)]:min-h-11 border border-line bg-surface-subtle px-2 py-1 font-medium text-ink hover:bg-brand-soft hover:text-brand-strong transition-colors"
                    >
                        09:00
                    </button>
                    <button
                        type="button"
                        onClick={() => handlePreset('time-17')}
                        className="rounded-md [@media(pointer:coarse)]:min-h-11 border border-line bg-surface-subtle px-2 py-1 font-medium text-ink hover:bg-brand-soft hover:text-brand-strong transition-colors"
                    >
                        17:00
                    </button>
                    <button
                        type="button"
                        onClick={() => handlePreset('tomorrow-9')}
                        className="rounded-md [@media(pointer:coarse)]:min-h-11 border border-line bg-surface-subtle px-2 py-1 font-medium text-ink hover:bg-brand-soft hover:text-brand-strong transition-colors"
                    >
                        Tomorrow 09:00
                    </button>
                </div>
            )}
        </>
    );
}
