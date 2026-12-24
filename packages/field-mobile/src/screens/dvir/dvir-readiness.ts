import type { DvirReadinessStatus } from '../../components/home/unit-card';

export interface ServerDvirReadinessRecord {
    type?: unknown;
    inspection_type?: unknown;
    asset_code?: unknown;
    operational_asset_id?: unknown;
    has_defects?: unknown;
    critical_defects_count?: unknown;
    completed_at?: unknown;
}

export interface DvirReadinessOptions {
    assetCode?: string | null;
    assetId?: number | null;
    /** Start of the active shift, if earlier than today (overnight shifts). */
    shiftStartedAt?: string | null;
    now?: Date;
}

function recordType(record: ServerDvirReadinessRecord): string | null {
    if (typeof record.type === 'string') {
        return record.type;
    }

    if (typeof record.inspection_type === 'string') {
        return record.inspection_type;
    }

    return null;
}

function recordHasDefects(record: ServerDvirReadinessRecord): boolean {
    if (record.has_defects === true) {
        return true;
    }

    const criticalCount = Number(record.critical_defects_count ?? 0);

    return Number.isFinite(criticalCount) && criticalCount > 0;
}

function matchesAsset(
    record: ServerDvirReadinessRecord,
    assetId?: number | null,
    assetCode?: string | null,
): boolean {
    if (
        assetId !== null &&
        assetId !== undefined &&
        record.operational_asset_id !== null &&
        record.operational_asset_id !== undefined
    ) {
        return Number(record.operational_asset_id) === assetId;
    }

    if (assetCode && typeof record.asset_code === 'string') {
        return record.asset_code === assetCode;
    }

    return false;
}

/**
 * Derives the Home DVIR readiness status (`cleared`, `defect`, `pending`) for
 * the operator's active asset from server-confirmed DVIR inspections.
 */
export function deriveDvirStatusFromInspections(
    inspections: readonly ServerDvirReadinessRecord[],
    {
        assetCode,
        assetId,
        shiftStartedAt,
        now = new Date(),
    }: DvirReadinessOptions,
): DvirReadinessStatus {
    if (!assetCode && (assetId === null || assetId === undefined)) {
        return 'pending';
    }

    const startOfTodayMs = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
    ).getTime();
    const shiftStartMs = shiftStartedAt
        ? Date.parse(shiftStartedAt)
        : Number.NaN;
    const cutoffMs = Number.isFinite(shiftStartMs)
        ? Math.min(startOfTodayMs, shiftStartMs)
        : startOfTodayMs;

    const matching = inspections
        .filter((record) => {
            if (!matchesAsset(record, assetId, assetCode)) {
                return false;
            }

            if (typeof record.completed_at !== 'string') {
                return false;
            }

            const completedMs = Date.parse(record.completed_at);

            return Number.isFinite(completedMs) && completedMs >= cutoffMs;
        })
        .sort((a, b) => {
            const aTime = Date.parse(String(a.completed_at ?? ''));
            const bTime = Date.parse(String(b.completed_at ?? ''));

            return bTime - aTime;
        });

    if (matching.length === 0) {
        return 'pending';
    }

    // Any unresolved defect on the latest pre-trip or post-trip inspection locks out the unit.
    if (recordHasDefects(matching[0])) {
        return 'defect';
    }

    const latestPreTrip = matching.find(
        (record) => recordType(record) === 'pre_trip',
    );

    if (latestPreTrip && !recordHasDefects(latestPreTrip)) {
        return 'cleared';
    }

    return 'pending';
}
