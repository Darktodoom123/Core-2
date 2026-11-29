import type { SosLocationSnapshot } from '../../types/index';

/** How often the fix is refreshed while the sheet is open. */
export const LOCATION_REFRESH_MS = 10_000;
// A newer fix replaces the current one unless it is much coarser; within this
// window the more accurate of the two wins.
const LOCATION_PREFER_WINDOW_MS = 30_000;

export function preferLocationFix(
    current: SosLocationSnapshot | null,
    next: SosLocationSnapshot,
): SosLocationSnapshot {
    if (!current) {
        return next;
    }

    const ageGap =
        Date.parse(next.captured_at) - Date.parse(current.captured_at);
    const currentAccuracy = current.accuracy_metres ?? Number.POSITIVE_INFINITY;
    const nextAccuracy = next.accuracy_metres ?? Number.POSITIVE_INFINITY;

    if (
        Number.isFinite(ageGap) &&
        ageGap < LOCATION_PREFER_WINDOW_MS &&
        currentAccuracy < nextAccuracy
    ) {
        return current;
    }

    return next;
}
