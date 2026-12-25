import type { MapLayerMouseEvent } from 'maplibre-gl';
import { useEffect } from 'react';
import {
    classifyFleetAsset,
    FLEET_ASSET_CATEGORY_LABELS,
} from '@/components/workspace/fleet/fleet-asset-classification';
import { hasLocationCoordinates } from '@/components/workspace/fleet/fleet-location-labels';
import type { LocationUpdateViewModel } from '@/types/workspace';
import {
    createTrackingGroupPopup,
    createTrackingLocationPopup,
    formatReportAge,
    trackingUnitLabel,
} from '../maplibre/tracking-map-popups';
import {
    HTML_MARKER_THRESHOLD,
    findSosIncidentForLocation,
    toLngLat,
    updateMarkerSelection,
} from './map-helpers';
import type { TrackingMapContentProps } from './tracking-map-content-props';
import type { TrackingMapSourcesState } from './use-tracking-map-sources';

export function useTrackingMapSelection({
    locations,
    sosLocations,
    activeSosIncidents,
    selected,
    onSelect,
    map,
    maplibregl,
    prefersReducedMotion,
    cameraWasRestored,
    markersRef,
    overviewSourceRef,
    previousSelectedAssetKeyRef,
    hasInitializedSelectionRef,
    markerSelectionRef,
}: TrackingMapContentProps & TrackingMapSourcesState) {
    // React Compiler skipped all of TrackingMapContent before it was split into hooks,
    // because the component carried an exhaustive-deps suppression; keep it uncompiled.
    'use no memo';

    useEffect(() => {
        markerSelectionRef.current = selected?.id ?? null;
        updateMarkerSelection(markersRef.current, markerSelectionRef.current);
    }, [locations, selected?.id, markerSelectionRef, markersRef]);

    useEffect(() => {
        if (locations.length <= HTML_MARKER_THRESHOLD) {
            return;
        }

        let disposed = false;
        let activePopup: InstanceType<typeof maplibregl.Popup> | undefined;
        const onOverviewClick = (event: MapLayerMouseEvent) => {
            const feature = event.features?.[0];

            if (!feature || feature.geometry.type !== 'Point') {
                return;
            }

            const position = feature.geometry.coordinates;

            if (position.length < 2) {
                return;
            }

            const popup = new maplibregl.Popup({ maxWidth: '320px' }).setLngLat(
                [position[0], position[1]],
            );
            activePopup?.remove();
            activePopup = popup;
            const renderLocations = (ids: Set<number>) => {
                if (disposed || activePopup !== popup) {
                    return;
                }

                const members = locations.filter((location) =>
                    ids.has(location.id),
                );
                const selectMember = (location: LocationUpdateViewModel) => {
                    onSelect(location.id);
                    popup
                        .setDOMContent(
                            createTrackingLocationPopup(
                                location,
                                findSosIncidentForLocation(
                                    location,
                                    activeSosIncidents,
                                ),
                            ),
                        )
                        .addTo(map);
                };

                if (members.length === 1) {
                    selectMember(members[0]);

                    return;
                }

                popup
                    .setDOMContent(
                        createTrackingGroupPopup(
                            members.map((location) => ({
                                label: trackingUnitLabel(location),
                                description: `${FLEET_ASSET_CATEGORY_LABELS[classifyFleetAsset(location.asset!)]} · ${location.freshness_status} · Received ${formatReportAge(location.received_at)}`,
                                hasSos: Boolean(
                                    findSosIncidentForLocation(
                                        location,
                                        activeSosIncidents,
                                    ),
                                ),
                                onSelect: () => selectMember(location),
                            })),
                        ),
                    )
                    .addTo(map);
            };
            const clusterId: unknown = feature.properties?.cluster_id;

            if (typeof clusterId !== 'number') {
                renderLocations(new Set([Number(feature.properties?.id)]));

                return;
            }

            void overviewSourceRef.current
                ?.getClusterLeaves(clusterId, locations.length, 0)
                .then((leaves) =>
                    renderLocations(
                        new Set(
                            leaves.map((leaf) => Number(leaf.properties?.id)),
                        ),
                    ),
                )
                .catch(() => {
                    if (disposed || activePopup !== popup) {
                        return;
                    }

                    const message = document.createElement('p');
                    message.className = 'maplibre-tracking-group';
                    message.textContent =
                        'This group changed. Select a unit from the synchronized list or try again.';
                    popup.setDOMContent(message).addTo(map);
                });
        };
        map.on('click', 'tracking-marker-overview', onOverviewClick);

        return () => {
            disposed = true;
            activePopup?.remove();
            map.off('click', 'tracking-marker-overview', onOverviewClick);
        };
    }, [
        activeSosIncidents,
        locations,
        map,
        maplibregl,
        onSelect,
        sosLocations,
        overviewSourceRef,
    ]);
    useEffect(() => {
        if (!selected) {
            previousSelectedAssetKeyRef.current = null;

            return;
        }

        const selectedAssetKey =
            selected.asset?.id ?? `location:${selected.id}`;
        const selectedAssetChanged =
            previousSelectedAssetKeyRef.current !== selectedAssetKey;
        const shouldCenter =
            (!hasInitializedSelectionRef.current && !cameraWasRestored) ||
            (hasInitializedSelectionRef.current && selectedAssetChanged);
        previousSelectedAssetKeyRef.current = selectedAssetKey;
        hasInitializedSelectionRef.current = true;

        if (!shouldCenter || !hasLocationCoordinates(selected)) {
            return;
        }

        map.easeTo({
            center: toLngLat(selected),
            zoom: 13,
            duration: prefersReducedMotion ? 0 : 350,
        });
    }, [
        cameraWasRestored,
        map,
        prefersReducedMotion,
        selected,
        hasInitializedSelectionRef,
        previousSelectedAssetKeyRef,
    ]);
}
