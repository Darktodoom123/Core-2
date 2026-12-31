import { ReportExportDialog } from '@/components/workspace/reports/export/report-export-dialog';

type ExportFormat = 'csv' | 'pdf';

export interface AuditExportDialogProps {
    open: boolean;
    /** Local calendar dates (YYYY-MM-DD) from the current view. */
    initialFrom: string;
    initialTo: string;
    onClose: () => void;
    onQueued?: (format: ExportFormat) => void;
}

/** The export form, started on the audit trail and the dates being viewed. */
export function AuditExportDialog({
    open,
    initialFrom,
    initialTo,
    onClose,
    onQueued,
}: AuditExportDialogProps) {
    if (!open) {
        return null;
    }

    return (
        <ReportExportDialog
            onClose={onClose}
            preset={{
                dataset: 'system_audit',
                from: initialFrom,
                to: initialTo,
            }}
            title="Export the audit trail"
            description="Every event in the chosen dates is included. Category, person, and search filters are not applied."
            helperText="Leave both dates empty to export everything. The file appears under Your audit exports on this page when it is ready. Free-text reasons are left out of exports."
            dateFromAriaLabel="Export from date"
            dateToAriaLabel="Export to date"
            onQueued={(format) => onQueued?.(format)}
        />
    );
}
