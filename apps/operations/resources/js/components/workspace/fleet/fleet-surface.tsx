import { FleetSurfaceContent } from './surface/fleet-surface-content';
import type { FleetSurfaceProps } from './surface/fleet-surface-filters';
import { FleetSurfaceFiltersPanel } from './surface/fleet-surface-filters-panel';
import { useFleetSurface } from './surface/use-fleet-surface';

export type { FleetSurfaceProps } from './surface/fleet-surface-filters';

export function FleetSurface(props: FleetSurfaceProps) {
    const state = useFleetSurface(props);

    return (
        <div>
            {/* The shell header names the page; the list name is for screen readers. */}
            <h2 className="sr-only">{state.listTitle}</h2>
            <FleetSurfaceFiltersPanel state={state} />
            <FleetSurfaceContent state={state} />
        </div>
    );
}
