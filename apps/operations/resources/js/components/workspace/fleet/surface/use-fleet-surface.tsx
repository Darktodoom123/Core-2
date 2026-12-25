import type { FleetSurfaceProps } from './fleet-surface-filters';
import { useFleetSurfaceFilters } from './use-fleet-surface-filters';
import { useFleetSurfaceView } from './use-fleet-surface-view';

export function useFleetSurface({
    assets,
    assetsTotal,
    locations = [],
    activeSosIncidents = [],
    capabilities,
    onSectionChange,
    onPrimaryBlockerChange,
    initialViewMode = 'list',
    pagination,
    selectedAsset: selectedAssetProp = null,
}: FleetSurfaceProps) {
    const props = {
        assets,
        assetsTotal,
        locations,
        activeSosIncidents,
        capabilities,
        onSectionChange,
        onPrimaryBlockerChange,
        initialViewMode,
        pagination,
        selectedAssetProp,
    };
    const fleetSurfaceFilters = useFleetSurfaceFilters(props);
    const fleetSurfaceView = useFleetSurfaceView({
        ...props,
        ...fleetSurfaceFilters,
    });

    return {
        ...props,
        ...fleetSurfaceFilters,
        ...fleetSurfaceView,
    };
}

export type FleetSurfaceState = ReturnType<typeof useFleetSurface>;
