import { useForm } from '@inertiajs/react';
import { ExportDialog } from '@/components/ui/export-dialog';
import type {
    ExportDatasetOption,
    ExportFormatOption,
} from '@/components/ui/export-dialog';
import type { FuelSourceValue } from '@/types/workspace';

export type FuelExportDataset = 'fuel_logs' | 'weekly_fuel_consumption';
export type FuelExportFormat = 'csv' | 'pdf';

export interface FuelExportModalProps {
    open: boolean;
    initialDataset?: FuelExportDataset;
    fuelSource?: FuelSourceValue | null;
    activeFilterSummary?: string | null;
    hasUnexportedListFilters?: boolean;
    onClose: () => void;
    onQueued?: (dataset: FuelExportDataset, format: FuelExportFormat) => void;
}

const DATASET_OPTIONS: ExportDatasetOption[] = [
    {
        value: 'fuel_logs',
        label: 'Fuel logs & receipts',
        detail: 'Requests, dispensed litres, receipts & exceptions',
    },
    {
        value: 'weekly_fuel_consumption',
        label: 'Weekly consumption summary',
        detail: 'Unit burn rates, baselines & flagged anomalies',
    },
];

const FORMAT_OPTIONS: ExportFormatOption[] = [
    { value: 'csv', label: 'CSV (UTF-8)' },
    { value: 'pdf', label: 'PDF summary' },
];

export function FuelExportModal(props: FuelExportModalProps) {
    const resetKey = `${props.open ? 'open' : 'closed'}:${props.initialDataset ?? 'fuel_logs'}:${props.fuelSource ?? 'all'}`;

    return <FuelExportModalInner key={resetKey} {...props} />;
}

function FuelExportModalInner({
    open,
    initialDataset = 'fuel_logs',
    fuelSource = null,
    activeFilterSummary,
    hasUnexportedListFilters = false,
    onClose,
    onQueued,
}: FuelExportModalProps) {
    const form = useForm<{
        export_type: FuelExportDataset;
        format: FuelExportFormat;
        date_from: string;
        date_to: string;
        fuel_source: FuelSourceValue | null;
    }>({
        export_type: initialDataset,
        format: 'csv',
        date_from: '',
        date_to: '',
        fuel_source: fuelSource,
    });
    const { setData } = form;

    const summaryItems = [
        `Include ${
            form.data.export_type === 'weekly_fuel_consumption'
                ? 'weekly consumption & burn-rate variance'
                : 'fuel logs, receipts & anomalies'
        }${activeFilterSummary ? ` (${activeFilterSummary})` : ''}`,
        ...(hasUnexportedListFilters
            ? [
                  'List status and search filters apply to the table only; exports include all statuses for the selected date range and fuel source',
              ]
            : []),
        `Generate a ${
            form.data.format === 'csv'
                ? 'UTF-8 CSV spreadsheet'
                : 'PDF summary document'
        }`,
        'Build in the background on the reports queue and record in the audit trail',
    ];

    const submit = () => {
        form.post('/operations/reports/exports', {
            preserveScroll: true,
            preserveState: true,
            onSuccess: () => {
                onQueued?.(form.data.export_type, form.data.format);
                onClose();
            },
        });
    };

    return (
        <ExportDialog
            open={open}
            onClose={onClose}
            title="Export fuel records"
            description="Requests, logs & anomalies · CSV or PDF"
            datasets={DATASET_OPTIONS}
            selectedDataset={form.data.export_type}
            onDatasetChange={(dataset) =>
                setData('export_type', dataset as FuelExportDataset)
            }
            formats={FORMAT_OPTIONS}
            selectedFormat={form.data.format}
            onFormatChange={(format) => setData('format', format)}
            dateFrom={form.data.date_from}
            dateTo={form.data.date_to}
            onDateFromChange={(value) => setData('date_from', value)}
            onDateToChange={(value) => setData('date_to', value)}
            dateFromLabel="From (optional)"
            dateToLabel="To (optional)"
            prefilledFilters={
                activeFilterSummary ? [activeFilterSummary] : undefined
            }
            summaryTitle="This will"
            summaryItems={summaryItems}
            retentionNote="Files are deleted after 7 days."
            submitLabel="Start export"
            busyLabel="Starting export…"
            cancelAutoFocus
            processing={form.processing}
            errors={form.errors}
            onSubmit={submit}
        />
    );
}
