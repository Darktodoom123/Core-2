import type { Marker as MapLibreMarker } from 'maplibre-gl';
import { useEffect, useMemo } from 'react';
import type { LngLat } from '@/components/maplibre/geojson';
import { lineStringFeature } from '@/components/maplibre/geojson';
import { MapLibreMap, useMapLibre } from '@/components/maplibre/maplibre-map';
import { createTripEndpointMarker } from '@/components/maplibre/markers';
import { FOCHUN_WAREHOUSE } from '@/components/maplibre/warehouse-location';
import type { AssetTripHistory } from '@/components/workspace/fleet/asset-trip-history';
import { formatDateTime } from '@/lib/formatters';

const ROUTE_SOURCE_ID = 'asset-trip-route';
const ROUTE_LAYER_ID = 'asset-trip-route-line';
// Literal hex: MapLibre paint values cannot read CSS custom properties.
const ROUTE_COLOUR = '#2563EB';
const FIT_PADDING = 40;
const ROUTE_ZOOM = 13;
const FIT_DURATION_MS = 500;

export interface AssetTripHistoryMapProps {
    trip: AssetTripHistory;
    assetLabel: string;
}

/** Route of one asset day: a line through the positions, with start and end markers. */
export default function AssetTripHistoryMap({
    trip,
    assetLabel,
}: AssetTripHistoryMapProps) {
    const coordinates = useMemo(
        () =>
            trip.points.map((point): LngLat => [
                point.longitude,
                point.latitude,
            ]),
        [trip.points],
    );
    const center: LngLat = coordinates[0] ?? FOCHUN_WAREHOUSE.position;

    return (
        <MapLibreMap
            className="h-72 md:h-96"
            center={center}
            zoom={ROUTE_ZOOM}
            ariaLabel={`Route of ${assetLabel} on ${trip.date}`}
        >
            <TripRouteLayer trip={trip} coordinates={coordinates} />
        </MapLibreMap>
    );
}

function TripRouteLayer({
    trip,
    coordinates,
}: {
    trip: AssetTripHistory;
    coordinates: LngLat[];
}) {
    const { map, maplibregl, prefersReducedMotion } = useMapLibre();

    useEffect(() => {
        if (coordinates.length === 0) {
            return;
        }

        const markers: MapLibreMarker[] = [];
        const hasLine = coordinates.length > 1;

        if (hasLine) {
            map.addSource(ROUTE_SOURCE_ID, {
                type: 'geojson',
                data: lineStringFeature(coordinates),
            });
            map.addLayer({
                id: ROUTE_LAYER_ID,
                type: 'line',
                source: ROUTE_SOURCE_ID,
                layout: { 'line-join': 'round', 'line-cap': 'round' },
                paint: { 'line-color': ROUTE_COLOUR, 'line-width': 4 },
            });
        }

        const addEndpoint = (
            kind: 'start' | 'end',
            position: LngLat,
            capturedAt: string,
        ) => {
            const element = createTripEndpointMarker({
                kind,
                label: `${kind === 'start' ? 'Trip start' : 'Trip end'} at ${formatDateTime(capturedAt)}`,
            });
            markers.push(
                new maplibregl.Marker({ element })
                    .setLngLat(position)
                    .addTo(map),
            );
        };

        if (trip.start) {
            addEndpoint('start', coordinates[0], trip.start.captured_at);
        }

        if (hasLine && trip.end) {
            addEndpoint(
                'end',
                coordinates[coordinates.length - 1],
                trip.end.captured_at,
            );
        }

        if (hasLine) {
            fitRoute(map, coordinates, prefersReducedMotion);
        } else {
            map.easeTo({
                center: coordinates[0],
                zoom: ROUTE_ZOOM,
                duration: 0,
            });
        }

        return () => {
            markers.forEach((marker) => marker.remove());

            if (!map.getStyle()) {
                return;
            }

            if (map.getLayer(ROUTE_LAYER_ID)) {
                map.removeLayer(ROUTE_LAYER_ID);
            }

            if (map.getSource(ROUTE_SOURCE_ID)) {
                map.removeSource(ROUTE_SOURCE_ID);
            }
        };
    }, [coordinates, map, maplibregl, prefersReducedMotion, trip]);

    return null;
}

function fitRoute(
    map: ReturnType<typeof useMapLibre>['map'],
    coordinates: LngLat[],
    prefersReducedMotion: boolean,
): void {
    const lngs = coordinates.map(([lng]) => lng);
    const lats = coordinates.map(([, lat]) => lat);
    const southWest: LngLat = [Math.min(...lngs), Math.min(...lats)];
    const northEast: LngLat = [Math.max(...lngs), Math.max(...lats)];

    map.fitBounds([southWest, northEast], {
        padding: FIT_PADDING,
        duration: prefersReducedMotion ? 0 : FIT_DURATION_MS,
    });
}
