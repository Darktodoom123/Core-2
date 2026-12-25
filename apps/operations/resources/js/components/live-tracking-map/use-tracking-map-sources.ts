import type { GeoJSONSource, Marker as MapLibreMarker } from 'maplibre-gl';
import { useEffect, useMemo, useRef } from 'react';
import { formatCoordinates } from '@/lib/coordinates';
import {
    circleFeature,
    featureCollection,
    pointFeature,
} from '../maplibre/geojson';
import { useMapLibre } from '../maplibre/maplibre-map';
import { createPopupCard, createWarehouseMarker } from '../maplibre/markers';
import { FOCHUN_WAREHOUSE } from '../maplibre/warehouse-location';
import { HTML_MARKER_THRESHOLD, freshnessColor, toLngLat } from './map-helpers';
import type { TrackingMapContentProps } from './tracking-map-content-props';

export function useTrackingMapSources({
    locations,
    selected,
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

    return {
        map,
        maplibregl,
        prefersReducedMotion,
        cameraWasRestored,
        markersRef,
        accuracySourceRef,
        overviewSourceRef,
        previousSelectedAssetKeyRef,
        hasInitializedSelectionRef,
        markerSelectionRef,
        accuracyData,
        overviewData,
    };
}

export type TrackingMapSourcesState = ReturnType<typeof useTrackingMapSources>;
