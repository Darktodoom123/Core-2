import { CheckCircle2, FileDown, X } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { EXPORT_RETENTION_NOTE, REVERSED_DAYS_MESSAGE } from '@/lib/export-copy';
import { cn } from '@/lib/utils';
import { Button } from './button';
import { FormField, Input } from './form';
import { FormErrorSummary, useFormErrorFocus } from './form-error-summary';
import type { FormErrorItem } from './form-error-summary';
import { Modal } from './modal';

export interface ExportDatasetOption {
    value: string;
    label: string;
    detail?: string;
}

export interface ExportFormatOption {
    value: 'csv' | 'pdf';
    label: string;
}

export interface ExportDialogProps {
    open: boolean;
    onClose: () => void;
    title: ReactNode;
    description?: ReactNode;
    datasets?: ExportDatasetOption[];
    selectedDataset?: string;
    onDatasetChange?: (dataset: string) => void;
    /** A select suits a long list of datasets. */
    datasetControl?: 'radio' | 'select';
    /** The chosen export cannot be made; `helperText` says why. */
    submitDisabled?: boolean;
    formats?: ExportFormatOption[];
    selectedFormat: 'csv' | 'pdf';
    onFormatChange: (format: 'csv' | 'pdf') => void;
    dateFrom: string;
    dateTo: string;
    onDateFromChange: (value: string) => void;
    onDateToChange: (value: string) => void;
    requireDateRange?: boolean;
    dateFromLabel?: string;
    dateToLabel?: string;
    dateFromAriaLabel?: string;
    dateToAriaLabel?: string;
    prefilledFilters?: string[];
    summaryTitle?: string;
    summaryItems?: string[];
    helperText?: ReactNode;
    /** Said first, above the form. */
    notice?: ReactNode;
    retentionNote?: string;
    submitLabel?: string;
    busyLabel?: string;
    cancelLabel?: string;
    cancelAutoFocus?: boolean;
    processing?: boolean;
    rateLimitSeconds?: number;
    errors?: Record<string, string | undefined>;
    onSubmit: () => void;
    hasActiveSos?: boolean;
    onSkipToSos?: () => void;
    className?: string;
}

const DEFAULT_FORMATS: ExportFormatOption[] = [
    { value: 'csv', label: 'CSV' },
    { value: 'pdf', label: 'PDF' },
];

/**
 * Shared F32 Class A Export dialog used across Fleet/Fuel, Records, and Audit.
 */
