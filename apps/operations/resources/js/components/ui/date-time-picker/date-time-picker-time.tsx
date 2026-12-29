import { Clock } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { DateTimePickerState } from './use-date-time-picker';

/** A tap picks up the whole time, so typing replaces it instead of adding to it. */
function selectAll(event: { currentTarget: HTMLInputElement }) {
    event.currentTarget.select();
}

export function DateTimePickerTime({
    picker,
}: {
    picker: DateTimePickerState;
}) {
    const {
        includeTime,
        hours,
        minutes,
        manualTimeInput,
        handleTimeChange,
        setManualTimeInput,
        commitManualTime,
        applyAndClose,
        isTimeRejected,
        timeInputRef,
        timeErrorId,
        isNarrow,
    } = picker;

    return (
        <>
            {/* Time Input Section */}
            {includeTime && (
                <div
                    className={cn(
                        'border-line',
                        isNarrow
                            ? 'mb-2.5 border-b pb-2.5'
                            : 'mt-2.5 border-t pt-2.5',
                    )}
                >
                    <div className="flex items-center justify-between mb-1.5">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-soft">
                            <Clock className="h-3.5 w-3.5 text-brand-strong" />
                            <span>Time</span>
                        </div>
                        {/* In the heading row, so no button moves when it shows. */}
                        {isTimeRejected ? (
                            <span
                                id={timeErrorId}
                                role="alert"
                                className="text-xs font-medium text-danger"
                            >
                                Enter a time, like 17:00 or 5pm.
                            </span>
                        ) : (
                            <span className="text-xs font-mono font-medium text-ink">
                                {hours.toString().padStart(2, '0')}:
                                {minutes.toString().padStart(2, '0')}
                            </span>
                        )}
                    </div>

                    {/* One row on a phone, two on a wider screen. */}
                    <div
                        className={
                            isNarrow
                                ? 'grid grid-cols-[minmax(0,1fr)_4rem_4rem] gap-1.5'
                                : 'space-y-2'
                        }
                    >
                        <input
                            ref={timeInputRef}
                            type="text"
                            aria-invalid={isTimeRejected || undefined}
                            aria-describedby={
                                isTimeRejected ? timeErrorId : undefined
                            }
                            onFocus={selectAll}
                            onClick={selectAll}
                            value={manualTimeInput}
                            onChange={(e) => setManualTimeInput(e.target.value)}
                            onBlur={commitManualTime}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();

                                    // Enter also confirms an input method's text.
                                    if (
                                        !e.nativeEvent.isComposing &&
                                        e.keyCode !== 229
                                    ) {
                                        applyAndClose();
                                    }
                                }
                            }}
                            aria-label="Time"
                            placeholder="Type time e.g. 14:30"
                            className="h-8 w-full rounded-lg [@media(pointer:coarse)]:h-11 border border-line-strong bg-surface px-2.5 text-xs text-ink placeholder:text-ink-soft/60 aria-invalid:border-danger focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                        />

                        {/* Direct Number Inputs */}
                        <div
                            className={
                                isNarrow
                                    ? 'contents'
                                    : 'grid grid-cols-2 gap-1.5'
                            }
                        >
                        {/* Direct Editable Hours Input */}
                        <div className="relative flex items-center">
                            <input
                                type="number"
                                aria-label="Hours"
                                onFocus={selectAll}
                                onClick={selectAll}
                                min={0}
                                max={23}
                                value={hours}
                                onChange={(e) =>
                                    handleTimeChange(
                                        parseInt(e.target.value, 10) || 0,
                                        minutes,
                                    )
                                }
                                className="h-8 w-full rounded-lg [@media(pointer:coarse)]:h-11 border border-line-strong bg-surface px-2 text-center text-xs font-medium text-ink focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <span className="absolute right-1 text-xs text-ink-soft pointer-events-none">
                                Hr
                            </span>
                        </div>

                        {/* Direct Editable Minutes Input */}
                        <div className="relative flex items-center">
                            <input
                                type="number"
                                aria-label="Minutes"
                                onFocus={selectAll}
                                onClick={selectAll}
                                min={0}
                                max={59}
                                step={5}
                                value={minutes}
                                onChange={(e) =>
                                    handleTimeChange(
                                        hours,
                                        parseInt(e.target.value, 10) || 0,
                                    )
                                }
                                className="h-8 w-full rounded-lg [@media(pointer:coarse)]:h-11 border border-line-strong bg-surface px-2 text-center text-xs font-medium text-ink focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <span className="absolute right-1 text-xs text-ink-soft pointer-events-none">
                                Min
                            </span>
                        </div>
                    </div>
                    </div>
                </div>
            )}
        </>
    );
}
