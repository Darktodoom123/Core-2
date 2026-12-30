export const NO_SCHEDULED_TIME_LABEL = 'No scheduled time';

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
