import { AlertCircle } from 'lucide-react';
import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface OtpCodeInputProps {
    id?: string;
    name?: string;
    label?: string;
    hint?: ReactNode;
    value: string;
    onChange: (digits: string) => void;
    error?: string;
    busy?: boolean;
    expired?: boolean;
    disabled?: boolean;
    autoFocus?: boolean;
    placeholder?: string;
    className?: string;
}

const DIGIT_SLOTS = [0, 1, 2, 3, 4, 5] as const;

/**
 * Single real `<input inputMode="numeric" autoComplete="one-time-code" maxLength={6}>`
 * overlaid across 6 decorative digit boxes so browser autofill, paste, and screen
 * readers work natively without multi-input focus bugs (`sms-otp-form`).
 */
export function OtpCodeInput({
    id,
    name = 'code',
    label = 'Sign-in code',
    hint,
    value,
    onChange,
    error,
    busy = false,
    expired = false,
    disabled = false,
    autoFocus = false,
    placeholder = '000000',
    className,
}: OtpCodeInputProps) {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const hintId = `${inputId}-hint`;
    const errorId = `${inputId}-error`;
    const [focused, setFocused] = useState(false);

    const normalized = value.replace(/\D/g, '').slice(0, 6);
    const activeIndex = Math.min(normalized.length, DIGIT_SLOTS.length - 1);
    const describedBy = [hint ? hintId : null, error ? errorId : null]
        .filter(Boolean)
        .join(' ');

    return (
        <div className={cn('space-y-2', className)}>
            <label
                htmlFor={inputId}
                className="block text-sm font-semibold text-ink"
            >
                {label}
            </label>

            {hint && (
                <p id={hintId} className="text-sm leading-6 text-ink-soft">
                    {hint}
                </p>
            )}

            <div className="relative">
                <div
                    aria-hidden="true"
                    className="grid grid-cols-6 gap-1.5 min-[360px]:gap-2"
                >
                    {DIGIT_SLOTS.map((slotIndex) => {
                        const digit = normalized[slotIndex] ?? '';
                        const isActive =
                            focused &&
                            !disabled &&
                            !busy &&
                            !expired &&
                            slotIndex === activeIndex;

                        return (
                            <span
                                key={slotIndex}
                                data-otp-box="true"
                                data-filled={digit ? 'true' : 'false'}
                                className={cn(
                                    'flex h-[3.5rem] items-center justify-center rounded-lg border font-mono text-2xl font-semibold transition-colors tabular-nums select-none sm:h-[3.875rem] sm:text-[1.625rem]',
                                    error
                                        ? 'border-danger bg-danger-soft/30 text-ink'
                                        : busy
                                          ? 'border-line bg-surface-subtle text-ink-soft'
                                          : expired
                                            ? 'border-line bg-surface-subtle text-ink-soft opacity-70'
                                            : digit
                                              ? 'border-ink bg-surface text-ink'
                                              : 'border-border-control bg-surface text-ink',
                                    isActive &&
                                        'border-focus-ring ring-2 ring-focus-ring ring-offset-1 ring-offset-surface',
                                )}
                            >
                                {digit ||
                                    (isActive && (
                                        <span className="h-6 w-0.5 rounded-full bg-focus-ring motion-safe:animate-pulse" />
                                    ))}
                            </span>
                        );
                    })}
                </div>

                <input
                    id={inputId}
                    name={name}
                    type="text"
                    inputMode="numeric"
                    pattern="\d{6}"
                    maxLength={6}
                    autoComplete="one-time-code"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="done"
                    autoFocus={autoFocus}
                    disabled={disabled || busy || expired}
                    value={normalized}
                    placeholder={placeholder}
                    aria-invalid={Boolean(error)}
                    aria-busy={busy || undefined}
                    aria-describedby={describedBy || undefined}
                    onFocus={() => setFocused(true)}
                    onBlur={() => setFocused(false)}
                    onChange={(event) => {
                        onChange(
                            event.target.value.replace(/\D/g, '').slice(0, 6),
                        );
                    }}
                    className="absolute inset-0 h-full w-full cursor-text rounded-lg border-0 bg-transparent text-transparent caret-transparent selection:bg-transparent placeholder:text-transparent focus:outline-none disabled:cursor-wait"
                />
            </div>

            {error && (
                <span
                    id={errorId}
                    role="alert"
                    className="mt-1.5 flex items-start gap-1.5 text-sm font-medium text-danger-strong"
                >
                    <AlertCircle
                        className="mt-0.5 h-4 w-4 shrink-0"
                        aria-hidden="true"
                    />
                    <span>{error}</span>
                </span>
            )}
        </div>
    );
}
