import { Calendar as CalendarIcon, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import { formatDisplayValue } from './date-time-picker/date-time-picker-helpers';
import type { DateTimePickerProps } from './date-time-picker/date-time-picker-helpers';
import { useDateTimePicker } from './date-time-picker/use-date-time-picker';
import { DateTimePickerPresets } from './date-time-picker/date-time-picker-presets';
import { DateTimePickerCalendar } from './date-time-picker/date-time-picker-calendar';
import { DateTimePickerTime } from './date-time-picker/date-time-picker-time';
import { DateTimePickerFooter } from './date-time-picker/date-time-picker-footer';

export type { DateTimePickerProps } from './date-time-picker/date-time-picker-helpers';

export function DateTimePicker(props: DateTimePickerProps) {
    const picker = useDateTimePicker(props);
    const {
        id,
        label,
        value,
        error,
        required,
        optional,
        disabled,
        placeholder,
        className,
        includeTime,
        isOpen,
        setIsOpen,
        triggerRef,
        popoverRef,
        isMounted,
        coords,
        errorId,
        updatePosition,
        handleClear,
    } = picker;

    const popoverContent = (
        <AnimatePresence>
            {isOpen && (
                <motion.div
                    ref={popoverRef}
                    initial={{ opacity: 0, scale: 0.97 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.97 }}
                    transition={{ duration: 0.12, ease: 'easeOut' }}
                    style={{
                        position: 'fixed',
                        top: `${coords.top}px`,
                        left: `${coords.left}px`,
                        width: `${coords.width}px`,
                        maxHeight: `${coords.maxHeight}px`,
                        zIndex: 55,
                    }}
                    role="dialog"
                    aria-modal="true"
                    aria-label="Date and time picker"
                    className="max-w-[calc(100vw-24px)] overflow-y-auto rounded-xl border border-line bg-surface p-3.5 shadow-2xl ring-1 ring-black/10 dark:ring-white/10"
                >
                    <DateTimePickerPresets picker={picker} />

                    <DateTimePickerCalendar picker={picker} />

                    

                    

                    <DateTimePickerTime picker={picker} />

                    <DateTimePickerFooter picker={picker} />
                </motion.div>
            )}
        </AnimatePresence>
    );

    return (
        <div className={cn('relative flex flex-col gap-1.5', className)}>
            {label && (
                <div className="flex items-center justify-between">
                    <label
                        htmlFor={id}
                        className="text-xs font-semibold text-ink-soft"
                    >
                        {label.replace(/\s*\((optional)\)/i, '').trim()}
                        {required && (
                            <span className="ml-0.5 text-danger">*</span>
                        )}
                    </label>
                    {(optional || /\((optional)\)/i.test(label)) && (
                        <span className="text-[11px] font-normal tracking-normal text-ink-soft lowercase">
                            (optional)
                        </span>
                    )}
                </div>
            )}

            {/* Input Trigger Button */}
            <div className="relative flex items-center">
                <button
                    id={id}
                    ref={triggerRef}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                        if (!isOpen) updatePosition();
                        setIsOpen((prev) => !prev);
                    }}
                    aria-expanded={isOpen}
                    aria-invalid={error ? 'true' : undefined}
                    aria-describedby={errorId}
                    className={cn(
                        'flex h-11 w-full items-center justify-between rounded-lg border bg-surface px-3.5 text-left text-sm font-normal transition-all focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden',
                        error
                            ? 'border-danger focus:border-danger'
                            : isOpen
                            ? 'border-line-strong ring-2 ring-focus-ring/20'
                            : 'border-line-strong hover:border-ink-soft/50',
                        disabled && 'cursor-not-allowed opacity-50 bg-surface-subtle'
                    )}
                >
                    <span
                        className={cn(
                            'truncate',
                            value ? 'text-ink font-medium' : 'text-ink-soft'
                        )}
                    >
                        {value ? formatDisplayValue(value, includeTime) : placeholder}
                    </span>
                    <div className="flex items-center gap-1.5 text-ink-soft">
                        {value && !disabled && (
                            <span
                                role="button"
                                tabIndex={0}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    handleClear();
                                }}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                        e.stopPropagation();
                                        handleClear();
                                    }
                                }}
                                className="rounded p-0.5 hover:bg-surface-subtle hover:text-ink transition-colors"
                                title="Clear date"
                            >
                                <X className="h-4 w-4" />
                            </span>
                        )}
                        <CalendarIcon className="h-4 w-4 text-brand-strong" />
                    </div>
                </button>
            </div>

            {error && (
                <p
                    id={errorId}
                    role="alert"
                    aria-live="assertive"
                    aria-atomic="true"
                    className="text-xs text-danger"
                >
                    {error}
                </p>
            )}

            {/* Portal popover to document.body to avoid parent container overflow clipping */}
            {isMounted && createPortal(popoverContent, document.body)}
        </div>
    );
}

