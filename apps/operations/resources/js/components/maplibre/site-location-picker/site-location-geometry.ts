/**
 * Creates a GeoJSON circle polygon for a given center coordinate and radius in meters
 */
export function createGeoJsonCircle(
    center: [number, number],
    radiusInMeters: number,
    points = 64,
) {
    const coords = {
        latitude: center[1],
        longitude: center[0],
    };

    const km = radiusInMeters / 1000;
    const coordinates: [number, number][] = [];
    const distanceX =
        km / (111.32 * Math.cos((coords.latitude * Math.PI) / 180));
    const distanceY = km / 110.574;

    for (let i = 0; i < points; i++) {
        const theta = (i / points) * (2 * Math.PI);
        const x = distanceX * Math.cos(theta);
        const y = distanceY * Math.sin(theta);

        coordinates.push([coords.longitude + x, coords.latitude + y]);
    }

    coordinates.push(coordinates[0]!);

    return {
        type: 'Feature' as const,
        geometry: {
            type: 'Polygon' as const,
            coordinates: [coordinates],
        },
        properties: {},
    };
}

/**
 * Calculates distance in meters between two lat/lon coordinates
 */
export function calculateDistanceMeters(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number,
): number {
    const R = 6371e3; // metres
    const φ1 = (lat1 * Math.PI) / 180;
    const φ2 = (lat2 * Math.PI) / 180;
    const Δφ = ((lat2 - lat1) * Math.PI) / 180;
    const Δλ = ((lon2 - lon1) * Math.PI) / 180;

    const a =
        Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
        Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c;
}
