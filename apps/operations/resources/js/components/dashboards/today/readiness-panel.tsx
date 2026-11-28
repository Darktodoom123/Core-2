import { ArrowRight, MapPin } from 'lucide-react';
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
import {
    Button,
    SectionCard,
    SectionCardBody,
    SectionCardHeader,
} from '@/components/ui';
import { cn } from '@/lib/utils';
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
    void schedule;
    void focusNote;

    const fresh = locations.filter(
        (location) => location.freshness_status === 'fresh',
    ).length;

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

    const hosTrackedCount = assets.filter((asset) => Boolean(asset.hos)).length;
    const hosWarningCount = assets.filter(
        (asset) =>
            asset.hos &&
            (asset.hos.dole_warning ||
                asset.hos.dole_limit_reached ||
                HOS_WARNING_STATUSES.has(asset.hos.fatigue_status)),
    ).length;

    const meterRows = [
        {
            key: 'fleet-ready',
            label: `Fleet ready (${fleet.counts.available} free · ${fleet.counts.on_job} on job)`,
            value: `${readyTotal} / ${fleet.loaded}`,
            percent: Math.min(100, (readyTotal / fleetDenominator) * 100),
            barClass: 'bg-success',
            valueClass: 'text-ink',
        },
        {
            key: 'cranes-cleared',
            label: 'Cranes cleared to work',
            value:
                cranes.length > 0
                    ? `${clearedCranes} / ${cranes.length}`
                    : `${fleet.counts.available} / ${fleet.loaded}`,
            percent:
                cranes.length > 0
                    ? Math.min(100, (clearedCranes / cranes.length) * 100)
                    : Math.min(
                          100,
                          (fleet.counts.available / fleetDenominator) * 100,
                      ),
            barClass: 'bg-info',
            valueClass: 'text-ink',
        },
        {
            key: 'hos-warning',
            label: 'Operators past 9 h warning',
            value:
                hosTrackedCount > 0
                    ? `${hosWarningCount} / ${hosTrackedCount}`
                    : String(hosWarningCount),
            percent:
                hosWarningCount > 0
                    ? hosTrackedCount > 0
                        ? Math.min(
                              100,
                              Math.max(
                                  10,
                                  (hosWarningCount / hosTrackedCount) * 100,
                              ),
                          )
                        : Math.min(100, Math.max(18, hosWarningCount * 22))
                    : 0,
            barClass: 'bg-warning',
            valueClass: hosWarningCount > 0 ? 'text-warning' : 'text-ink-soft',
        },
    ];

    return (
        <SectionCard>
            <SectionCardHeader
                title="Readiness"
                actions={
                    canOpenAssets && onOpenFleet ? (
                        <button
                            type="button"
                            onClick={onOpenFleet}
                            className="inline-flex min-h-8 items-center gap-1 rounded-md px-1.5 text-xs font-semibold text-ink-soft transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        >
                            <span>Fleet</span>
                            <ArrowRight
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                            />
                        </button>
                    ) : undefined
                }
            />
            <SectionCardBody className="space-y-3.5">
                <dl className="space-y-3.5">
                    {meterRows.map((row) => (
                        <div key={row.key} className="space-y-1.5">
                            <div className="flex items-baseline justify-between gap-2 text-xs">
                                <dt className="truncate font-medium text-ink-soft">
                                    {row.label}
                                </dt>
                                <dd
                                    className={cn(
                                        'shrink-0 font-semibold tabular-nums',
                                        row.valueClass,
                                    )}
                                >
                                    {row.value}
                                </dd>
                            </div>
                            <div
                                className="h-2 w-full overflow-hidden rounded-full bg-surface-inset"
                                aria-hidden="true"
                            >
                                <div
                                    className={cn(
                                        'h-full rounded-full transition-[width] duration-200',
                                        row.barClass,
                                    )}
                                    style={{ width: `${row.percent}%` }}
                                />
                            </div>
                        </div>
                    ))}
                </dl>
            </SectionCardBody>
            {canOpenAssets && (
                <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3">
                    <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted">
                        <MapPin
                            className="h-3.5 w-3.5 shrink-0 text-muted"
                            aria-hidden="true"
                        />
                        <span className="truncate">
                            Live GPS ·{' '}
                            {locations.length === 0
                                ? 'no positions received'
                                : `${fresh} of ${locations.length} reporting`}
                        </span>
                    </p>
                    <Button size="sm" variant="secondary" onClick={onOpenMap}>
                        Open map
                    </Button>
                </div>
            )}
        </SectionCard>
    );
}
