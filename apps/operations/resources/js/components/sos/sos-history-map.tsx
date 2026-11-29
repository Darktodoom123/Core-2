import { MapPinOff, Maximize2 } from 'lucide-react';
import type * as maplibregl from 'maplibre-gl';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { LngLat } from '@/components/maplibre/geojson';
import {
    circleFeature,
    featureCollection,
} from '@/components/maplibre/geojson';
import { MapLibreMap, useMapLibre } from '@/components/maplibre/maplibre-map';
import {
    createPopupCard,
    createSosMarker,
} from '@/components/maplibre/markers';
import { Button, EmptyState } from '@/components/ui';
import type { SosIncidentViewModel } from '@/types/workspace';
import type { MappedSosHistoryIncident } from './sos-helpers';
import {
    describeSosAccuracy,
    formatSosCoordinates,
    formatSosTimestamp,
    getMappedSosHistoryIncidents,
    humanizeSosValue,
} from './sos-helpers';

const ACCURACY_SOURCE_ID = 'sos-history-selected-accuracy-source';
const ACCURACY_FILL_LAYER_ID = 'sos-history-selected-accuracy-fill';
const ACCURACY_LINE_LAYER_ID = 'sos-history-selected-accuracy-line';
const EMPTY_COLLECTION = featureCollection([]);

export interface SosHistoryMapProps {
    incidents: SosIncidentViewModel[];
    selectedIncidentId: string | null;
    onSelectIncident: (incidentId: string) => void;
}

export function SosHistoryMap({
    incidents,
    selectedIncidentId,
    onSelectIncident,
}: SosHistoryMapProps) {
    const mappedIncidents = useMemo(
        () => getMappedSosHistoryIncidents(incidents),
        [incidents],
    );

    if (mappedIncidents.length === 0) {
        const hasPruned = incidents.some((incident) =>
            Boolean(incident.location_pruned_at),
        );

        return (
            <div className="rounded-xl border border-line bg-surface p-4">
                <EmptyState
                    compact
                    icon={MapPinOff}
                    title="No retained trigger coordinates match your filter"
                    message={
                        hasPruned
                            ? 'Matching incidents either lacked GPS fixes at trigger time or had coordinates pruned after the 30-day retention window (BR-SOS-008). Closure details remain in the list.'
                            : 'None of the matching past incidents have recorded GPS coordinates. Select any record in the Past incidents list to review closure details.'
                    }
                />
            </div>
        );
    }

    const focusItem =
        mappedIncidents.find(
            (item) => item.incident.id === selectedIncidentId,
        ) ?? mappedIncidents[0];
    const initialCenter: LngLat = [focusItem.longitude, focusItem.latitude];

    return (
        <div className="relative h-[340px] overflow-hidden rounded-xl border border-line bg-surface md:h-[400px]">
            <MapLibreMap
                center={initialCenter}
                zoom={13}
                className="h-full w-full"
                ariaLabel={`SOS trigger history map showing ${mappedIncidents.length} incidents`}
            >
                <SosHistoryMapContent
                    mappedIncidents={mappedIncidents}
                    selectedIncidentId={selectedIncidentId}
                    onSelectIncident={onSelectIncident}
                />
            </MapLibreMap>
        </div>
    );
}

interface SosHistoryMapContentProps {
    mappedIncidents: MappedSosHistoryIncident[];
    selectedIncidentId: string | null;
    onSelectIncident: (incidentId: string) => void;
}

function createHistoryPopupNode(item: MappedSosHistoryIncident): HTMLElement {
    const { incident, latitude, longitude } = item;
    const isResolved = incident.status.value === 'resolved';
    const closedAt = incident.resolved_at ?? incident.cancelled_at;
    const outcomeSummary = isResolved
        ? (incident.resolution_code_label ??
          (incident.resolution_code
              ? humanizeSosValue(incident.resolution_code)
              : 'Resolved'))
        : 'False alarm';
    const accuracy = describeSosAccuracy(
        incident.location?.accuracy_metres ?? null,
    );
    const locationName =
        incident.location?.place?.primary ??
        incident.location?.context ??
        undefined;

    return createPopupCard({
        title: incident.worker.name,
        subtitle: `${humanizeSosValue(incident.category.value)}${incident.dispatch ? ` · ${incident.dispatch.reference}` : ''}`,
        status: incident.status.label,
        statusTone: isResolved ? 'success' : 'neutral',
        fields: [
            {
                label: 'Triggered',
                value: formatSosTimestamp(incident.received_at),
            },
            {
                label: 'Closed',
                value: formatSosTimestamp(closedAt),
            },
            {
                label: 'Outcome',
                value: outcomeSummary,
            },
            {
                label: 'GPS accuracy',
                value: `${accuracy.label} (${accuracy.quality})`,
            },
        ],
        locationName,
        coordinateText: formatSosCoordinates(latitude, longitude),
        onCopyCoordinates: (button) => {
            void navigator.clipboard?.writeText(`${latitude}, ${longitude}`);
            button.textContent = 'Copied';
        },
    });
}

