import type { DateTimePickerState } from './use-date-time-picker';

export function DateTimePickerFooter({
    picker,
}: {
    picker: DateTimePickerState;
}) {
    const { setIsOpen, triggerRef, handleClear } = picker;

    return (
        <>
            {/* Footer Action Buttons */}
            <div className="mt-2.5 flex items-center justify-between border-t border-line pt-2">
                <button
                    type="button"
                    onClick={handleClear}
                    className="text-xs font-medium text-ink-soft hover:text-danger transition-colors px-1"
                >
                    Clear
                </button>
                <button
                    type="button"
                    onClick={() => {
                        setIsOpen(false);
                        triggerRef.current?.focus();
                    }}
                    className="rounded-lg bg-brand px-3 py-1 text-xs font-semibold text-brand-contrast hover:bg-brand-strong transition-colors"
                >
                    Apply
                </button>
            </div>
        </>
    );
}
