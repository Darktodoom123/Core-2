import { FuelExportModal } from '../fuel-export-modal';
import { fuelWeekRange } from '../weekly/fuel-week';
import { RecentFuelExportsPanel } from './recent-fuel-exports-panel';
import type { FuelSurfaceState } from './use-fuel-surface';

export const FUEL_EXPORTS_HREF = '/?view=reports&report=exports';

export function FuelSurfaceExports({ surface }: { surface: FuelSurfaceState }) {
    // Split out of FuelSurface, which React Compiler cannot compile (try/finally and throw inside try/catch), so this code has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const {
        exports,
        capabilities,
        hasReportsNav,
        state,
        exportOpen,
        setExportOpen,
        exportSession,
        exportFilterSummary,
        hasUnexportedListFilters,
        isWeekly,
        weeklyReport,
    } = surface;
    // From the chosen week itself, so the dates hold while the summary loads or has failed.
    const exportWeek = isWeekly ? fuelWeekRange(weeklyReport.week) : undefined;

    return (
        <>
            {/* Reports lists every export; administrators have no Reports page. */}
            {capabilities.export_reports && !hasReportsNav && (
                <RecentFuelExportsPanel exports={exports} />
            )}
            {capabilities.export_reports && (
                <FuelExportModal
                    key={`${exportSession}:${state.fuelSource}`}
                    open={exportOpen}
                    initialDataset={
                        isWeekly ? 'weekly_fuel_consumption' : 'fuel_logs'
                    }
                    fuelSource={
                        state.fuelSource === 'all' ? null : state.fuelSource
                    }
                    activeFilterSummary={exportFilterSummary}
                    hasUnexportedListFilters={hasUnexportedListFilters}
                    initialDateFrom={exportWeek?.start}
                    initialDateTo={exportWeek?.end}
                    pastExportsHref={
                        hasReportsNav ? FUEL_EXPORTS_HREF : undefined
                    }
                    exports={exports}
                    onClose={() => setExportOpen(false)}
                />
            )}
        </>
    );
}
