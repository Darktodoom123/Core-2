import type { DateTimePickerState } from './use-date-time-picker';

export function DateTimePickerPresets({
    picker,
}: {
    picker: DateTimePickerState;
}) {
    const { includeTime, showPresets, handlePreset } = picker;

    return (
        <>
            {/* Quick Presets Bar (only when showPresets and includeTime are active) */}
            {showPresets && includeTime && (
                <div className="mb-2.5 flex flex-wrap items-center gap-1 border-b border-line pb-2.5 text-xs">
                    <button
                        type="button"
                        onClick={() => handlePreset('now')}
                        className="rounded-md border border-line bg-surface-subtle px-2 py-1 font-medium text-ink hover:bg-brand-soft hover:text-brand-strong transition-colors"
                    >
                        Now
                    </button>
                    <button
                        type="button"
                        onClick={() => handlePreset('plus-1h')}
                        className="rounded-md border border-line bg-surface-subtle px-2 py-1 font-medium text-ink hover:bg-brand-soft hover:text-brand-strong transition-colors"
                    >
                        +1 Hour
                    </button>
                    <button
                        type="button"
                        onClick={() => handlePreset('today-9')}
                        className="rounded-md border border-line bg-surface-subtle px-2 py-1 font-medium text-ink hover:bg-brand-soft hover:text-brand-strong transition-colors"
                    >
                        9:00 AM
                    </button>
                    <button
                        type="button"
                        onClick={() => handlePreset('today-17')}
                        className="rounded-md border border-line bg-surface-subtle px-2 py-1 font-medium text-ink hover:bg-brand-soft hover:text-brand-strong transition-colors"
                    >
                        5:00 PM
                    </button>
                    <button
                        type="button"
                        onClick={() => handlePreset('tomorrow-9')}
                        className="rounded-md border border-line bg-surface-subtle px-2 py-1 font-medium text-ink hover:bg-brand-soft hover:text-brand-strong transition-colors"
                    >
                        Tomorrow 9 AM
                    </button>
                </div>
            )}
        </>
    );
}
