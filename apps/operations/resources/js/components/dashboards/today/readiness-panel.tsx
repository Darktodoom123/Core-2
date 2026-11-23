import { MapPin } from 'lucide-react';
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
import type { LocationUpdateViewModel } from '@/types/workspace';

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

/**
 * Readiness figures as labelled bars, and the tracking status line that
 * opens the map (live tracking moved off Today in v2).
 */
export function ReadinessPanel({
    fleet,
    schedule,
    locations,
    canOpenAssets,
    onOpenMap,
    focusNote,
}: {
    fleet: FleetSummary;
    /** Null while today's dispatches are loading. */
    schedule: ScheduleSummary | null;
    locations: LocationUpdateViewModel[];
    canOpenAssets: boolean;
    onOpenMap: () => void;
    focusNote?: string | null;
}) {
    const fresh = locations.filter(
        (location) => location.freshness_status === 'fresh',
    ).length;

    return (
        <SectionCard>
            <SectionCardHeader title="Readiness" />
            <SectionCardBody className="space-y-4">
                {focusNote && (
                    <p className="rounded-lg border border-line bg-surface-subtle px-3 py-2 text-xs font-medium text-ink">
                        {focusNote}
                    </p>
                )}
                <BarGroup
                    title="Fleet"
                    total={fleet.loaded}
                    note={
                        fleet.partial
                            ? `First ${fleet.loaded} of ${fleet.total} units`
                            : `${fleet.loaded} units`
                    }
                    bars={fleetBars(fleet)}
                />
                {schedule && (
                    <BarGroup
                        title="Today's dispatches"
                        total={schedule.total}
                        note={`${schedule.total} dispatches`}
                        bars={scheduleBars(schedule)}
                    />
                )}
            </SectionCardBody>
            {canOpenAssets && (
                <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-2.5">
                    <p className="flex min-w-0 items-center gap-1.5 text-xs text-ink-soft">
                        <MapPin
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                        />
                        <span className="truncate">
                            Live tracking ·{' '}
                            {locations.length === 0
                                ? 'no positions received'
                                : `${fresh} of ${locations.length} reporting now`}
                        </span>
                    </p>
                    <Button size="sm" variant="quiet" onClick={onOpenMap}>
                        Open map
                    </Button>
                </div>
            )}
        </SectionCard>
    );
}

function BarGroup({
    title,
    total,
    note,
    bars,
}: {
    title: string;
    total: number;
    note: string;
    bars: ReadinessBar[];
}) {
    return (
        <section aria-label={`${title} readiness`}>
            <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <h3 className="text-xs font-semibold text-ink">{title}</h3>
                <span className="text-xs text-ink-soft">{note}</span>
            </div>
            <dl className="space-y-1.5">
                {bars.map((bar) => (
                    <div
                        key={bar.key}
                        className="grid grid-cols-[7.5rem_minmax(0,1fr)_2rem] items-center gap-2"
                    >
                        <dt className="truncate text-xs text-ink-soft">
                            {bar.label}
                        </dt>
                        <span
                            className="h-1.5 overflow-hidden rounded-full bg-surface-subtle"
                            aria-hidden="true"
                        >
                            <span
                                className={cn(
                                    'block h-full rounded-full',
                                    bar.tone,
                                )}
                                style={{
                                    width: `${total > 0 ? (bar.count / total) * 100 : 0}%`,
                                }}
                            />
                        </span>
                        <dd className="text-right text-xs font-semibold text-ink tabular-nums">
                            {bar.count}
                        </dd>
                    </div>
                ))}
            </dl>
        </section>
    );
}
