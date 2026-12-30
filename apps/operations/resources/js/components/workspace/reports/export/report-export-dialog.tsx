import { router } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ExportDialog } from '@/components/ui/export-dialog';
import type { ExportFormatOption } from '@/components/ui/export-dialog';
import { EXPORT_DATASETS } from '@/components/workspace/exports-workspace-section.helpers';
import { silenceFlash } from '@/components/workspace/success-toast';
import {
    discardDrafts,
    useHasKeptDraft,
    useKeptDraft,
} from '@/hooks/use-kept-draft';
import type {
    ReportExportViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';
import { periodLabel } from '../report-period';
import { ExportReadyDialog } from './export-ready-dialog';
import { useExportEstimate } from './use-export-estimate';

type ExportFormat = 'csv' | 'pdf';

/** What the open report asks for; filters belong to its dataset only. */
export interface ReportExportPreset {
    dataset: string;
    from: string;
    to: string;
    filters?: Record<string, string>;
    /** The filters in words. */
    filterLabels?: string[];
    /** Datasets offered together by one screen; the filters belong to all of them. */
    offer?: string[];
}

export interface ReportExportDialogProps {
    onClose: () => void;
    preset: ReportExportPreset;
    /** Which datasets to offer; without it only the preset one. */
    capabilities?: WorkspaceCapabilities;
    /** The files list, to offer the download as soon as it is ready. */
    exports?: ReportExportViewModel[];
    title?: string;
    description?: string;
    helperText?: ReactNode;
    cancelAutoFocus?: boolean;
    /** For people without a Reports page: where the files are listed instead. */
    filesList?: string;
    dateFromAriaLabel?: string;
    dateToAriaLabel?: string;
    /** Given when the page shows the request itself; the dialog then closes. */
    onQueued?: (format: ExportFormat) => void;
}

const FORMAT_LABELS: Record<ExportFormat, string> = {
    csv: 'Spreadsheet (CSV)',
    pdf: 'Document (PDF)',
};

/** What was changed in the form, kept while the screen is away (for an SOS). */
interface ExportDraft {
    dataset: string;
    from: string;
    to: string;
}

const draftKey = (dataset: string) => `report-export:${dataset}:`;

/** Kept apart from the draft: the chosen format stays for the next file. */
const FORMAT_KEY = 'export-format';

/** Says beside the Export button that a form was left half done. */
export function ExportDraftNote({ dataset }: { dataset: string }) {
    const hasDraft = useHasKeptDraft(draftKey(dataset));

    if (!hasDraft) {
        return null;
    }

    return (
        <p
            role="status"
            className="rounded-md bg-info-soft px-3 py-2 text-xs text-info"
        >
            Your unfinished export is kept. Open it again to go on.
        </p>
    );
}

function daysInWords(from: string, to: string): string {
    if (from && to) {
        return periodLabel(from, to);
    }

    if (from) {
        return `from ${periodLabel(from, from)}`;
    }

    return to ? `up to ${periodLabel(to, to)}` : 'all dates';
}

function offered(
    preset: ReportExportPreset,
    capabilities: WorkspaceCapabilities | undefined,
) {
    if (preset.offer) {
        return preset.offer.flatMap((value) =>
            EXPORT_DATASETS.filter((dataset) => dataset.value === value),
        );
    }

    return EXPORT_DATASETS.filter((dataset) =>
        capabilities
            ? !dataset.requires || Boolean(capabilities[dataset.requires])
            : dataset.value === preset.dataset,
    );
}

/** The one export form: every screen opens it with its report and days. */
export function ReportExportDialog({
    onClose,
    preset,
    capabilities,
    exports = [],
    title = 'Export report',
    description,
    helperText,
    cancelAutoFocus,
    filesList,
    dateFromAriaLabel,
    dateToAriaLabel,
    onQueued,
}: ReportExportDialogProps) {
    const datasets = offered(preset, capabilities);
    const [draft, keepDraft] = useKeptDraft<ExportDraft | null>(
        draftKey(preset.dataset),
        null,
    );
    const [isRestored] = useState(draft !== null);
    const [preferred, setPreferred] = useKeptDraft<ExportFormat>(
        FORMAT_KEY,
        'csv',
    );
    const chosen = draft?.dataset ?? preset.dataset;
    const from = draft?.from ?? preset.from;
    const to = draft?.to ?? preset.to;
    const change = (next: Partial<ExportDraft>) =>
        keepDraft({ dataset: chosen, from, to, ...next });
    // Kept days open as they were left. The screen's days replace them only when
    // they move while the form is open.
    const screenDays = `${preset.from}|${preset.to}`;
    const openedOn = useRef(screenDays);

    useEffect(() => {
        if (openedOn.current !== screenDays) {
            openedOn.current = screenDays;

            if (draft) {
                change({ from: preset.from, to: preset.to });
            }
        }
    });
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [sending, setSending] = useState(false);
    const [asked, setAsked] = useState<{
        exportId: string | null;
        subject: string;
    } | null>(null);
    const forget = () => discardDrafts(draftKey(preset.dataset));
    /** Closed by the person, so nothing is left to come back to. */
    const close = () => {
        forget();
        onClose();
    };

    const dataset =
        datasets.find((item) => item.value === chosen) ?? datasets[0];
    const format =
        dataset && dataset.formats.includes(preferred)
            ? preferred
            : (dataset?.formats[0] ?? 'csv');
    const filtered =
        dataset !== undefined &&
        (preset.offer ?? [preset.dataset]).includes(dataset.value);
    const filters = filtered ? preset.filters : {};
    const days = {
        ...(from ? { date_from: from } : {}),
        ...(to ? { date_to: to } : {}),
    };
    const daysUsable =
        (!from || !to || to >= from) &&
        (!dataset?.needsDays || Boolean(from && to));
    const { checking, estimate, problem, forbidden } = useExportEstimate(
        dataset && daysUsable && !asked
            ? `/operations/reports/exports/estimate?${new URLSearchParams({ export_type: dataset.value, ...days, ...filters })}`
            : null,
    );
    const tooLarge = estimate?.message[format] ?? null;
    const size = checking
        ? 'Checking the size…'
        : (problem ??
          tooLarge ??
          (estimate?.rows === 0
              ? 'Nothing matches these choices, so the file would be empty.'
              : estimate?.rows != null
                ? `${estimate.rows.toLocaleString('en-PH')} ${estimate.rows === 1 ? 'row' : 'rows'}.`
                : null));

    if (!dataset) {
        return null;
    }

    if (asked) {
        return (
            <ExportReadyDialog
                exportId={asked.exportId}
                exports={exports}
                subject={asked.subject}
                filesList={filesList}
                onClose={onClose}
            />
        );
    }

    const submit = () => {
        router.post(
            '/operations/reports/exports',
            { export_type: dataset.value, format, ...days, ...filters },
            {
                preserveScroll: true,
                preserveState: true,
                // A full reload would swap the screen for its loading state and drop this form.
                only: ['reportExports', 'flash', 'sos_strip'],
                onStart: () => {
                    setSending(true);
                    setErrors({});
                },
                onError: (next) => setErrors(next as Record<string, string>),
                onSuccess: ({ props }) => {
                    forget();

                    if (onQueued) {
                        onQueued(format);
                        onClose();
                    } else {
                        // The next dialog says it; a toast would say it twice.
                        if (props.flash) {
                            silenceFlash(props.flash);
                        }

                        setAsked({
                            exportId: props.flash?.report_export_id ?? null,
                            subject: `${dataset.label}, ${daysInWords(from, to)}`,
                        });
                    }
                },
                onFinish: () => setSending(false),
            },
        );
    };

    return (
        <ExportDialog
            open
            onClose={close}
            title={title}
            notice={
                isRestored && (
                    <p
                        role="status"
                        className="rounded-md bg-info-soft px-3 py-2 text-xs text-info"
                    >
                        What you chose before is filled in again.
                    </p>
                )
            }
            description={description}
            datasets={
                datasets.length > 1
                    ? datasets.map((item) => ({
                          value: item.value,
                          label: item.label,
                          detail: item.description,
                      }))
                    : undefined
            }
            datasetControl="select"
            selectedDataset={dataset.value}
            onDatasetChange={(value) => {
                change({ dataset: value });
                setErrors({});
            }}
            formats={dataset.formats.map((value): ExportFormatOption => ({
                value,
                label: FORMAT_LABELS[value],
            }))}
            selectedFormat={format}
            onFormatChange={setPreferred}
            dateFrom={from}
            dateTo={to}
            onDateFromChange={(value) => change({ from: value })}
            onDateToChange={(value) => change({ to: value })}
            requireDateRange={dataset.needsDays}
            dateFromAriaLabel={dateFromAriaLabel}
            dateToAriaLabel={dateToAriaLabel}
            prefilledFilters={filtered ? preset.filterLabels : []}
            cancelAutoFocus={cancelAutoFocus}
            helperText={
                <>
                    {size && (
                        <span
                            role="status"
                            className={
                                tooLarge
                                    ? 'block font-semibold text-danger-strong'
                                    : 'block font-semibold text-ink'
                            }
                        >
                            {size}
                        </span>
                    )}
                    {estimate && (
                        <span className="block">
                            Days count by: {estimate.date_basis}.
                        </span>
                    )}
                    {helperText && <div>{helperText}</div>}
                </>
            }
            submitDisabled={Boolean(tooLarge) || forbidden}
            submitLabel="Prepare file"
            busyLabel="Preparing…"
            processing={sending}
            // The Fuel report refuses a period as `to`, the name of its own field.
            errors={{ ...errors, date_to: errors.date_to ?? errors.to }}
            onSubmit={submit}
        />
    );
}
