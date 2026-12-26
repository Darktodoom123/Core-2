import { Clock } from 'lucide-react';
import type { DateTimePickerState } from './use-date-time-picker';

export function DateTimePickerTime({
    picker,
}: {
    picker: DateTimePickerState;
}) {
    const {
        includeTime,
        hours,
        minutes,
        ampm,
        manualTimeInput,
        handleTimeChange,
        setManualTimeInput,
        commitManualTime,
    } = picker;

    return (
        <>
            {/* Time Input Section */}
            {includeTime && (
                <div className="mt-2.5 border-t border-line pt-2.5">
                    <div className="flex items-center justify-between mb-1.5">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-soft">
                            <Clock className="h-3.5 w-3.5 text-brand-strong" />
                            <span>Time</span>
                        </div>
                        <span className="text-xs font-mono font-medium text-ink">
                            {hours.toString().padStart(2, '0')}:
                            {minutes.toString().padStart(2, '0')} {ampm}
                        </span>
                    </div>

                    {/* Direct Typing Input Field */}
                    <div className="mb-2">
                        <input
                            type="text"
                            value={manualTimeInput}
                            onChange={(e) => setManualTimeInput(e.target.value)}
                            onBlur={commitManualTime}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    commitManualTime();
                                }
                            }}
                            aria-label="Time"
                            placeholder="Type time e.g. 2:30 PM or 14:30"
                            className="h-8 w-full rounded-lg border border-line-strong bg-surface px-2.5 text-xs text-ink placeholder:text-ink-soft/60 focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                        />
                    </div>

                    {/* Direct Number Inputs & AM/PM Toggle */}
                    <div className="grid grid-cols-3 gap-1.5">
                        {/* Direct Editable Hours Input */}
                        <div className="relative flex items-center">
                            <input
                                type="number"
                                aria-label="Hours"
                                min={1}
                                max={12}
                                value={hours}
                                onChange={(e) =>
                                    handleTimeChange(
                                        parseInt(e.target.value, 10) || 12,
                                        minutes,
                                        ampm,
                                    )
                                }
                                className="h-8 w-full rounded-lg border border-line-strong bg-surface px-2 text-center text-xs font-medium text-ink focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <span className="absolute right-1 text-[10px] text-ink-soft/50 pointer-events-none">
                                Hr
                            </span>
                        </div>

                        {/* Direct Editable Minutes Input */}
                        <div className="relative flex items-center">
                            <input
                                type="number"
                                aria-label="Minutes"
                                min={0}
                                max={59}
                                step={5}
                                value={minutes}
                                onChange={(e) =>
                                    handleTimeChange(
                                        hours,
                                        parseInt(e.target.value, 10) || 0,
                                        ampm,
                                    )
                                }
                                className="h-8 w-full rounded-lg border border-line-strong bg-surface px-2 text-center text-xs font-medium text-ink focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <span className="absolute right-1 text-[10px] text-ink-soft/50 pointer-events-none">
                                Min
                            </span>
                        </div>

                        {/* AM / PM Toggle Button */}
                        <button
                            type="button"
                            onClick={() =>
                                handleTimeChange(
                                    hours,
                                    minutes,
                                    ampm === 'AM' ? 'PM' : 'AM',
                                )
                            }
                            className="h-8 rounded-lg border border-line-strong bg-surface-subtle font-semibold text-xs text-ink hover:bg-brand-soft hover:text-brand-strong transition-colors"
                        >
                            {ampm}
                        </button>
                    </div>
                </div>
            )}
        </>
    );
}
