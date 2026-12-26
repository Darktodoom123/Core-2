import type { Marker as MapLibreMarker } from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import type { LngLat } from '../geojson';
import { useMapLibre } from '../maplibre-map';
import { createGeoJsonCircle } from './site-location-geometry';
import {
    buildCraneSlotMarkerElement,
    buildSinglePinMarkerElement,
} from './site-location-markers';
import type { PinnedSlotData } from './site-location-types';

/**
 * MapLibre layer rendering interactive slot markers and dynamic Jib Radius GeoJSON
 */
export function MultiSlotMapLayer({
    slots,
    selectedSlotId,
    singlePosition,
    targetFlyTo,
    showJibRadius,
    onPinDrop,
    onSelectSlot,
}: {
    slots: PinnedSlotData[];
    selectedSlotId: string | null;
    singlePosition: [number, number] | null;
    targetFlyTo: { center: LngLat; zoom: number } | null;
    showJibRadius: boolean;
    onPinDrop: (lat: number, lon: number) => void;
    onSelectSlot: (slotId: string) => void;
}) {
    const { map, maplibregl } = useMapLibre();
    const markersMapRef = useRef<Map<string, MapLibreMarker>>(new Map());

    // Handle camera fly-to
    useEffect(() => {
        if (targetFlyTo) {
            map.flyTo({
                center: targetFlyTo.center,
                zoom: targetFlyTo.zoom,
                essential: true,
                duration: 1200,
            });
        }
    }, [map, targetFlyTo]);

    // Attach click event on map to drop or update the active slot pin
    useEffect(() => {
        const handleClick = (e: { lngLat: { lng: number; lat: number } }) => {
            const lat = Number(e.lngLat.lat.toFixed(7));
            const lon = Number(e.lngLat.lng.toFixed(7));

            onPinDrop(lat, lon);
        };

        map.on('click', handleClick);

        return () => {
            map.off('click', handleClick);
        };
    }, [map, onPinDrop]);

    // Render Jib Radius Circles via MapLibre GeoJSON layers
    useEffect(() => {
        const sourceId = 'tower-crane-jib-radiuses';
        const fillLayerId = 'tower-crane-jib-fill';
        const lineLayerId = 'tower-crane-jib-line';

        const features = [];

        if (showJibRadius) {
            if (slots.length > 0) {
                for (const slot of slots) {
                    if (
                        slot.latitude !== null &&
                        slot.longitude !== null &&
                        slot.jibRadiusMeters > 0
                    ) {
                        features.push(
                            createGeoJsonCircle(
                                [slot.longitude, slot.latitude],
                                slot.jibRadiusMeters,
                            ),
                        );
                    }
                }
            } else if (singlePosition) {
                features.push(createGeoJsonCircle(singlePosition, 60));
            }
        }

        const geojsonData = {
            type: 'FeatureCollection' as const,
            features,
        };

        const updateLayers = () => {
            const existingSource = map.getSource(sourceId) as
                { setData: (data: typeof geojsonData) => void } | undefined;

            if (existingSource) {
                existingSource.setData(geojsonData);
            } else {
                map.addSource(sourceId, {
                    type: 'geojson',
                    data: geojsonData,
                });

                map.addLayer({
                    id: fillLayerId,
                    type: 'fill',
                    source: sourceId,
                    paint: {
                        'fill-color': '#2563EB',
                        'fill-opacity': 0.15,
                    },
                });

                map.addLayer({
                    id: lineLayerId,
                    type: 'line',
                    source: sourceId,
                    paint: {
                        'line-color': '#2563EB',
                        'line-width': 1.8,
                        'line-dasharray': [3, 2],
                    },
                });
            }
        };

        if (map.isStyleLoaded()) {
            updateLayers();
        } else {
            map.once('styledata', updateLayers);
        }

        return () => {
            map.off('styledata', updateLayers);

            if (map.getLayer(lineLayerId)) {
                map.removeLayer(lineLayerId);
            }

            if (map.getLayer(fillLayerId)) {
                map.removeLayer(fillLayerId);
            }

            if (map.getSource(sourceId)) {
                map.removeSource(sourceId);
            }
        };
    }, [map, showJibRadius, singlePosition, slots]);

    // Render Markers for each slot
    useEffect(() => {
        const markersMap = markersMapRef.current;
        const activeMarkerKeys = new Set<string>();

        if (slots.length > 0) {
            slots.forEach((slot) => {
                if (slot.latitude === null || slot.longitude === null) {
                    return;
                }

                const key = `slot-${slot.id}`;

                activeMarkerKeys.add(key);

                const isSelected = selectedSlotId === slot.id;
                const pos: [number, number] = [slot.longitude, slot.latitude];

                let marker = markersMap.get(key);

                if (!marker) {
                    const el = buildCraneSlotMarkerElement(slot, isSelected);

                    marker = new maplibregl.Marker({
                        element: el,
                        draggable: true,
                    })
                        .setLngLat(pos)
                        .addTo(map);

                    el.addEventListener('click', (ev) => {
                        ev.stopPropagation();
                        onSelectSlot(slot.id);
                    });

                    marker.on('dragend', () => {
                        const lngLat = marker?.getLngLat();

                        if (lngLat) {
                            onSelectSlot(slot.id);
                            onPinDrop(
                                Number(lngLat.lat.toFixed(7)),
                                Number(lngLat.lng.toFixed(7)),
                            );
                        }
                    });

                    markersMap.set(key, marker);
                } else {
                    marker.setLngLat(pos);
                    const labelDiv = marker
                        .getElement()
                        .querySelector(
                            '[data-slot-badge]',
                        ) as HTMLElement | null;

                    if (labelDiv) {
                        labelDiv.style.backgroundColor = isSelected
                            ? '#1D4ED8'
                            : '#2563EB';
                        labelDiv.style.border = isSelected
                            ? '2px solid #FFFFFF'
                            : 'none';
                    }
                }
            });
        } else if (singlePosition) {
            const key = 'master-single-pin';

            activeMarkerKeys.add(key);

            let marker = markersMap.get(key);

            if (!marker) {
                const el = buildSinglePinMarkerElement();

                marker = new maplibregl.Marker({
                    element: el,
                    draggable: true,
                })
                    .setLngLat(singlePosition)
                    .addTo(map);

                marker.on('dragend', () => {
                    const lngLat = marker?.getLngLat();

                    if (lngLat) {
                        onPinDrop(
                            Number(lngLat.lat.toFixed(7)),
                            Number(lngLat.lng.toFixed(7)),
                        );
                    }
                });

                markersMap.set(key, marker);
            } else {
                marker.setLngLat(singlePosition);
            }
        }

        markersMap.forEach((marker, k) => {
            if (!activeMarkerKeys.has(k)) {
                marker.remove();
                markersMap.delete(k);
            }
        });

        return () => {
            markersMap.forEach((marker) => marker.remove());
            markersMap.clear();
        };
    }, [
        map,
        maplibregl,
        onPinDrop,
        onSelectSlot,
        selectedSlotId,
        singlePosition,
        slots,
    ]);

    return null;
}
