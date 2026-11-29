import { AlertCircle } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import type { RefObject } from 'react';
import { cn } from '@/lib/utils';

export interface FormErrorItem {
    fieldId: string;
    label?: string;
    message: string;
}

/**
 * X5 rule: focus the summary box when 2+ errors exist; focus the single
 * invalid field directly when there is only 1 error.
 */
export function focusFormValidationErrors(
    errors: FormErrorItem[],
    summaryEl: HTMLElement | null,
): void {
    if (errors.length >= 2 && summaryEl) {
        summaryEl.focus({ preventScroll: false });

        return;
    }

    if (errors.length === 1 && typeof document !== 'undefined') {
        document.getElementById(errors[0].fieldId)?.focus();
    }
}

/**
 * Moves focus once per failed submit attempt without stealing focus while typing.
 */
export function useFormErrorFocus(
    errors: FormErrorItem[],
    summaryRef: RefObject<HTMLElement | null>,
    attempt: number,
): void {
    const lastAttemptRef = useRef(0);

    useEffect(() => {
        if (
            attempt > 0 &&
            attempt !== lastAttemptRef.current &&
            errors.length > 0
        ) {
            lastAttemptRef.current = attempt;
            focusFormValidationErrors(errors, summaryRef.current);
        } else if (attempt === 0) {
            lastAttemptRef.current = 0;
        }
    }, [attempt, errors, summaryRef]);
}

export function FormErrorSummary({
    errors,
    title,
    summaryRef,
    className,
}: {
    errors: FormErrorItem[];
    title?: string;
    summaryRef?: RefObject<HTMLDivElement | null>;
    className?: string;
}) {
    const headingId = useId();

    if (errors.length < 2) {
        return null;
    }

    const heading =
        title ?? `Fix ${errors.length} problems before continuing`;

    return (
        <div
            ref={summaryRef}
            tabIndex={-1}
            role="alert"
            aria-labelledby={headingId}
            className={cn(
                'rounded-lg border border-danger/40 bg-danger-soft p-3.5 text-sm text-danger-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                className,
            )}
        >
            <div className="flex items-start gap-2.5">
                <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                />
                <div className="min-w-0 flex-1 space-y-2">
                    <p id={headingId} className="font-semibold">
                        {heading}
                    </p>
                    <ul className="list-disc space-y-1 pl-4 text-xs leading-5">
                        {errors.map((err) => (
                            <li key={`${err.fieldId}:${err.message}`}>
                                <a
                                    href={`#${err.fieldId}`}
                                    onClick={(event) => {
                                        event.preventDefault();
                                        document
                                            .getElementById(err.fieldId)
                                            ?.focus();
                                    }}
                                    className="underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                >
                                    {err.label
                                        ? `${err.label}: ${err.message}`
                                        : err.message}
                                </a>
                            </li>
                        ))}
                    </ul>
                </div>
            </div>
        </div>
    );
}
