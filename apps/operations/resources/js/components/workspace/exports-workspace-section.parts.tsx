import { useForm } from '@inertiajs/react';
import {
    Clock,
    DownloadCloud,
    FileSpreadsheet,
    FileText,
    X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Button, Panel } from '@/components/ui';
import { DateTimePicker } from '@/components/ui/date-time-picker';
import { cn } from '@/lib/utils';
import {
    DATE_PRESETS,
    EXPORT_DATASETS,
} from './exports-workspace-section.helpers';
import type { ExportDatasetOption } from './exports-workspace-section.helpers';

export function GenerateExportCard({
    showSystemAudit,
}: {
    showSystemAudit: boolean;
}) {
    const datasets = useMemo(
        () =>
            showSystemAudit
                ? EXPORT_DATASETS
                : EXPORT_DATASETS.filter((d) => d.value !== 'system_audit'),
        [showSystemAudit],
    );

    const form = useForm({
        export_type: 'job_reports',
        format: 'pdf',
        date_from: '',
        date_to: '',
    });

    const selectedDataset =
        datasets.find((d) => d.value === form.data.export_type) ?? datasets[0];

    const selectDataset = (dataset: ExportDatasetOption) => {
        const nextFormat = dataset.formats.includes(
            form.data.format as 'pdf' | 'csv',
        )
            ? form.data.format
            : dataset.formats[0];

        form.setData((data) => ({
            ...data,
            export_type: dataset.value,
            format: nextFormat,
        }));
    };

    const submit = (e: FormEvent) => {
        e.preventDefault();
        form.post('/operations/reports/exports', {
            preserveScroll: true,
        });
    };

    return (
        <div
            data-surface-card="true"
            className="elevation-1 min-w-0 rounded-xl border border-line bg-surface p-5"
        >
            <div className="border-b border-line pb-3.5">
                <h3 className="text-base font-semibold text-ink">
                    Generate report export
                </h3>
                <p className="mt-0.5 text-xs text-ink-soft">
                    Choose a dataset, format, and optional date window.
                </p>
            </div>

            <form onSubmit={submit} className="mt-4 space-y-5" noValidate>
                <fieldset className="space-y-2">
                    <legend className="text-xs font-semibold text-ink-soft">
                        Dataset ({datasets.length})
                    </legend>
                    <div className="space-y-1.5">
                        {datasets.map((dataset) => {
                            const active =
                                form.data.export_type === dataset.value;

                            return (
                                <label
                                    key={dataset.value}
                                    className={cn(
                                        'flex cursor-pointer items-start justify-between gap-3 rounded-lg border px-3 py-2.5 transition-colors',
                                        active
                                            ? 'border-row-selected-border bg-row-selected'
                                            : 'border-line bg-surface hover:bg-surface-subtle/60',
                                    )}
                                >
                                    <span className="flex min-w-0 items-start gap-2.5">
                                        <input
                                            type="radio"
                                            name="export_type"
                                            value={dataset.value}
                                            checked={active}
                                            onChange={() =>
                                                selectDataset(dataset)
                                            }
                                            className="mt-0.5 h-4 w-4 accent-[var(--color-brand)]"
                                        />
                                        <span className="min-w-0">
                                            <span className="block text-sm font-semibold text-ink">
                                                {dataset.label}
                                            </span>
                                            <span className="mt-0.5 block text-xs text-ink-soft">
                                                {dataset.description}
                                            </span>
                                        </span>
                                    </span>
                                    <span className="shrink-0 rounded-full bg-surface-inset px-2 py-0.5 font-mono text-[10px] font-semibold text-ink-soft uppercase">
                                        {dataset.formats.join(' · ')}
                                    </span>
                                </label>
                            );
                        })}
                    </div>
                    {form.errors.export_type && (
                        <p className="text-xs font-medium text-danger">
                            {form.errors.export_type}
                        </p>
                    )}
                </fieldset>

                <fieldset className="space-y-2">
                    <legend className="text-xs font-semibold text-ink-soft">
                        Format
                    </legend>
                    <div className="grid grid-cols-2 gap-2">
                        {(
                            [
                                {
                                    value: 'pdf',
                                    label: 'PDF document',
                                    hint: 'Printable report',
                                    icon: FileText,
                                },
                                {
                                    value: 'csv',
                                    label: 'CSV spreadsheet',
                                    hint: 'Excel & raw data',
                                    icon: FileSpreadsheet,
                                },
                            ] as const
                        ).map((opt) => {
                            const allowed = selectedDataset.formats.includes(
                                opt.value,
                            );
                            const active = form.data.format === opt.value;
                            const Icon = opt.icon;

                            return (
                                <button
                                    key={opt.value}
                                    type="button"
                                    disabled={!allowed}
                                    aria-pressed={active}
                                    onClick={() =>
                                        form.setData('format', opt.value)
                                    }
                                    className={cn(
                                        'flex items-start gap-2.5 rounded-lg border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:opacity-45',
                                        active
                                            ? 'border-row-selected-border bg-row-selected text-ink'
                                            : 'border-border-control bg-surface text-ink-soft hover:bg-surface-subtle/60 hover:text-ink',
                                    )}
                                >
                                    <Icon
                                        className={cn(
                                            'mt-0.5 h-4 w-4 shrink-0',
                                            active
                                                ? 'text-brand-strong'
                                                : 'text-ink-soft',
                                        )}
                                        aria-hidden="true"
                                    />
                                    <span className="min-w-0">
                                        <span className="block text-xs font-semibold text-ink">
                                            {opt.label}
                                        </span>
                                        <span className="block text-[11px] text-ink-soft">
                                            {opt.hint}
                                        </span>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                    {form.errors.format && (
                        <p className="text-xs font-medium text-danger">
                            {form.errors.format}
                        </p>
                    )}
                </fieldset>

                <div className="space-y-2.5">
                    <div
                        className="flex flex-wrap items-center gap-1.5"
                        role="group"
                        aria-label="Date range presets"
                    >
                        {DATE_PRESETS.map((preset) => {
                            const range = preset.range();
                            const active =
                                form.data.date_from === range.from &&
                                form.data.date_to === range.to;

                            return (
                                <button
                                    key={preset.label}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() =>
                                        form.setData((data) => ({
                                            ...data,
                                            date_from: range.from,
                                            date_to: range.to,
                                        }))
                                    }
                                    className={cn(
                                        'min-h-8 rounded-full border px-2.5 text-xs font-medium transition-colors',
                                        active
                                            ? 'border-brand bg-brand-soft font-semibold text-ink'
                                            : 'border-border-control bg-surface text-ink-soft hover:bg-surface-subtle hover:text-ink',
                                    )}
                                >
                                    {preset.label}
                                </button>
                            );
                        })}
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                        <DateTimePicker
                            id="m09-export-date-from"
                            label="Date from"
                            optional
                            value={form.data.date_from}
                            includeTime={false}
                            onChange={(value) =>
                                form.setData('date_from', value)
                            }
                            error={form.errors.date_from}
                            placeholder="Start date…"
                        />
                        <DateTimePicker
                            id="m09-export-date-to"
                            label="Date to"
                            optional
                            value={form.data.date_to}
                            includeTime={false}
                            onChange={(value) => form.setData('date_to', value)}
                            error={form.errors.date_to}
                            placeholder="End date…"
                        />
                    </div>
                </div>

                <Button
                    type="submit"
                    variant="primary"
                    className="w-full"
                    disabled={form.processing}
                >
                    <DownloadCloud className="h-4 w-4" aria-hidden="true" />
                    {form.processing ? 'Queuing export…' : 'Generate export'}
                </Button>
            </form>
        </div>
    );
}

export function RequestExportForm({
    showSystemAudit,
    onDone,
}: {
    showSystemAudit: boolean;
    onDone: () => void;
}) {
    const form = useForm({
        export_type: 'job_reports',
        format: 'csv',
        date_from: '',
        date_to: '',
    });

    const submit = (e: FormEvent) => {
        e.preventDefault();
        form.post('/operations/reports/exports', {
            preserveScroll: true,
            onSuccess: () => {
                form.reset();
                onDone();
            },
        });
    };

    return (
        <Panel className="p-4 md:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3">
                <div>
                    <h4 className="text-base font-semibold text-ink">
                        New Asynchronous Data Export Request
                    </h4>
                    <p className="text-xs text-ink-soft">
                        Exports process in background jobs. Once ready, download
                        links stay active for 24 hours and export files are
                        deleted after 7 days.
                    </p>
                </div>
                <button
                    type="button"
                    onClick={onDone}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-ink-soft hover:bg-surface-subtle hover:text-ink"
                    aria-label="Close export form"
                >
                    <X className="h-4 w-4" />
                </button>
            </div>

            <form onSubmit={submit} className="mt-4 space-y-4" noValidate>
                <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                        <label className="block text-xs font-semibold text-ink">
                            Export dataset *
                        </label>
                        <select
                            value={form.data.export_type}
                            onChange={(e) =>
                                form.setData('export_type', e.target.value)
                            }
                            className="mt-1 h-11 w-full rounded-lg border border-border-control bg-surface px-3 text-sm focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring/20 focus-visible:outline-hidden lg:h-10"
                            required
                        >
                            <option value="job_reports">
                                Completion Records
                            </option>
                            <option value="dispatches">
                                Dispatch Lifecycle
                            </option>
                            <option value="fuel_logs">Fuel receipts</option>
                            <option value="weekly_fuel_consumption">
                                Weekly Fuel Consumption Summary
                            </option>
                            <option value="maintenance_logs">
                                Fleet Maintenance
                            </option>
                            <option value="location_audit">
                                Location Audit
                            </option>
                            {showSystemAudit && (
                                <option value="system_audit">
                                    System audit
                                </option>
                            )}
                            <option value="daily_accomplishment">
                                Daily Accomplishment Report (DAR)
                            </option>
                        </select>
                        {form.errors.export_type && (
                            <p className="mt-1 text-xs text-danger">
                                {form.errors.export_type}
                            </p>
                        )}
                    </div>

                    <div>
                        <label className="block text-xs font-semibold text-ink">
                            File format *
                        </label>
                        <select
                            value={form.data.format}
                            onChange={(e) =>
                                form.setData('format', e.target.value)
                            }
                            className="mt-1 h-11 w-full rounded-lg border border-border-control bg-surface px-3 text-sm focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring/20 focus-visible:outline-hidden lg:h-10"
                            required
                        >
                            <option value="csv">
                                CSV (Comma Separated Values)
                            </option>
                            <option value="pdf">
                                PDF (Printable Document)
                            </option>
                        </select>
                        {form.errors.format && (
                            <p className="mt-1 text-xs text-danger">
                                {form.errors.format}
                            </p>
                        )}
                    </div>
                </div>

                <div
                    className="flex flex-wrap items-center gap-1.5"
                    role="group"
                    aria-label="Date range presets"
                >
                    <span className="mr-1 text-xs font-semibold text-ink">
                        Date range
                    </span>
                    {DATE_PRESETS.map((preset) => {
                        const range = preset.range();
                        const active =
                            form.data.date_from === range.from &&
                            form.data.date_to === range.to;

                        return (
                            <button
                                key={preset.label}
                                type="button"
                                aria-pressed={active}
                                onClick={() =>
                                    form.setData((data) => ({
                                        ...data,
                                        date_from: range.from,
                                        date_to: range.to,
                                    }))
                                }
                                className={cn(
                                    'min-h-9 rounded-full border px-3 text-xs font-medium transition-colors',
                                    active
                                        ? 'border-brand bg-brand-soft font-semibold text-ink'
                                        : 'border-border-control text-ink-soft hover:bg-surface-subtle hover:text-ink',
                                )}
                            >
                                {preset.label}
                            </button>
                        );
                    })}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                    <DateTimePicker
                        id="export-date-from"
                        label="Date From"
                        optional
                        value={form.data.date_from}
                        includeTime={false}
                        onChange={(value) => form.setData('date_from', value)}
                        error={form.errors.date_from}
                        placeholder="Select start date…"
                    />
                    <DateTimePicker
                        id="export-date-to"
                        label="Date To"
                        optional
                        value={form.data.date_to}
                        includeTime={false}
                        onChange={(value) => form.setData('date_to', value)}
                        error={form.errors.date_to}
                        placeholder="Select end date…"
                    />
                </div>

                <div className="flex justify-end gap-3 border-t border-line pt-4">
                    <Button type="button" variant="secondary" onClick={onDone}>
                        Cancel
                    </Button>
                    <Button
                        type="submit"
                        variant="primary"
                        disabled={form.processing}
                    >
                        {form.processing
                            ? 'Queuing Export…'
                            : 'Generate export'}
                    </Button>
                </div>
            </form>
        </Panel>
    );
}

export function ExpiryCountdown({
    expiresAt,
    isExpired,
}: {
    expiresAt: string | null;
    isExpired: boolean;
}) {
    const [remainingSec, setRemainingSec] = useState<number | null>(() => {
        if (!expiresAt) {
            return null;
        }

        const diff = Math.floor(
            (new Date(expiresAt).getTime() - Date.now()) / 1000,
        );

        return Math.max(0, diff);
    });

    useEffect(() => {
        if (remainingSec === null || remainingSec <= 0) {
            return;
        }

        const interval = window.setInterval(() => {
            setRemainingSec((prev) =>
                prev !== null ? Math.max(0, prev - 1) : null,
            );
        }, 1000);

        return () => window.clearInterval(interval);
    }, [remainingSec]);

    if (!expiresAt) {
        return <span className="text-ink-soft">24h upon completion</span>;
    }

    if (isExpired || (remainingSec !== null && remainingSec <= 0)) {
        return (
            <span className="inline-flex items-center gap-1 font-medium text-danger">
                <Clock className="h-3 w-3" />
                Expired
            </span>
        );
    }

    const remainingHours = Math.floor((remainingSec ?? 0) / 3600);
    const remainingMins = Math.floor(((remainingSec ?? 0) % 3600) / 60);

    return (
        <span
            className="inline-flex items-center gap-1 font-medium text-ink-soft"
            title={`Exact Expiry: ${new Date(expiresAt).toLocaleString()}`}
        >
            <Clock className="h-3 w-3 text-warning-strong" />
            {remainingHours > 0
                ? `${remainingHours}h ${remainingMins}m left`
                : `${remainingMins}m left`}
        </span>
    );
}
