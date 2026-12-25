import type { TrackingMapContentProps } from './tracking-map-content-props';
import { useTrackingMapMarkers } from './use-tracking-map-markers';
import { useTrackingMapSelection } from './use-tracking-map-selection';
import { useTrackingMapSources } from './use-tracking-map-sources';

export function TrackingMapContent({
    locations,
    sosLocations,
    activeSosIncidents,
    selected,
    onSelect,
}: TrackingMapContentProps) {
    // React Compiler skipped all of TrackingMapContent before it was split into hooks,
    // because the component carried an exhaustive-deps suppression; keep it uncompiled.
    'use no memo';

    const props = {
        locations,
        sosLocations,
        activeSosIncidents,
        selected,
        onSelect,
    };
    const trackingMapSources = useTrackingMapSources(props);
    useTrackingMapMarkers({ ...props, ...trackingMapSources });
    useTrackingMapSelection({ ...props, ...trackingMapSources });

    return null;
}
