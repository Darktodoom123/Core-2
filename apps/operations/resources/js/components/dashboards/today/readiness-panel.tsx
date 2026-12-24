import type {
    FleetBucket,
    FleetSummary,
    ScheduleState,
    ScheduleSummary,
} from '@/components/dashboards/manager/manager-dashboard-model';
import {
    FLEET_BUCKET_LABELS,
    FLEET_BUCKET_ORDER,
    SCHEDULE_STATE_LABELS,
    SCHEDULE_STATE_ORDER,
} from '@/components/dashboards/manager/manager-dashboard-model';
import type {
    AssetViewModel,
    LocationUpdateViewModel,
} from '@/types/workspace';

const FLEET_TONE: Record<FleetBucket, string> = {
    available: 'bg-success',
    on_job: 'bg-info',
    maintenance: 'bg-warning',
    blocked: 'bg-danger',
    not_cleared: 'bg-line-strong',
};

const SCHEDULE_TONE: Record<ScheduleState, string> = {
    in_progress: 'bg-info',
    scheduled: 'bg-success',
    awaiting_approval: 'bg-warning',
    needs_resources: 'bg-danger',
};

export interface ReadinessBar {
    key: string;
    label: string;
    count: number;
    tone: string;
}

/** Fleet readiness as labelled bars, every bucket shown even at zero. */
export function fleetBars(fleet: FleetSummary): ReadinessBar[] {
    return FLEET_BUCKET_ORDER.map((bucket) => ({
        key: bucket,
        label: FLEET_BUCKET_LABELS[bucket],
        count: fleet.counts[bucket],
        tone: FLEET_TONE[bucket],
    }));
}

/** Today's dispatches by readiness state. */
export function scheduleBars(schedule: ScheduleSummary): ReadinessBar[] {
    return SCHEDULE_STATE_ORDER.map((state) => ({
        key: state,
        label: SCHEDULE_STATE_LABELS[state],
        count: schedule.counts[state],
        tone: SCHEDULE_TONE[state],
    }));
}

const HOS_WARNING_STATUSES = new Set(['warning', 'critical', 'violation']);

/**
 * Penpot M01 Readiness card:
 * 3 clean horizontal bars on `#EAEFF5` tracks + Live GPS footer row with Open map button.
 */
export function ReadinessPanel({
    fleet,
    assets = [],
    schedule,
    locations,
    canOpenAssets,
    onOpenFleet,
    onOpenMap,
    focusNote,
}: {
    fleet: FleetSummary;
    assets?: AssetViewModel[];
    /** Kept for compatibility with tests and callers. */
    schedule: ScheduleSummary | null;
    locations: LocationUpdateViewModel[];
    canOpenAssets: boolean;
    onOpenFleet?: () => void;
    onOpenMap: () => void;
    focusNote?: string | null;
}) {
    // Kept for callers; the v3 card shows fleet numbers only (Live GPS lives on Fleet → map).
    void schedule;
    void focusNote;
    void locations;
    void onOpenMap;

    const readyTotal = fleet.counts.available + fleet.counts.on_job;
    const fleetDenominator = Math.max(fleet.loaded, 1);

    const cranes = assets.filter((asset) => asset.kind === 'crane');
    const clearedCranes = cranes.filter(
        (asset) =>
            (asset.blocking_work_orders_count ?? 0) === 0 &&
            asset.status.value !== 'under_maintenance' &&
            asset.status.value !== 'out_of_service' &&
            asset.status.value !== 'unavailable',
    ).length;

    const hosWarningCount = assets.filter(
        (asset) =>
            asset.hos &&
            (asset.hos.dole_warning ||
                asset.hos.dole_limit_reached ||
                HOS_WARNING_STATUSES.has(asset.hos.fatigue_status)),
    ).length;

    const readyPercent = Math.min(100, (readyTotal / fleetDenominator) * 100);
    const footnote = [
        cranes.length > 0
            ? `Cranes cleared ${clearedCranes}/${cranes.length}`
            : null,
        `${hosWarningCount} ${hosWarningCount === 1 ? 'operator' : 'operators'} past 9 h`,
    ]
        .filter(Boolean)
        .join(' · ');

    // v3 M01 readiness: one line of numbers, one bar, one footnote.
    return (
        <section
            aria-label="Readiness"
            className="rounded-xl border border-line bg-surface px-5 pt-[17px] pb-[17px] shadow-(--shadow-card)"
        >
            <p className="text-sm leading-[17px] font-semibold text-ink tabular-nums">
                {readyTotal} of {fleet.loaded} ready now ·{' '}
                {fleet.counts.available} free · {fleet.counts.on_job} on a job
            </p>
            {fleet.partial && (
                <p className="mt-1 text-xs text-muted tabular-nums" role="note">
                    Showing {fleet.loaded} of {fleet.total} assets in this
                    snapshot. Open Fleet for all units.
                </p>
            )}
            <div
                role="meter"
                aria-label="Fleet ready now"
                aria-valuemin={0}
                aria-valuemax={fleet.loaded}
                aria-valuenow={readyTotal}
                className="mt-[31px] h-1.5 w-full overflow-hidden rounded-[3px] bg-divider"
            >
                <div
                    className="h-full rounded-[3px] bg-success"
                    style={{ width: `${readyPercent}%` }}
                />
            </div>
            <div className="mt-[14px] flex items-center justify-between gap-3 text-xs">
                <p className="truncate text-muted">{footnote}</p>
                {canOpenAssets && onOpenFleet && (
                    <button
                        type="button"
                        onClick={onOpenFleet}
                        className="inline-flex min-h-7 shrink-0 items-center rounded-xs font-semibold text-brand-link underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 max-md:min-w-11 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11"
                    >
                        Fleet →
                    </button>
                )}
            </div>
        </section>
    );
}
