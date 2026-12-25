import { Check, TriangleAlert } from 'lucide-react';
import type { InputHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';
import { V3_FIELD } from './direct-dispatch-constants';
import { DIRECT_DISPATCH_FIELD_IDS } from './use-direct-dispatch-form';

export function SectionHeading({
    id,
    step,
    title,
    description,
}: {
    id: string;
    step?: number;
    title: string;
    description: string;
}) {
    return (
        <div className="flex min-w-0 items-start gap-2.5">
            {step !== undefined && (
                <span
                    className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ink text-[11px] font-semibold text-surface tabular-nums"
                    aria-hidden="true"
                >
                    {step}
                </span>
            )}
            <div className="min-w-0">
                <h2 id={id} className="text-sm font-semibold text-ink">
                    {title}
                </h2>
                <p className="mt-1 max-w-2xl text-xs leading-5 text-ink-soft">
                    {description}
                </p>
            </div>
        </div>
    );
}

export function InputField({
    id,
    label,
    value,
    error,
    onChange,
    className,
    required,
    ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> & {
    id: string;
    label: string;
    value: string;
    error?: string;
    onChange: (value: string) => void;
    required?: boolean;
}) {
    const errorId = `${id}-error`;

    return (
        <label
            className={cn(
                'block min-w-0 text-[13px] font-semibold text-ink',
                className,
            )}
        >
            {label}
            {required && <span className="ml-1">*</span>}
            <input
                id={id}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                aria-invalid={error ? 'true' : undefined}
                aria-describedby={error ? errorId : undefined}
                className={cn(
                    V3_FIELD,
                    'font-normal',
                    error && 'border-danger',
                )}
                required={required}
                {...props}
            />
            <FieldError id={errorId} error={error} />
        </label>
    );
}

export function TextAreaField({
    id,
    label,
    value,
    error,
    onChange,
    hint,
    className,
    ...props
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange'> & {
    id: string;
    label: string;
    value: string;
    error?: string;
    onChange: (value: string) => void;
    hint?: string;
    className?: string;
}) {
    const errorId = `${id}-error`;
    const hintId = `${id}-hint`;

    return (
        <label
            className={cn('min-w-0 text-sm font-medium text-ink', className)}
        >
            {label}
            {hint && (
                <span
                    id={hintId}
                    className="ml-2 text-xs font-normal text-ink-soft"
                >
                    {hint}
                </span>
            )}
            <textarea
                id={id}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                rows={4}
                aria-invalid={error ? 'true' : undefined}
                aria-describedby={
                    [hint ? hintId : null, error ? errorId : null]
                        .filter(Boolean)
                        .join(' ') || undefined
                }
                className={cn(
                    'mt-1 w-full resize-y rounded-lg border bg-surface px-3 py-2 text-sm transition-colors focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden',
                    error
                        ? 'border-danger'
                        : 'border-line-strong hover:border-ink-soft',
                )}
                {...props}
            />
            <FieldError id={errorId} error={error} />
        </label>
    );
}

export function RequirementCheckbox({
    id,
    label,
    checked,
    onChange,
    className,
}: {
    id: string;
    label: string;
    checked: boolean;
    onChange: () => void;
    className?: string;
}) {
    return (
        <label
            className={cn(
                'group flex min-h-[52px] min-w-0 cursor-pointer items-center gap-3 rounded-xl border p-3 text-left text-xs transition-colors focus-within:border-focus-ring focus-within:ring-2 focus-within:ring-focus-ring focus-within:ring-offset-2',
                checked
                    ? 'border-brand-strong bg-brand-soft/80 text-ink shadow-xs'
                    : 'border-line bg-surface text-ink-soft hover:border-line-strong hover:bg-surface-subtle',
                className,
            )}
        >
            <input
                id={id}
                type="checkbox"
                checked={checked}
                onChange={onChange}
                className="sr-only"
                aria-label={label}
                aria-checked={checked}
            />
            <span
                className={cn(
                    'flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors',
                    checked
                        ? 'border-brand-strong bg-brand-strong text-white dark:text-brand-contrast'
                        : 'border-line-strong bg-surface group-hover:border-brand-strong/60',
                )}
                aria-hidden="true"
            >
                {checked && (
                    <Check
                        className="h-3.5 w-3.5 stroke-[2.75]"
                        aria-hidden="true"
                    />
                )}
            </span>
            <span className="min-w-0 flex-1 leading-snug break-words text-ink">
                {label}
            </span>
        </label>
    );
}

/** v3 F02: what to fix, each line jumping to its field. */
export function ErrorSummary({ errors }: { errors: Array<[string, string]> }) {
    const focusField = (key: string) => {
        const field = key.split('.')[0];
        const id =
            DIRECT_DISPATCH_FIELD_IDS[field] ?? DIRECT_DISPATCH_FIELD_IDS[key];
        const element = id ? document.getElementById(id) : null;

        if (element instanceof HTMLElement) {
            element.focus();
        }
    };

    return (
        <div
            aria-labelledby="direct-dispatch-error-summary"
            className="flex gap-3 rounded-xl bg-danger-soft px-4 pt-3.5 pb-4 shadow-[inset_0_0_0_2px_var(--color-danger)]"
        >
            <TriangleAlert
                className="mt-0.5 h-4 w-4 shrink-0 text-danger"
                aria-hidden="true"
            />
            <div className="min-w-0">
                <p
                    id="direct-dispatch-error-summary"
                    className="text-sm font-bold text-danger"
                >
                    There is a problem — fix {errors.length}{' '}
                    {errors.length === 1 ? 'field' : 'fields'} before saving
                </p>
                <ul className="mt-2.5 space-y-2">
                    {errors.map(([key, message]) => (
                        <li key={key}>
                            <button
                                type="button"
                                onClick={() => focusField(key)}
                                className="text-left text-[13px] font-semibold text-danger underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                            >
                                • {message}
                            </button>
                        </li>
                    ))}
                </ul>
            </div>
        </div>
    );
}

export function FieldError({ id, error }: { id: string; error?: string }) {
    if (!error) {
        return null;
    }

    return (
        <span
            id={id}
            role="alert"
            aria-live="assertive"
            aria-atomic="true"
            className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-danger"
        >
            <TriangleAlert
                className="h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
            />
            {error}
        </span>
    );
}