function SosHistoryMapContent({
    mappedIncidents,
    selectedIncidentId,
    onSelectIncident,
}: SosHistoryMapContentProps) {
    const { map, maplibregl, prefersReducedMotion } = useMapLibre();
    const onSelectRef = useRef(onSelectIncident);
    const selectedIdRef = useRef(selectedIncidentId);

    useEffect(() => {
        onSelectRef.current = onSelectIncident;
    }, [onSelectIncident]);

    useEffect(() => {
        selectedIdRef.current = selectedIncidentId;
    }, [selectedIncidentId]);

    const popupRef = useRef<maplibregl.Popup | null>(null);
    const lastFitKeyRef = useRef<string | null>(null);
    const lastCenteredIdRef = useRef<string | null>(selectedIncidentId);

    const filterKey = useMemo(
        () => mappedIncidents.map((item) => item.incident.id).join('|'),
        [mappedIncidents],
    );

    const openIncidentPopup = useCallback(
        (item: MappedSosHistoryIncident) => {
            popupRef.current?.remove();
            popupRef.current = new maplibregl.Popup({
                closeButton: true,
                closeOnClick: true,
                offset: 28,
                maxWidth: '320px',
            })
                .setLngLat([item.longitude, item.latitude])
                .setDOMContent(createHistoryPopupNode(item))
                .addTo(map);
        },
        [map, maplibregl],
    );

    const fitAllPins = useCallback(() => {
        if (mappedIncidents.length === 0) {
            return;
        }

        const duration = prefersReducedMotion ? 0 : 450;

        if (mappedIncidents.length === 1) {
            const [only] = mappedIncidents;
            map.easeTo({
                center: [only.longitude, only.latitude],
                zoom: 15,
                duration,
            });

            return;
        }

        const bounds = new maplibregl.LngLatBounds();

        for (const item of mappedIncidents) {
            bounds.extend([item.longitude, item.latitude]);
        }

        map.fitBounds(bounds, {
            padding: { top: 64, right: 56, bottom: 56, left: 56 },
            maxZoom: 15,
            duration,
        });
    }, [map, maplibregl, mappedIncidents, prefersReducedMotion]);

    // Mount and refresh markers when the filtered mapped set changes.
    useEffect(() => {
        const cleanups: Array<() => void> = [];

        for (const item of mappedIncidents) {
            const isSelected = item.incident.id === selectedIdRef.current;
            const element = createSosMarker({
                status: item.incident.status.value,
                label: `${item.incident.worker.name} — ${item.incident.status.label} SOS (${formatSosTimestamp(item.incident.received_at)})`,
                prefersReducedMotion,
                isSelected,
            });
            element.setAttribute('data-sos-incident-id', item.incident.id);
            element.style.zIndex = isSelected ? '20' : '';

            const handleClick = () => {
                lastCenteredIdRef.current = item.incident.id;
                onSelectRef.current(item.incident.id);
                openIncidentPopup(item);
            };

            element.addEventListener('click', handleClick);

            const marker = new maplibregl.Marker({
                element,
                anchor: 'bottom',
            })
                .setLngLat([item.longitude, item.latitude])
                .addTo(map);

            cleanups.push(() => {
                element.removeEventListener('click', handleClick);
                marker.remove();
            });
        }

        if (lastFitKeyRef.current !== filterKey) {
            lastFitKeyRef.current = filterKey;
            lastCenteredIdRef.current = selectedIdRef.current;
            fitAllPins();
        }

        return () => {
            popupRef.current?.remove();
            popupRef.current = null;

            for (const cleanup of cleanups) {
                cleanup();
            }
        };
    }, [
        filterKey,
        fitAllPins,
        map,
        maplibregl,
        mappedIncidents,
        openIncidentPopup,
        prefersReducedMotion,
    ]);

    // Synchronize selected pin visual state, accuracy halo, and camera focus.
    useEffect(() => {
        const markerButtons = map
            .getContainer()
            .querySelectorAll<HTMLButtonElement>('[data-sos-incident-id]');

        markerButtons.forEach((button) => {
            const selected =
                button.getAttribute('data-sos-incident-id') ===
                selectedIncidentId;
            button.setAttribute('data-selected', selected ? 'true' : 'false');
            button.setAttribute('aria-pressed', selected ? 'true' : 'false');
            button.style.zIndex = selected ? '20' : '';
        });

        const selectedItem =
            mappedIncidents.find(
                (item) => item.incident.id === selectedIncidentId,
            ) ?? null;

        if (selectedItem && lastCenteredIdRef.current !== selectedIncidentId) {
            lastCenteredIdRef.current = selectedIncidentId;
            map.easeTo({
                center: [selectedItem.longitude, selectedItem.latitude],
                zoom: Math.max(map.getZoom(), 14),
                duration: prefersReducedMotion ? 0 : 350,
            });
            openIncidentPopup(selectedItem);
        } else if (!selectedItem) {
            lastCenteredIdRef.current = null;
            popupRef.current?.remove();
            popupRef.current = null;
        }

        const rawAccuracy = selectedItem?.incident.location?.accuracy_metres;
        const clampedAccuracy =
            rawAccuracy !== null &&
            rawAccuracy !== undefined &&
            Number.isFinite(Number(rawAccuracy)) &&
            Number(rawAccuracy) > 0
                ? Math.max(10, Math.min(Number(rawAccuracy), 2000))
                : null;
        const isResolved = selectedItem?.incident.status.value === 'resolved';
        const accuracyColor = isResolved ? '#067647' : '#475467';
        const accuracyData =
            selectedItem && clampedAccuracy !== null
                ? featureCollection([
                      circleFeature(
                          [selectedItem.longitude, selectedItem.latitude],
                          clampedAccuracy,
                      ),
                  ])
                : EMPTY_COLLECTION;

        const applyAccuracyLayer = () => {
            if (!map.getStyle()) {
                return;
            }

            const existingSource = map.getSource(ACCURACY_SOURCE_ID) as
                maplibregl.GeoJSONSource | undefined;

            if (existingSource) {
                existingSource.setData(accuracyData);
            } else {
                map.addSource(ACCURACY_SOURCE_ID, {
                    type: 'geojson',
                    data: accuracyData,
                });
            }

            if (!map.getLayer(ACCURACY_FILL_LAYER_ID)) {
                map.addLayer({
                    id: ACCURACY_FILL_LAYER_ID,
                    type: 'fill',
                    source: ACCURACY_SOURCE_ID,
                    paint: {
                        'fill-color': accuracyColor,
                        'fill-opacity': 0.14,
                    },
                });
            } else {
                map.setPaintProperty(
                    ACCURACY_FILL_LAYER_ID,
                    'fill-color',
                    accuracyColor,
                );
            }

            if (!map.getLayer(ACCURACY_LINE_LAYER_ID)) {
                map.addLayer({
                    id: ACCURACY_LINE_LAYER_ID,
                    type: 'line',
                    source: ACCURACY_SOURCE_ID,
                    paint: {
                        'line-color': accuracyColor,
                        'line-opacity': 0.65,
                        'line-width': 1.75,
                        'line-dasharray': [2, 2],
                    },
                });
            } else {
                map.setPaintProperty(
                    ACCURACY_LINE_LAYER_ID,
                    'line-color',
                    accuracyColor,
                );
            }
        };

        if (map.isStyleLoaded()) {
            applyAccuracyLayer();
        } else {
            map.once('load', applyAccuracyLayer);
        }

        return () => {
            map.off('load', applyAccuracyLayer);
        };
    }, [
        map,
        mappedIncidents,
        openIncidentPopup,
        prefersReducedMotion,
        selectedIncidentId,
    ]);

    // Remove the accuracy source/layers on map unmount.
    useEffect(() => {
        return () => {
            if (!map.getStyle()) {
                return;
            }

            if (map.getLayer(ACCURACY_LINE_LAYER_ID)) {
                map.removeLayer(ACCURACY_LINE_LAYER_ID);
            }

            if (map.getLayer(ACCURACY_FILL_LAYER_ID)) {
                map.removeLayer(ACCURACY_FILL_LAYER_ID);
            }

            if (map.getSource(ACCURACY_SOURCE_ID)) {
                map.removeSource(ACCURACY_SOURCE_ID);
            }
        };
    }, [map]);

    return (
        <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-wrap items-start justify-between gap-2">
            <div
                className="pointer-events-auto inline-flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface/95 px-2.5 py-1.5 text-xs text-ink shadow-xs backdrop-blur-xs"
                role="note"
                aria-label="SOS pin status legend"
            >
                <span className="inline-flex items-center gap-1.5 font-medium">
                    <span
                        className="h-2.5 w-2.5 rounded-full bg-emerald-700 ring-2 ring-white"
                        aria-hidden="true"
                    />
                    Resolved
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-ink-soft">
                    <span
                        className="h-2.5 w-2.5 rounded-full bg-slate-600 ring-2 ring-white"
                        aria-hidden="true"
                    />
                    False alarm
                </span>
            </div>
            <Button
                type="button"
                variant="secondary"
                size="sm"
                className="pointer-events-auto shadow-xs"
                onClick={fitAllPins}
            >
                <Maximize2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                Fit all pins
            </Button>
        </div>
    );
}
