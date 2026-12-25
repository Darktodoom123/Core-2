import type {
    GeoJSONSource,
    MapLayerMouseEvent,
    Marker as MapLibreMarker,
} from 'maplibre-gl';
import { useEffect, useMemo, useRef } from 'react';
import {
    classifyFleetAsset,
    FLEET_ASSET_CATEGORY_LABELS,
} from '@/components/workspace/fleet/fleet-asset-classification';
import { hasLocationCoordinates } from '@/components/workspace/fleet/fleet-location-labels';
import { formatCoordinates } from '@/lib/coordinates';
import type {
    LocationUpdateViewModel,
    SosIncidentViewModel,
} from '@/types/workspace';
import {
    circleFeature,
    featureCollection,
    pointFeature,
} from '../maplibre/geojson';
import type { LngLat } from '../maplibre/geojson';
import { useMapLibre } from '../maplibre/maplibre-map';
import { groupOverlappingMarkers } from '../maplibre/marker-overlap';
import {
    createAssetMarker,
    createMarkerGroup,
    createPopupCard,
    createSosMarker,
    createWarehouseMarker,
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
import { FOCHUN_WAREHOUSE } from '../maplibre/warehouse-location';
import {
    HTML_MARKER_THRESHOLD,
    findSosIncidentForLocation,
    freshnessColor,
    toLngLat,
    updateLargeFleetMarkerCount,
    updateMarkerSelection,
} from './map-helpers';
import type { TrackingMapContentProps } from './tracking-map-content-props';

export function TrackingMapContent({
    locations,
    sosLocations,
    activeSosIncidents,
    selected,
    onSelect,
}: TrackingMapContentProps) {
    const { map, maplibregl, prefersReducedMotion, cameraWasRestored } =
        useMapLibre();
    const markersRef = useRef<MapLibreMarker[]>([]);
    const accuracySourceRef = useRef<GeoJSONSource | null>(null);
    const overviewSourceRef = useRef<GeoJSONSource | null>(null);
    const previousSelectedAssetKeyRef = useRef<string | number | null>(null);
    const hasInitializedSelectionRef = useRef(false);
    const markerSelectionRef = useRef<number | null>(null);

    const accuracyData = useMemo(
        () =>
            featureCollection(
                locations
                    .filter((location) => Boolean(location.accuracy_metres))
                    .map((location) =>
                        circleFeature(
                            toLngLat(location),
                            location.accuracy_metres ?? 0,
                            {
                                color: freshnessColor(
                                    location.freshness_status,
                                ),
                                opacity:
                                    location.id === selected?.id ? 0.18 : 0.08,
                            },
                        ),
                    ),
            ),
        [locations, selected?.id],
    );
    const overviewData = useMemo(
        () =>
            featureCollection(
                locations.map((location) =>
                    pointFeature(toLngLat(location), {
                        color: freshnessColor(location.freshness_status),
                        id: location.id,
                        selectedCount: location.id === selected?.id ? 1 : 0,
                    }),
                ),
            ),
        [locations, selected?.id],
    );

    useEffect(() => {
        const markerElement = createWarehouseMarker({
            label: FOCHUN_WAREHOUSE.label,
            address: FOCHUN_WAREHOUSE.address,
        });
        let popup: InstanceType<typeof maplibregl.Popup> | undefined;
        const openPopup = () => {
            popup?.remove();
            popup = new maplibregl.Popup({
                closeButton: true,
                closeOnClick: true,
                offset: 28,
                maxWidth: '320px',
            }).setDOMContent(
                createPopupCard({
                    title: FOCHUN_WAREHOUSE.label,
                    subtitle: 'Fochun Industrial Compound',
                    status: 'Reference location',
                    statusTone: 'info',
                    fields: [
                        { label: 'Type', value: 'Yard and warehouse' },
                        { label: 'Address', value: FOCHUN_WAREHOUSE.address },
                    ],
                    locationName: FOCHUN_WAREHOUSE.address,
                    coordinateText: formatCoordinates(
                        FOCHUN_WAREHOUSE.position[1],
                        FOCHUN_WAREHOUSE.position[0],
                    ),
                    onCopyCoordinates: (button) => {
                        void navigator.clipboard?.writeText(
                            `${FOCHUN_WAREHOUSE.position[1]}, ${FOCHUN_WAREHOUSE.position[0]}`,
                        );
                        button.textContent = 'Copied';
                    },
                }),
            );
            popup.setLngLat(FOCHUN_WAREHOUSE.position).addTo(map);
        };

        markerElement.addEventListener('click', openPopup);

        const marker = new maplibregl.Marker({
            element: markerElement,
            anchor: 'bottom',
        })
            .setLngLat(FOCHUN_WAREHOUSE.position)
            .addTo(map);

        return () => {
            markerElement.removeEventListener('click', openPopup);
            popup?.remove();
            marker.remove();
        };
    }, [map, maplibregl]);

    useEffect(() => {
        map.addSource('tracking-accuracy', {
            type: 'geojson',
            data: accuracyData,
        });
        accuracySourceRef.current = map.getSource(
            'tracking-accuracy',
        ) as GeoJSONSource;
        map.addLayer({
            id: 'tracking-accuracy-fill',
            type: 'fill',
            source: 'tracking-accuracy',
            paint: {
                'fill-color': ['get', 'color'],
                'fill-opacity': ['get', 'opacity'],
            },
        });
        map.addSource('tracking-marker-overview', {
            type: 'geojson',
            data: overviewData,
            cluster: true,
            clusterRadius: 44,
            clusterMaxZoom: 22,
            maxzoom: 24,
            clusterProperties: {
                selectedCount: ['+', ['get', 'selectedCount']],
            },
        });
        map.addLayer({
            id: 'tracking-marker-overview',
            type: 'circle',
            source: 'tracking-marker-overview',
            paint: {
                'circle-color': ['coalesce', ['get', 'color'], '#475569'],
                'circle-radius': [
                    'case',
                    ['has', 'point_count'],
                    [
                        'case',
                        ['>', ['coalesce', ['get', 'selectedCount'], 0], 0],
                        22,
                        20,
                    ],
                    [
                        'case',
                        ['>', ['coalesce', ['get', 'selectedCount'], 0], 0],
                        12,
                        9,
                    ],
                ],
                'circle-stroke-color': [
                    'case',
                    ['>', ['coalesce', ['get', 'selectedCount'], 0], 0],
                    '#806000',
                    '#ffffff',
                ],
                'circle-stroke-width': [
                    'case',
                    ['>', ['coalesce', ['get', 'selectedCount'], 0], 0],
                    3,
                    2,
                ],
                'circle-opacity': 0.9,
            },
            layout: { visibility: 'none' },
        });
        overviewSourceRef.current = map.getSource(
            'tracking-marker-overview',
        ) as GeoJSONSource;
        map.addLayer({
            id: 'tracking-marker-count',
            type: 'symbol',
            source: 'tracking-marker-overview',
            filter: ['has', 'point_count'],
            layout: {
                'text-field': ['get', 'point_count_abbreviated'],
                'text-size': 13,
                'text-allow-overlap': true,
                visibility: 'none',
            },
            paint: { 'text-color': '#ffffff' },
        });
        map.addLayer({
            id: 'tracking-accuracy-outline',
            type: 'line',
            source: 'tracking-accuracy',
            paint: {
                'line-color': ['get', 'color'],
                'line-opacity': 0.75,
                'line-width': 1,
                'line-dasharray': [2, 2],
            },
        });

        return () => {
            markersRef.current.forEach((marker) => marker.remove());
            markersRef.current = [];

            if (map.getLayer('tracking-accuracy-outline')) {
                map.removeLayer('tracking-accuracy-outline');
            }

            if (map.getLayer('tracking-accuracy-fill')) {
                map.removeLayer('tracking-accuracy-fill');
            }

            if (map.getSource('tracking-accuracy')) {
                map.removeSource('tracking-accuracy');
            }

            if (map.getLayer('tracking-marker-count')) {
                map.removeLayer('tracking-marker-count');
            }

            if (map.getLayer('tracking-marker-overview')) {
                map.removeLayer('tracking-marker-overview');
            }

            if (map.getSource('tracking-marker-overview')) {
                map.removeSource('tracking-marker-overview');
            }
        };
        // This effect intentionally creates one MapLibre source per map instance.
        // Data updates are handled below without rebuilding the map.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [map]);

    useEffect(() => {
        accuracySourceRef.current?.setData(accuracyData);
    }, [accuracyData]);

    useEffect(() => {
        overviewSourceRef.current?.setData(overviewData);

        if (map.getLayer('tracking-marker-overview')) {
            map.setLayoutProperty(
                'tracking-marker-overview',
                'visibility',
                locations.length > HTML_MARKER_THRESHOLD ? 'visible' : 'none',
            );
            map.setLayoutProperty(
                'tracking-marker-count',
                'visibility',
                locations.length > HTML_MARKER_THRESHOLD ? 'visible' : 'none',
            );
        }
    }, [locations.length, map, overviewData]);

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
    ]);

    useEffect(() => {
        markerSelectionRef.current = selected?.id ?? null;
        updateMarkerSelection(markersRef.current, markerSelectionRef.current);
    }, [locations, selected?.id]);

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
    }, [cameraWasRestored, map, prefersReducedMotion, selected]);

    return null;
}
