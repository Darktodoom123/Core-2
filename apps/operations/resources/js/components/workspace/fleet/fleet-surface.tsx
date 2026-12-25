import { FleetSurfaceContent } from './surface/fleet-surface-content';
import type { FleetSurfaceProps } from './surface/fleet-surface-filters';
import { FleetSurfaceFiltersPanel } from './surface/fleet-surface-filters-panel';
import { useFleetSurface } from './surface/use-fleet-surface';

export type { FleetSurfaceProps } from './surface/fleet-surface-filters';

export function FleetSurface(props: FleetSurfaceProps) {
    const state = useFleetSurface(props);
    const { listTitle, showFilters, viewToggle, historyToggle } = state;

    return (
        <div>
            {/* The shell header names the page; the list name is for screen readers. */}
            <h2 className="sr-only">{listTitle}</h2>
            {!showFilters && (
                <div className="flex justify-end gap-2 border-b border-line bg-surface px-4 py-2 sm:px-5 lg:px-7">
                    {historyToggle}
                    {viewToggle}
                </div>
            )}
            <FleetSurfaceFiltersPanel state={state} />
            <FleetSurfaceContent state={state} />
        </div>
    );
}