export function ExportDialog({
    open,
    onClose,
    title,
    description,
    datasets,
    selectedDataset,
    onDatasetChange,
    datasetControl = 'radio',
    submitDisabled = false,
    formats = DEFAULT_FORMATS,
    selectedFormat,
    onFormatChange,
    dateFrom,
    dateTo,
    onDateFromChange,
    onDateToChange,
    requireDateRange = false,
    dateFromLabel = 'From',
    dateToLabel = 'To',
    dateFromAriaLabel,
    dateToAriaLabel,
    prefilledFilters = [],
    summaryTitle,
    summaryItems = [],
    helperText,
    notice,
    retentionNote = EXPORT_RETENTION_NOTE,
    submitLabel = 'Queue export',
    busyLabel = 'Queuing export…',
    cancelLabel = 'Cancel',
    cancelAutoFocus = false,
    processing = false,
    rateLimitSeconds = 0,
    errors = {},
    onSubmit,
    hasActiveSos,
    onSkipToSos,
    className,
}: ExportDialogProps) {
    const [clientErrors, setClientErrors] = useState<{
        date_from?: string;
        date_to?: string;
    }>({});
    const [submitAttempt, setSubmitAttempt] = useState(0);

    const formId = useId();
    const dateFromId = `${formId}-date-from`;
    const dateFromErrorId = `${formId}-date-from-error`;
    const dateToId = `${formId}-date-to`;
    const dateToErrorId = `${formId}-date-to-error`;
    const rateLimitReasonId = `${formId}-rate-limit-reason`;
    const summaryRef = useRef<HTMLDivElement>(null);

    const effectiveDateFromError = errors.date_from ?? clientErrors.date_from;
    // Reversed days are said as soon as they are chosen, not only on submit.
    const isReversed = Boolean(dateFrom && dateTo && dateTo < dateFrom);
    const effectiveDateToError = isReversed
        ? REVERSED_DAYS_MESSAGE
        : (errors.date_to ?? clientErrors.date_to);
    const generalError = errors.export_type ?? errors.format;

    const formErrors: FormErrorItem[] = [];
    if (generalError) {
        formErrors.push({
            fieldId: `${formId}-format-csv`,
            label: 'Export scope',
            message: generalError,
        });
    }
    if (effectiveDateFromError) {
        formErrors.push({
            fieldId: dateFromId,
            label: dateFromLabel,
            message: effectiveDateFromError,
        });
    }
    if (effectiveDateToError) {
        formErrors.push({
            fieldId: dateToId,
            label: dateToLabel,
            message: effectiveDateToError,
        });
    }

    useFormErrorFocus(formErrors, summaryRef, submitAttempt);

    const isRateLimited = rateLimitSeconds > 0;

    const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (processing || isRateLimited || submitDisabled) {
            return;
        }

        const nextClientErrors: { date_from?: string; date_to?: string } = {};

        if (requireDateRange) {
            if (!dateFrom) {
                nextClientErrors.date_from = 'Choose a start date.';
            }
            if (!dateTo) {
                nextClientErrors.date_to = 'Choose an end date.';
            }
        }

        setClientErrors(nextClientErrors);

        if (isReversed || Object.keys(nextClientErrors).length > 0) {
            setSubmitAttempt((count) => count + 1);

            return;
        }

        onSubmit();
    };

    const resolvedSubmitLabel = isRateLimited
        ? `Wait ${rateLimitSeconds} s`
        : processing
          ? busyLabel
          : submitLabel;

    return (
        <Modal
            open={open}
            onClose={processing ? () => undefined : onClose}
            size="sm"
            title={title}
            description={description}
            closeOnEscape={!processing}
            closeOnBackdrop={!processing}
            hasActiveSos={hasActiveSos}
            onSkipToSos={onSkipToSos}
            contentClassName="overscroll-contain"
            className={className}
            footer={
                <div className="flex w-full flex-wrap items-center justify-end gap-2">
                    {isRateLimited && (
                        <p
                            id={rateLimitReasonId}
                            className="mr-auto text-xs text-ink-soft"
                        >
                            Export limit reached. Wait {rateLimitSeconds} s
                            before starting another export.
                        </p>
                    )}
                    <Button
                        variant="secondary"
                        autoFocus={cancelAutoFocus}
                        disabled={processing}
                        onClick={onClose}
                    >
                        {cancelLabel}
                    </Button>
                    <Button
                        type="submit"
                        form={formId}
                        variant="primary"
                        locked={isRateLimited}
                        aria-describedby={
                            isRateLimited ? rateLimitReasonId : undefined
                        }
                        disabled={processing || submitDisabled}
                    >
                        {resolvedSubmitLabel}
                    </Button>
                </div>
            }
        >
            <form
                id={formId}
                onSubmit={handleSubmit}
                noValidate
                className="space-y-4"
            >
                {notice}

                <FormErrorSummary errors={formErrors} summaryRef={summaryRef} />

                {generalError && formErrors.length < 2 && (
                    <div
                        role="alert"
                        className="rounded-lg border border-danger/40 bg-danger-soft/60 px-3 py-2 text-xs font-medium text-danger-strong"
                    >
                        {generalError}
                    </div>
                )}

                {datasets && onDatasetChange && datasetControl === 'select' && (
                    <FormField label="Report" htmlFor={`${formId}-dataset`}>
                        <select
                            id={`${formId}-dataset`}
                            name="export_type"
                            value={selectedDataset}
                            onChange={(event) =>
                                onDatasetChange(event.target.value)
                            }
                            className="min-h-11 w-full rounded-md border border-line-strong bg-surface px-2.5 text-sm text-ink focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring/20 focus-visible:outline-hidden"
                        >
                            {datasets.map((option) => (
                                <option key={option.value} value={option.value}>
                                    {option.label}
                                </option>
                            ))}
                        </select>
                        <p className="mt-1 text-xs text-ink-soft">
                            {
                                datasets.find(
                                    (option) => option.value === selectedDataset,
                                )?.detail
                            }
                        </p>
                    </FormField>
                )}

                {datasets && datasets.length > 0 && onDatasetChange && datasetControl === 'radio' && (
                    <fieldset className="space-y-2">
                        <legend className="text-xs font-semibold text-ink">
                            Dataset
                        </legend>
                        <div className="grid gap-2">
                            {datasets.map((option) => (
                                <label
                                    key={option.value}
                                    className={cn(
                                        'flex min-h-11 cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 text-sm',
                                        selectedDataset === option.value
                                            ? 'border-ink bg-surface-subtle text-ink'
                                            : 'border-line text-ink-soft hover:text-ink',
                                    )}
                                >
                                    <input
                                        type="radio"
                                        name="export_type"
                                        value={option.value}
                                        checked={
                                            selectedDataset === option.value
                                        }
                                        onChange={() =>
                                            onDatasetChange(option.value)
                                        }
                                        className="mt-0.5 accent-ink"
                                    />
                                    <span className="min-w-0">
                                        <span className="block font-medium text-ink">
                                            {option.label}
                                        </span>
                                        {option.detail && (
                                            <span className="block text-xs text-ink-soft">
                                                {option.detail}
                                            </span>
                                        )}
                                    </span>
                                </label>
                            ))}
                        </div>
                    </fieldset>
                )}

                <fieldset className="space-y-2">
                    <legend className="text-xs font-semibold text-ink">
                        Format
                    </legend>
                    <div className="grid grid-cols-2 gap-2">
                        {formats.map((option) => (
                            <label
                                key={option.value}
                                className={cn(
                                    'flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm',
                                    selectedFormat === option.value
                                        ? 'border-ink bg-surface-subtle font-semibold text-ink'
                                        : 'border-line text-ink-soft hover:text-ink',
                                )}
                            >
                                <input
                                    id={`${formId}-format-${option.value}`}
                                    type="radio"
                                    name="format"
                                    value={option.value}
                                    checked={selectedFormat === option.value}
                                    onChange={() =>
                                        onFormatChange(option.value)
                                    }
                                    className="accent-ink"
                                />
                                {option.label}
                            </label>
                        ))}
                    </div>
                </fieldset>

                <div className="grid grid-cols-2 gap-3">
                    <FormField
                        label={dateFromLabel}
                        htmlFor={dateFromId}
                        required={requireDateRange}
                        error={effectiveDateFromError}
                        errorId={
                            effectiveDateFromError ? dateFromErrorId : undefined
                        }
                    >
                        <Input
                            id={dateFromId}
                            type="date"
                            name="date_from"
                            aria-label={dateFromAriaLabel}
                            value={dateFrom}
                            error={effectiveDateFromError}
                            aria-describedby={
                                effectiveDateFromError
                                    ? dateFromErrorId
                                    : undefined
                            }
                            onChange={(event) => {
                                const next = event.target.value;
                                onDateFromChange(next);
                                if (clientErrors.date_from && next) {
                                    setClientErrors((prev) => ({
                                        ...prev,
                                        date_from: undefined,
                                    }));
                                }
                            }}
                        />
                    </FormField>

                    <FormField
                        label={dateToLabel}
                        htmlFor={dateToId}
                        required={requireDateRange}
                        error={effectiveDateToError}
                        errorId={
                            effectiveDateToError ? dateToErrorId : undefined
                        }
                    >
                        <Input
                            id={dateToId}
                            type="date"
                            name="date_to"
                            aria-label={dateToAriaLabel}
                            value={dateTo}
                            min={dateFrom || undefined}
                            error={effectiveDateToError}
                            aria-describedby={
                                effectiveDateToError ? dateToErrorId : undefined
                            }
                            onChange={(event) => {
                                const next = event.target.value;
                                onDateToChange(next);
                                if (
                                    clientErrors.date_to &&
                                    next &&
                                    (!dateFrom || next >= dateFrom)
                                ) {
                                    setClientErrors((prev) => ({
                                        ...prev,
                                        date_to: undefined,
                                    }));
                                }
                            }}
                        />
                    </FormField>
                </div>

                {prefilledFilters.length > 0 && (
                    <div className="space-y-1.5">
                        <p className="text-xs font-semibold text-ink">
                            Active filters
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                            {prefilledFilters.map((chip) => (
                                <span
                                    key={chip}
                                    className="inline-flex min-h-6 items-center rounded-full bg-pill-neutral px-2.5 py-0.5 text-xs font-medium text-ink-soft"
                                >
                                    {chip}
                                </span>
                            ))}
                        </div>
                    </div>
                )}

                {summaryItems.length > 0 && (
                    <div className="space-y-1 rounded-lg border border-line bg-surface-subtle/60 px-3 py-2.5 text-xs text-ink">
                        {summaryTitle && (
                            <p className="font-semibold text-ink-soft">
                                {summaryTitle}
                            </p>
                        )}
                        <ul className="list-disc space-y-0.5 pl-4 text-ink">
                            {summaryItems.map((item) => (
                                <li key={item}>{item}</li>
                            ))}
                        </ul>
                    </div>
                )}

                {helperText && (
                    <p className="text-xs leading-5 text-ink-soft">
                        {helperText}
                    </p>
                )}

                {retentionNote && (
                    <p className="flex items-center gap-1.5 text-xs text-ink-soft">
                        <FileDown
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                        />
                        <span>{retentionNote}</span>
                    </p>
                )}
            </form>
        </Modal>
    );
}

