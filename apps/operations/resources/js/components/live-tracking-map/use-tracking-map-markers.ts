import { useEffect } from 'react';
import {
    classifyFleetAsset,
    FLEET_ASSET_CATEGORY_LABELS,
} from '@/components/workspace/fleet/fleet-asset-classification';
import type {
    LocationUpdateViewModel,
    SosIncidentViewModel,
} from '@/types/workspace';
import type { LngLat } from '../maplibre/geojson';
import { groupOverlappingMarkers } from '../maplibre/marker-overlap';
import {
    createAssetMarker,
    createMarkerGroup,
    createSosMarker,
    getSosMarkerPosition,
} from '../maplibre/markers';
import type { SosMarkerOptions } from '../maplibre/markers';
import {
    createTrackingGroupPopup,
    createTrackingLocationPopup,
    createTrackingSosPopup,
    formatReportAge,
    trackingUnitLabel,
} from '../maplibre/tracking-map-popups';
import {
    HTML_MARKER_THRESHOLD,
    findSosIncidentForLocation,
    toLngLat,
    updateLargeFleetMarkerCount,
    updateMarkerSelection,
} from './map-helpers';
import type { TrackingMapContentProps } from './tracking-map-content-props';
import type { TrackingMapSourcesState } from './use-tracking-map-sources';

