import type { FleetSurfaceProps } from './fleet-surface-filters';

// The fleet surface props as the hook body sees them: renamed bindings, defaults applied.
export interface FleetSurfaceHookInputs {
    assets: FleetSurfaceProps['assets'];
    assetsTotal: FleetSurfaceProps['assetsTotal'];
    locations: Exclude<FleetSurfaceProps['locations'], undefined>;
    activeSosIncidents: Exclude<
        FleetSurfaceProps['activeSosIncidents'],
        undefined
    >;
    capabilities: FleetSurfaceProps['capabilities'];
    onSectionChange: FleetSurfaceProps['onSectionChange'];
    onPrimaryBlockerChange: FleetSurfaceProps['onPrimaryBlockerChange'];
    initialViewMode: Exclude<FleetSurfaceProps['initialViewMode'], undefined>;
    pagination: FleetSurfaceProps['pagination'];
    selectedAssetProp: Exclude<FleetSurfaceProps['selectedAsset'], undefined>;
}