export interface ExportQueuedBannerProps {
    visible?: boolean;
    title?: string;
    message?: string;
    recentExportsHref?: string;
    recentExportsLabel?: string;
    onOpenRecentExports?: () => void;
    onDismiss?: () => void;
    className?: string;
}

/**
 * X4 inline confirmation banner shown on the originating page after an export is queued.
 */
export function ExportQueuedBanner({
    visible = true,
    title = 'Export queued',
    message = 'It appears in Notifications and Recent exports.',
    recentExportsHref = '/?view=reports',
    recentExportsLabel = 'Recent exports',
    onOpenRecentExports,
    onDismiss,
    className,
}: ExportQueuedBannerProps) {
    if (!visible) {
        return null;
    }

    return (
        <div
            role="status"
            aria-live="polite"
            className={cn(
                'flex items-start gap-3 rounded-lg border border-success-strong/20 bg-success-soft p-3 text-sm text-success-strong',
                className,
            )}
        >
            <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
                <p className="font-semibold">{title}</p>
                <p className="mt-0.5 leading-5 opacity-90">
                    {message}{' '}
                    {onOpenRecentExports ? (
                        <button
                            type="button"
                            onClick={onOpenRecentExports}
                            className="font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        >
                            {recentExportsLabel}
                        </button>
                    ) : (
                        recentExportsHref && (
                            <a
                                href={recentExportsHref}
                                className="font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                            >
                                {recentExportsLabel}
                            </a>
                        )
                    )}
                </p>
            </div>
            {onDismiss && (
                <Button
                    variant="quiet"
                    size="iconSm"
                    aria-label="Dismiss export notice"
                    onClick={onDismiss}
                    className="-my-1 -mr-1 shrink-0 text-success-strong hover:bg-surface/40 hover:text-success-strong"
                >
                    <X className="h-4 w-4" aria-hidden="true" />
                </Button>
            )}
        </div>
    );
}
