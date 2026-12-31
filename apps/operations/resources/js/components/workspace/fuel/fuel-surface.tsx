import { ExportDraftNote } from '@/components/workspace/reports/export/report-export-dialog';
import { cn } from '@/lib/utils';
import { FuelSurfaceDetail } from './surface/fuel-surface-detail';
import { FuelSurfaceExports } from './surface/fuel-surface-export-dialogs';
import { FuelSurfaceHeader } from './surface/fuel-surface-header';
import { FuelSurfaceList } from './surface/fuel-surface-list';
import type { FuelSurfaceProps } from './surface/fuel-surface-options';
import { useFuelSurface } from './surface/use-fuel-surface';

/**
 * Fuel requests, their logs and consumption: one toolbar, one list, and the
 * selected request beside it. Stage, source, search and page are applied by the
 * server, so the counts and the range cover every request.
 */
export function FuelSurface(props: FuelSurfaceProps) {
    // Before the split, React Compiler could not compile this component (try/finally and throw inside try/catch now live in useFuelSurface), so it has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const surface = useFuelSurface(props);
    const { selected } = surface;

    return (
        <div className="space-y-4 p-4 md:px-6 md:pt-4 md:pb-6">
            <FuelSurfaceHeader surface={surface} />

            {!surface.exportOpen && (
                <ExportDraftNote
                    dataset={
                        surface.isWeekly
                            ? 'weekly_fuel_consumption'
                            : 'fuel_logs'
                    }
                />
            )}

            {/* Left filter+table sheet and right 400px DetailPanel sheet separated by 16px canvas gap (Penpot M07). */}
            <div
                className={cn(
                    'grid min-w-0 items-start gap-4',
                    selected && 'lg:grid-cols-[minmax(0,1fr)_25rem]',
                )}
            >
                <FuelSurfaceList surface={surface} />

                <FuelSurfaceDetail surface={surface} />
            </div>

            <FuelSurfaceExports surface={surface} />
        </div>
    );
}
