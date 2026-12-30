import { formatWhen } from '@/lib/formatters';
import { placeLabel } from '@/services/reverse-geocoder';
import type {
    AssetViewModel,
    LocationUpdateViewModel,
} from '@/types/workspace';

export function hasLocationCoordinates(
    location: LocationUpdateViewModel | null | undefined,
): location is LocationUpdateViewModel & {
    latitude: number;
    longitude: number;
} {
    return (
        location?.latitude !== null &&
        location?.latitude !== undefined &&
        location?.longitude !== null &&
        location?.longitude !== undefined
    );
}

export interface AssetLocationAnswer {
    kind: 'position' | 'job_site' | 'register' | 'none';
    /** Null when a position has no known address yet, or nothing is recorded. */
    place: string | null;
    /** Where the answer comes from and, for a position, how old it is. */
    source: string;
}

/** "just now", "12 min ago", "3 h ago"; the date once it is over a day old. */
export function formatAge(value: string, now: Date = new Date()): string {
    const minutes = Math.floor((now.getTime() - Date.parse(value)) / 60_000);

    if (minutes < 1) {
        return 'just now';
    }

    if (minutes < 60) {
        return `${minutes} min ago`;
    }

    return minutes < 1440
        ? `${Math.floor(minutes / 60)} h ago`
        : formatWhen(value, now);
}

/**
 * The one answer to "where is this unit" (FR-FLT-006). A job site counts only
 * when the server says the unit is there; an assignment alone is not a place.
 */
export function describeAssetLocation(
    asset: Pick<AssetViewModel, 'location'>,
    location: LocationUpdateViewModel | null | undefined,
    now: Date = new Date(),
): AssetLocationAnswer {
    if (hasLocationCoordinates(location)) {
        const reportedAt = location.captured_at ?? location.received_at;
        const isFromPhone =
            location.reported_via_phone ??
            ['mobile', 'field-mobile', 'field_mobile'].includes(
                location.source,
            );

        return {
            kind: 'position',
            place:
                location.place?.status === 'resolved'
                    ? placeLabel(location.place)
                    : null,
            source: `${isFromPhone ? 'Phone' : 'Tracker'} position, ${reportedAt ? formatAge(reportedAt, now) : 'time not recorded'}`,
        };
    }

    const site = location?.job?.site?.trim();

    if (site && location?.job?.at_site) {
        return { kind: 'job_site', place: site, source: 'Job site' };
    }

    const recorded = (location?.recorded_location ?? asset.location)?.trim();

    return recorded
        ? {
              kind: 'register',
              place: recorded,
              source: 'Asset register',
          }
        : { kind: 'none', place: null, source: 'Not recorded' };
}

/** For a map list: the unit has no pin, so say what else is known of it. */
export function describeUnmappedLocation(
    location: LocationUpdateViewModel,
): string {
    const where = describeAssetLocation({ location: null }, location);

    return where.kind === 'job_site' || where.kind === 'register'
        ? `No map position · ${where.source}: ${where.place}`
        : 'No map position';
}

export function getFleetLocationFreshnessLabel(
    location: LocationUpdateViewModel,
): string {
    if (hasLocationCoordinates(location)) {
        return location.freshness_status === 'fresh'
            ? 'Fresh location'
            : 'Last known location';
    }

    if (location.has_gps_report === false) {
        return 'No GPS report';
    }

    return location.freshness_label ?? 'Location unavailable';
}

export function getFleetLocationFreshnessDescription(
    location: LocationUpdateViewModel,
): string {
    if (hasLocationCoordinates(location)) {
        return location.freshness_status === 'fresh'
            ? 'Current position'
            : 'Last reported position; current position is unknown.';
    }

    if (location.recorded_location) {
        return `Recorded location: ${location.recorded_location}`;
    }

    return 'Coordinates unavailable';
}
