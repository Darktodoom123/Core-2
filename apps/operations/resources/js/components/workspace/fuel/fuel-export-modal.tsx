import { ActionLink } from '@/components/ui/button';
import { ReportExportDialog } from '@/components/workspace/reports/export/report-export-dialog';
import type { FuelSourceValue, ReportExportViewModel } from '@/types/workspace';

export type FuelExportDataset = 'fuel_logs' | 'weekly_fuel_consumption';

const FUEL_DATASETS: FuelExportDataset[] = [
    'fuel_logs',
    'weekly_fuel_consumption',
];

export interface FuelExportModalProps {
    open: boolean;
    initialDataset?: FuelExportDataset;
    fuelSource?: FuelSourceValue | null;
    activeFilterSummary?: string | null;
    hasUnexportedListFilters?: boolean;
    /** The week on screen, so the file covers what the user is looking at. */
    initialDateFrom?: string;
    initialDateTo?: string;
    /** Where earlier fuel exports are listed, for people with a Reports page. */
    pastExportsHref?: string;
    exports?: ReportExportViewModel[];
    onClose: () => void;
}

/** The Fuel page's way into the one export form. */
export function FuelExportModal({
    open,
    initialDataset = 'fuel_logs',
    fuelSource = null,
    activeFilterSummary,
    hasUnexportedListFilters = false,
    initialDateFrom = '',
    initialDateTo = '',
    pastExportsHref,
    exports,
    onClose,
}: FuelExportModalProps) {
    if (!open) {
        return null;
    }

    return (
        <ReportExportDialog
            key={`${initialDataset}:${fuelSource ?? 'all'}`}
            title="Export fuel records"
            description="Requests, logs & anomalies · CSV or PDF"
            preset={{
                dataset: initialDataset,
                offer: FUEL_DATASETS,
                from: initialDateFrom,
                to: initialDateTo,
                filters: fuelSource ? { fuel_source: fuelSource } : {},
                filterLabels: activeFilterSummary ? [activeFilterSummary] : [],
            }}
            exports={exports}
            filesList={pastExportsHref ? undefined : 'Recent fuel exports'}
            helperText={
                <>
                    {hasUnexportedListFilters && (
                        <p>
                            List status and search filters apply to the table
                            only; exports include all statuses for the selected
                            date range and fuel source
                        </p>
                    )}
                    {pastExportsHref && (
                        <ActionLink href={pastExportsHref}>
                            See past fuel exports in Reports
                        </ActionLink>
                    )}
                </>
            }
            cancelAutoFocus
            onClose={onClose}
        />
    );
}
