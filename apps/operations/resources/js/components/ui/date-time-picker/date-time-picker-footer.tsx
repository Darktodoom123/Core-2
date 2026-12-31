import {
    formatDisplayValue,
    parseTimeString,
    toLocalISOString,
} from './date-time-picker-helpers';
import type { DateTimePickerState } from './use-date-time-picker';

export function DateTimePickerFooter({
    picker,
}: {
    picker: DateTimePickerState;
}) {
    const {
        applyAndClose,
        cancelAndRefocus,
        handleClear,
        includeTime,
        manualTimeInput,
        selectedDate,
        value,
    } = picker;
    // A time still being typed is what Apply takes, once it can be read.
    const typed = includeTime ? parseTimeString(manualTimeInput) : null;
    const chosen = selectedDate ?? (typed ? new Date() : null);
    const shown =
        chosen && typed
            ? new Date(new Date(chosen).setHours(typed.hours, typed.minutes))
            : chosen;
    // A suggestion, or a typed time, is not in the field until it is applied.
    const isPending =
        !value || shown?.getTime() !== selectedDate?.getTime();

    return (
        <div className="shrink-0 border-t border-line px-3.5 pt-2 pb-3">
            <p
                aria-live="polite"
                className="text-xs font-semibold text-ink tabular-nums"
            >
                {shown
                    ? `${isPending ? 'Apply will set' : 'Chosen:'} ${formatDisplayValue(
                          toLocalISOString(shown, includeTime),
                          includeTime,
                      )}`
                    : 'Nothing chosen yet'}
            </p>
            <div className="mt-1.5 flex items-center justify-between">
                <button
                    type="button"
                    onClick={handleClear}
                    className="min-h-8 rounded-lg px-1 text-xs font-medium text-ink-soft transition-colors hover:text-danger focus-visible:outline-2 focus-visible:outline-focus-ring [@media(pointer:coarse)]:min-h-11"
                >
                    Clear
                </button>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={cancelAndRefocus}
                        className="min-h-8 rounded-lg border border-line-strong bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring [@media(pointer:coarse)]:min-h-11"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={applyAndClose}
                        className="min-h-8 rounded-lg bg-brand px-3 text-xs font-semibold text-brand-contrast transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring [@media(pointer:coarse)]:min-h-11"
                    >
                        Apply
                    </button>
                </div>
            </div>
        </div>
    );
}
