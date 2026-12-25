import { FuelExportModal } from '../fuel-export-modal';
import { RecentFuelExportsPanel } from './recent-fuel-exports-panel';
import type { FuelSurfaceState } from './use-fuel-surface';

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
        setExportNotice,
        exportFilterSummary,
        hasUnexportedListFilters,
    } = surface;

    return (
        <>
            {capabilities.export_reports && (
                <RecentFuelExportsPanel exports={exports} />
            )}
            {capabilities.export_reports && (
                <FuelExportModal
                    key={`${exportSession}:${state.fuelSource}`}
                    open={exportOpen}
                    initialDataset={
                        state.tab === 'consumption'
                            ? 'weekly_fuel_consumption'
                            : 'fuel_logs'
                    }
                    fuelSource={
                        state.fuelSource === 'all' ? null : state.fuelSource
                    }
                    activeFilterSummary={exportFilterSummary}
                    hasUnexportedListFilters={hasUnexportedListFilters}
                    onClose={() => setExportOpen(false)}
                    onQueued={(dataset, format) =>
                        setExportNotice(
                            `${dataset === 'weekly_fuel_consumption' ? 'Weekly fuel summary' : 'Fuel logs'} ${format.toUpperCase()} export queued. ${hasReportsNav ? 'Download it from Recent fuel exports below or Reports → Exports when ready.' : 'Download it from Recent fuel exports below when ready.'}`,
                        )
                    }
                />
            )}
        </>
    );
}
