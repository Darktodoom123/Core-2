export interface AssetTripPoint {
    latitude: number;
    longitude: number;
    captured_at: string;
    speed: number | null;
}

export interface AssetTripEndpoint {
    latitude: number;
    longitude: number;
    captured_at: string;
}

export interface AssetTripStop {
    latitude: number;
    longitude: number;
    arrived_at: string;
    departed_at: string;
    duration_seconds: number;
}

export interface AssetTripHistory {
    asset_id: number;
    date: string;
    timezone: string;
    retention_days: number;
    point_count: number;
    points: AssetTripPoint[];
    start: AssetTripEndpoint | null;
    end: AssetTripEndpoint | null;
    stops: AssetTripStop[];
    distance_metres: number;
    truncated: boolean;
}

export const TRIP_TIMEZONE = 'Asia/Manila';

/** Today's calendar date (YYYY-MM-DD) in Philippine time, the business day for trips. */
export function businessToday(now: Date = new Date()): string {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: TRIP_TIMEZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(now);
}

/** The oldest day that can be chosen: today minus the retention window. */
export function earliestTripDate(today: string, retentionDays = 30): string {
    // Calendar arithmetic only: no time-zone offset is involved, and Date.UTC
    // normalises negative day numbers across month and year boundaries.
    const [year, month, day] = today.split('-').map(Number);
    const earliest = new Date(Date.UTC(year, month - 1, day - retentionDays));

    return earliest.toISOString().slice(0, 10);
}

/** Short duration for a stop, for example "12 min" or "1h 05m". */
export function formatStopDuration(seconds: number): string {
    const minutes = Math.max(0, Math.round(seconds / 60));

    if (minutes < 60) {
        return `${minutes} min`;
    }

    return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
}

export function tripHistoryUrl(assetId: number, date: string): string {
    return `/operations/assets/${assetId}/location-history?date=${date}`;
}
