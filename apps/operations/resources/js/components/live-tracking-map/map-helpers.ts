import type { Marker as MapLibreMarker } from 'maplibre-gl';
import type {
    LocationUpdateViewModel,
    SosIncidentViewModel,
} from '@/types/workspace';
import type { LngLat } from '../maplibre/geojson';
import { getSosMarkerPosition } from '../maplibre/markers';
import { FOCHUN_WAREHOUSE } from '../maplibre/warehouse-location';

export const DEFAULT_ZOOM = 11;
export const HTML_MARKER_THRESHOLD = 250;

export const EMPTY_SOS_INCIDENTS: SosIncidentViewModel[] = [];

/**
 * Map position of a unit. Callers pass only units with a real fix (see
 * hasLocationCoordinates); a unit without GPS is never drawn anywhere.
 */
export function toLngLat(location: LocationUpdateViewModel): LngLat {
    return [location.longitude as number, location.latitude as number];
}

export function findSosIncidentForLocation(
    location: LocationUpdateViewModel,
    incidents: SosIncidentViewModel[],
): SosIncidentViewModel | undefined {
    return incidents.find(
        (incident) => incident.worker.id === location.user.id,
    );
}

export function averageSosPosition(
    incidents: SosIncidentViewModel[],
    locations: LocationUpdateViewModel[] = [],
): LngLat {
    const coordinates = incidents.flatMap((incident) => {
        const location = locations.find(
            (candidate) => candidate.user.id === incident.worker.id,
        );
        const assetLocation = incident.asset?.id
            ? locations.find(
                  (candidate) => candidate.asset?.id === incident.asset?.id,
              )
            : undefined;
        const position = getSosMarkerPosition(
            incident,
            location,
            assetLocation,
        );

        return position ? [position] : [];
    });

    if (coordinates.length === 0) {
        return FOCHUN_WAREHOUSE.position;
    }

    return [
        coordinates.reduce((sum, coordinate) => sum + coordinate[0], 0) /
            coordinates.length,
        coordinates.reduce((sum, coordinate) => sum + coordinate[1], 0) /
            coordinates.length,
    ];
}

export function averagePosition(locations: LocationUpdateViewModel[]): LngLat {
    // Nothing to show yet: start on the company yard, a real fixed facility.
    if (locations.length === 0) {
        return FOCHUN_WAREHOUSE.position;
    }

    return [
        locations.reduce(
            (sum, location) => sum + (location.longitude ?? 0),
            0,
        ) / locations.length,
        locations.reduce((sum, location) => sum + (location.latitude ?? 0), 0) /
            locations.length,
    ];
}

const MAP_FRESHNESS_COLORS: Record<
    LocationUpdateViewModel['freshness_status'],
    string
> = {
    fresh: '#15803d',
    delayed: '#806000',
    stale: '#dc2626',
    offline: '#64748b',
};

export function freshnessColor(
    status: LocationUpdateViewModel['freshness_status'],
): string {
    return MAP_FRESHNESS_COLORS[status];
}

export function updateMarkerSelection(
    markers: MapLibreMarker[],
    selectedId: number | null,
): void {
    for (const marker of markers) {
        const element = marker.getElement();
        const selected =
            selectedId !== null &&
            (element.dataset.locationIds ?? '')
                .split(',')
                .includes(String(selectedId));
        element.dataset.selected = String(selected);
        element.setAttribute('aria-pressed', String(selected));
    }
}

export function updateLargeFleetMarkerCount(
    element: HTMLElement,
    markerCount: number,
    hasOverviewCount: boolean,
    hasSos: boolean,
): void {
    if (element.classList.contains('maplibre-marker-group')) {
        const countElement = element.querySelector<HTMLElement>(
            '.maplibre-marker-group__count',
        );

        if (countElement) {
            countElement.textContent = String(markerCount);
        }

        element.setAttribute(
            'aria-label',
            `${markerCount} units in this area${hasSos ? '. Includes SOS incidents' : ''}. Select a unit`,
        );

        return;
    }

    if (!hasSos) {
        return;
    }

    const indicator = element.querySelector<HTMLElement>(
        '.maplibre-sos-marker__indicator',
    );

    if (!indicator) {
        return;
    }

    let countElement = indicator.querySelector<HTMLElement>(
        '.maplibre-sos-marker__overlap-count',
    );

    if (hasOverviewCount) {
        if (!countElement) {
            countElement = document.createElement('span');
            countElement.className = 'maplibre-sos-marker__overlap-count';
            indicator.appendChild(countElement);
        }

        countElement.textContent = ` · ${markerCount}`;
        element.dataset.sosBaseAriaLabel ??=
            element.getAttribute('aria-label') ?? 'SOS marker';
        element.setAttribute(
            'aria-label',
            `${element.dataset.sosBaseAriaLabel}. ${markerCount} units in this area`,
        );
        element.dataset.overlapCount = String(markerCount);

        return;
    }

    countElement?.remove();
    delete element.dataset.overlapCount;

    if (element.dataset.sosBaseAriaLabel) {
        element.setAttribute('aria-label', element.dataset.sosBaseAriaLabel);
    }
}