export function useTrackingMapMarkers({
    locations,
    sosLocations,
    activeSosIncidents,
    onSelect,
    map,
    maplibregl,
    prefersReducedMotion,
    markersRef,
    overviewSourceRef,
    markerSelectionRef,
}: TrackingMapContentProps & TrackingMapSourcesState) {
    // React Compiler skipped all of TrackingMapContent before it was split into hooks,
    // because the component carried an exhaustive-deps suppression; keep it uncompiled.
    'use no memo';

    useEffect(() => {
        type Entry = {
            key: string;
            locationId?: number;
            position: LngLat;
            label: string;
            description: string;
            sos?: SosMarkerOptions;
            content: () => HTMLDivElement;
            element: () => HTMLButtonElement;
        };
        const useHtml = locations.length <= HTML_MARKER_THRESHOLD;
        const entries: Entry[] = [];
        const incidentsByWorker = new Map(
            activeSosIncidents.map((incident) => [
                incident.worker.id,
                incident,
            ]),
        );
        const locationsByWorker = new Map(
            sosLocations.map((location) => [location.user.id, location]),
        );
        const locationsByAsset = new Map(
            sosLocations
                .filter((location) => location.asset?.id !== undefined)
                .map((location) => [location.asset!.id, location]),
        );
        const sosOptions = (
            incident: SosIncidentViewModel,
        ): SosMarkerOptions => ({
            status: incident.status.value,
            label: `SOS incident for ${incident.worker.name} (${incident.status.label})`,
            prefersReducedMotion,
        });

        if (useHtml) {
            for (const location of locations) {
                const incident = incidentsByWorker.get(location.user.id);
                const label = trackingUnitLabel(location);
                const category = classifyFleetAsset(location.asset!);
                const categoryLabel = FLEET_ASSET_CATEGORY_LABELS[category];
                entries.push({
                    key: `location:${location.id}`,
                    locationId: location.id,
                    position: toLngLat(location),
                    label,
                    description: `${categoryLabel} · ${location.freshness_status} · Received ${formatReportAge(location.received_at)}`,
                    content: () =>
                        createTrackingLocationPopup(location, incident),
                    element: () =>
                        createAssetMarker({
                            category,
                            freshness: location.freshness_status,
                            isSelected: false,
                            label: `${label}, ${categoryLabel}, ${location.freshness_status} location`,
                        }),
                });
            }
        }

        for (const incident of activeSosIncidents) {
            const location = locationsByWorker.get(incident.worker.id);
            const assetLocation = incident.asset?.id
                ? locationsByAsset.get(incident.asset.id)
                : undefined;

            const position = getSosMarkerPosition(
                incident,
                location,
                assetLocation,
            );

            if (!position) {
                continue;
            }

            const sos = sosOptions(incident);
            entries.push({
                key: `sos:${incident.id}`,
                locationId: location?.id,
                position,
                label: incident.worker.name,
                description: `${incident.status.label} · ${incident.category.label}`,
                sos,
                content: () => createTrackingSosPopup(incident),
                element: () => createSosMarker(sos),
            });
        }

        const getLargeFleetOverviewFeatureAt = (position: LngLat) => {
            if (
                useHtml ||
                !overviewSourceRef.current ||
                !map.getLayer('tracking-marker-overview')
            ) {
                return undefined;
            }

            return map
                .queryRenderedFeatures(map.project(position), {
                    layers: ['tracking-marker-overview'],
                })
                .find((candidate) => candidate.geometry.type === 'Point');
        };

        const getLargeFleetOverviewCountAt = (position: LngLat): number => {
            const feature = getLargeFleetOverviewFeatureAt(position);

            if (!feature) {
                return 0;
            }

            const count = Number(feature.properties?.point_count);

            return Number.isFinite(count) && count > 0 ? count : 1;
        };

        const getLargeFleetLocationsAt = async (
            position: LngLat,
        ): Promise<LocationUpdateViewModel[]> => {
            const feature = getLargeFleetOverviewFeatureAt(position);
            const overviewSource = overviewSourceRef.current;

            if (!feature || !overviewSource) {
                return [];
            }

            const clusterId = feature.properties?.cluster_id;
            let locationIds: Set<number>;

            if (typeof clusterId === 'number') {
                const leaves = await overviewSource.getClusterLeaves(
                    clusterId,
                    locations.length,
                    0,
                );
                locationIds = new Set(
                    leaves
                        .map((leaf) => Number(leaf.properties?.id))
                        .filter(Number.isFinite),
                );
            } else {
                const locationId = Number(feature.properties?.id);

                if (!Number.isFinite(locationId)) {
                    return [];
                }

                locationIds = new Set([locationId]);
            }

            return locations.filter((location) => locationIds.has(location.id));
        };

        let disposed = false;
        let signature = '';
        const renderMarkers = () => {
            const groups = groupOverlappingMarkers(
                entries.map((entry) => ({
                    value: entry,
                    priority: entry.sos ? 1 : 0,
                    ...map.project(entry.position),
                })),
            );
            const overviewCounts = groups.map((group) =>
                useHtml ? 0 : getLargeFleetOverviewCountAt(group[0].position),
            );
            const nextSignature = JSON.stringify(
                groups.map((group) => group.map((entry) => entry.key)),
            );

            if (signature === nextSignature) {
                if (!useHtml) {
                    groups.forEach((group, groupIndex) => {
                        const marker = markersRef.current[groupIndex];

                        if (!marker) {
                            return;
                        }

                        const overviewCount = overviewCounts[groupIndex];
                        const markerCount = Math.max(
                            group.length,
                            overviewCount +
                                group.filter(
                                    (entry) => entry.locationId === undefined,
                                ).length,
                        );
                        updateLargeFleetMarkerCount(
                            marker.getElement(),
                            markerCount,
                            overviewCount > 0,
                            Boolean(group[0].sos),
                        );
                    });
                }

                return;
            }

            signature = nextSignature;
            markersRef.current.forEach((marker) => marker.remove());
            markersRef.current = [];

            groups.forEach((group, groupIndex) => {
                // Use the exact anchor used for grouping; SOS entries were prioritized first.
                const anchor = group[0];
                const overviewCount = overviewCounts[groupIndex];
                const markerCount = Math.max(
                    group.length,
                    overviewCount +
                        group.filter((entry) => entry.locationId === undefined)
                            .length,
                );
                const element =
                    group.length === 1
                        ? anchor.element()
                        : createMarkerGroup({
                              count: useHtml ? group.length : markerCount,
                              sos: anchor.sos,
                          });

                if (!useHtml) {
                    updateLargeFleetMarkerCount(
                        element,
                        markerCount,
                        overviewCount > 0,
                        Boolean(anchor.sos),
                    );
                }

                element.dataset.locationIds = group
                    .flatMap((entry) =>
                        entry.locationId === undefined
                            ? []
                            : [entry.locationId],
                    )
                    .join(',');
                const popup = new maplibregl.Popup({
                    closeButton: true,
                    closeOnClick: true,
                    offset: 24,
                    maxWidth: '320px',
                });
                let popupGeneration = 0;
                const groupContent = (
                    entriesForPopup: Array<{
                        label: string;
                        description: string;
                        hasSos: boolean;
                        onSelect: () => void;
                    }>,
                ) => createTrackingGroupPopup(entriesForPopup);
                const baseGroupContent = () =>
                    groupContent(
                        group.map((entry) => ({
                            label: entry.label,
                            description: entry.description,
                            hasSos: Boolean(entry.sos),
                            onSelect: () => {
                                popupGeneration += 1;
                                popup.setDOMContent(entry.content());

                                if (entry.locationId !== undefined) {
                                    onSelect(entry.locationId);
                                }
                            },
                        })),
                    );
                const showLargeFleetOverlap = async () => {
                    const generation = ++popupGeneration;
                    let members: LocationUpdateViewModel[];

                    try {
                        members = await getLargeFleetLocationsAt(
                            anchor.position,
                        );
                    } catch {
                        if (!disposed && generation === popupGeneration) {
                            const message = document.createElement('p');
                            message.className = 'maplibre-tracking-group';
                            message.textContent =
                                'This group changed. Select a unit from the synchronized list or try again.';
                            popup.setDOMContent(message);
                        }

                        return;
                    }

                    if (
                        disposed ||
                        generation !== popupGeneration ||
                        members.length === 0
                    ) {
                        return;
                    }

                    const memberIds = new Set(
                        members.map((member) => member.id),
                    );
                    const locationEntries = members.map((location) => {
                        const incident = findSosIncidentForLocation(
                            location,
                            activeSosIncidents,
                        );

                        return {
                            label: trackingUnitLabel(location),
                            description: `${FLEET_ASSET_CATEGORY_LABELS[classifyFleetAsset(location.asset!)]} · ${location.freshness_status} · Received ${formatReportAge(location.received_at)}`,
                            hasSos: Boolean(incident),
                            onSelect: () => {
                                popupGeneration += 1;
                                popup.setDOMContent(
                                    createTrackingLocationPopup(
                                        location,
                                        incident,
                                    ),
                                );
                                onSelect(location.id);
                            },
                        };
                    });
                    const remainingSosEntries = group
                        .filter(
                            (entry) =>
                                entry.locationId === undefined ||
                                !memberIds.has(entry.locationId),
                        )
                        .map((entry) => ({
                            label: entry.label,
                            description: entry.description,
                            hasSos: true,
                            onSelect: () => {
                                popupGeneration += 1;
                                popup.setDOMContent(entry.content());

                                if (entry.locationId !== undefined) {
                                    onSelect(entry.locationId);
                                }
                            },
                        }));
                    const mergedEntries = [
                        ...locationEntries,
                        ...remainingSosEntries,
                    ];

                    if (mergedEntries.length === 1 && members.length === 1) {
                        const location = members[0];
                        popup.setDOMContent(
                            createTrackingLocationPopup(
                                location,
                                findSosIncidentForLocation(
                                    location,
                                    activeSosIncidents,
                                ),
                            ),
                        );

                        return;
                    }

                    popup.setDOMContent(groupContent(mergedEntries));
                };
                popup.setDOMContent(
                    group.length === 1 ? anchor.content() : baseGroupContent(),
                );
                element.addEventListener('click', () => {
                    // Reopening a group always exposes every member, including identical coordinates.
                    popup.setDOMContent(
                        group.length === 1
                            ? anchor.content()
                            : baseGroupContent(),
                    );

                    if (!useHtml) {
                        void showLargeFleetOverlap();
                    }

                    if (group.length === 1 && anchor.locationId !== undefined) {
                        onSelect(anchor.locationId);
                    }
                });
                markersRef.current.push(
                    new maplibregl.Marker({ element })
                        .setLngLat(anchor.position)
                        .setPopup(popup)
                        .addTo(map),
                );
            });

            updateMarkerSelection(
                markersRef.current,
                markerSelectionRef.current,
            );
        };
        renderMarkers();
        map.on('moveend', renderMarkers);
        map.on('idle', renderMarkers);

        return () => {
            disposed = true;
            map.off('moveend', renderMarkers);
            map.off('idle', renderMarkers);
            markersRef.current.forEach((marker) => marker.remove());
            markersRef.current = [];
        };
    }, [
        activeSosIncidents,
        locations,
        map,
        maplibregl,
        onSelect,
        prefersReducedMotion,
        sosLocations,
        markerSelectionRef,
        markersRef,
        overviewSourceRef,
    ]);
}
