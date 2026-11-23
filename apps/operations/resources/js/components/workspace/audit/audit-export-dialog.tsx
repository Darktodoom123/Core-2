import { useForm } from '@inertiajs/react';
import { ExportDialog } from '@/components/ui/export-dialog';
import type { ExportFormatOption } from '@/components/ui/export-dialog';

type ExportFormat = 'csv' | 'pdf';

export interface AuditExportDialogProps {
    open: boolean;
    /** Local calendar dates (YYYY-MM-DD) from the current view. */
    initialFrom: string;
    initialTo: string;
    onClose: () => void;
    onQueued?: (format: ExportFormat) => void;
}

const AUDIT_FORMAT_OPTIONS: ExportFormatOption[] = [
    { value: 'csv', label: 'Spreadsheet (CSV)' },
    { value: 'pdf', label: 'Document (PDF)' },
];

export function AuditExportDialog(props: AuditExportDialogProps) {
    const resetKey = `${props.open ? 'open' : 'closed'}:${props.initialFrom}:${props.initialTo}`;

    return <AuditExportDialogInner key={resetKey} {...props} />;
}

function AuditExportDialogInner({
    open,
    initialFrom,
    initialTo,
    onClose,
    onQueued,
}: AuditExportDialogProps) {
    const form = useForm({
        export_type: 'system_audit',
        format: 'csv' as ExportFormat,
        date_from: initialFrom,
        date_to: initialTo,
    });
    const { setData } = form;

    const submit = () => {
        form.post('/operations/reports/exports', {
            preserveScroll: true,
            preserveState: true,
            onSuccess: () => {
                onQueued?.(form.data.format);
                onClose();
            },
        });
    };

    return (
        <ExportDialog
            open={open}
            onClose={onClose}
            title="Export the audit trail"
            description="Every event in the chosen dates is included. Category, person, and search filters are not applied."
            formats={AUDIT_FORMAT_OPTIONS}
            selectedFormat={form.data.format}
            onFormatChange={(format) => setData('format', format)}
            dateFrom={form.data.date_from}
            dateTo={form.data.date_to}
            onDateFromChange={(value) => setData('date_from', value)}
            onDateToChange={(value) => setData('date_to', value)}
            dateFromAriaLabel="Export from date"
            dateToAriaLabel="Export to date"
            helperText="Leave both dates empty to export everything. The file is prepared in the background and appears under Your audit exports on this page when it is ready. Free-text reasons are left out of exports."
            retentionNote="Files are deleted after 7 days."
            submitLabel="Queue export"
            busyLabel="Queuing…"
            processing={form.processing}
            errors={form.errors}
            onSubmit={submit}
        />
    );
}
