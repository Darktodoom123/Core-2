/** Weekly utilization for one asset (FR-AST-006), as returned by the utilization endpoint. */
export interface AssetUtilization {
    asset_id: number;
    week_start: string;
    week_end: string;
    timezone: string;
    measured_until: string;
    utilized_minutes: number;
    scheduled_minutes: number;
    utilization_percent: number | null;
    utilization_capped: boolean;
}

export const NO_SCHEDULED_TIME_LABEL = 'No scheduled time';

export function assetUtilizationUrl(assetId: number): string {
    return `/operations/assets/${assetId}/utilization`;
}

/** "No scheduled time" for null, "100%" for whole numbers, otherwise one decimal such as "62.5%". */
export function formatUtilizationPercent(percent: number | null): string {
    if (percent === null || !Number.isFinite(percent)) {
        return NO_SCHEDULED_TIME_LABEL;
    }

    return Number.isInteger(percent) ? `${percent}%` : `${percent.toFixed(1)}%`;
}

/** Minutes as "5h 00m". Negative and non-finite values read as zero. */
export function formatUsageMinutes(minutes: number): string {
    const safeMinutes =
        Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes) : 0;
    const hours = Math.floor(safeMinutes / 60);
    const remainder = String(safeMinutes % 60).padStart(2, '0');

    return `${hours}h ${remainder}m`;
}

function isNumberOrNull(value: unknown): value is number | null {
    return (
        value === null || (typeof value === 'number' && Number.isFinite(value))
    );
}

export function isAssetUtilization(
    body: unknown,
): body is { data: AssetUtilization } {
    if (typeof body !== 'object' || body === null || !('data' in body)) {
        return false;
    }

    const data = (body as { data: unknown }).data;

    if (typeof data !== 'object' || data === null) {
        return false;
    }

    const candidate = data as Record<string, unknown>;

    return (
        typeof candidate.asset_id === 'number' &&
        typeof candidate.week_start === 'string' &&
        typeof candidate.week_end === 'string' &&
        typeof candidate.utilized_minutes === 'number' &&
        typeof candidate.scheduled_minutes === 'number' &&
        isNumberOrNull(candidate.utilization_percent) &&
        typeof candidate.utilization_capped === 'boolean'
    );
}
