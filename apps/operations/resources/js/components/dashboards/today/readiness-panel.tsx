import type {
    FleetBucket,
    FleetSummary,
    ScheduleState,
    ScheduleSummary,
} from '@/components/dashboards/manager/manager-dashboard-model';
import {
    fleetBucket,
    FLEET_BUCKET_LABELS,
    FLEET_BUCKET_ORDER,
    SCHEDULE_STATE_LABELS,
    SCHEDULE_STATE_ORDER,
} from '@/components/dashboards/manager/manager-dashboard-model';
import { getFleetReadiness } from '@/components/workspace/fleet/fleet-readiness';
import type {
    AssetViewModel,
    CrewStandingViewModel,
    LocationUpdateViewModel,
} from '@/types/workspace';
import { CRANE_KINDS } from './today-model.helpers';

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

const HELD_ROWS = 2;
const BLOCKED_PREFIX = /^Can't be dispatched: /;

interface HeldItem {
    key: number;
    name: string;
    reason: string;
}

function sentenceCase(text: string): string {
    return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Units nobody can send out, cranes first, with the reason Fleet gives. */
function heldUnits(assets: AssetViewModel[]): HeldItem[] {
    const isCrane = (asset: AssetViewModel) => CRANE_KINDS.includes(asset.kind);

    return assets
        .map((asset) => ({ asset, readiness: getFleetReadiness(asset) }))
        .filter(({ readiness }) => readiness.state === 'blocked')
        .sort(
            (left, right) =>
                Number(isCrane(right.asset)) - Number(isCrane(left.asset)),
        )
        .map(({ asset, readiness }) => ({
            key: asset.id,
            name: asset.code,
            reason: sentenceCase(readiness.label.replace(BLOCKED_PREFIX, '')),
        }));
}

function HeldList({
    title,
    items,
    total,
    linkLabel,
    onOpen,
}: {
    title: string;
    items: HeldItem[];
    total: number;
    linkLabel: string;
    onOpen?: () => void;
}) {
    const hidden = total - Math.min(items.length, HELD_ROWS);

    return (
        <div className="mt-3 border-t border-divider pt-3 text-xs">
            <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold text-ink tabular-nums">{title}</h3>
                {onOpen && (
                    <button
                        type="button"
                        onClick={onOpen}
                        className="inline-flex min-h-7 shrink-0 items-center rounded-xs font-semibold text-brand-link underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 max-md:min-w-11 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11"
                    >
                        {linkLabel}
                    </button>
                )}
            </div>
            <ul className="mt-1 space-y-1 text-ink-soft">
                {items.slice(0, HELD_ROWS).map((item) => (
                    <li key={item.key}>
                        <span className="font-medium text-ink">
                            {item.name}
                        </span>
                        : {item.reason}
                    </li>
                ))}
                {hidden > 0 && <li>and {hidden} more</li>}
            </ul>
        </div>
    );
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
    heldUnitTotal,
    crew,
    onOpenFleet,
    onOpenHeldUnits,
    onOpenCrew,
    onOpenMap,
    focusNote,
}: {
    fleet: FleetSummary;
    assets?: AssetViewModel[];
    /** Kept for compatibility with tests and callers. */
    schedule: ScheduleSummary | null;
    locations: LocationUpdateViewModel[];
    canOpenAssets: boolean;
    /** Every unit that needs attention, from the server. */
    heldUnitTotal?: number;
    crew?: CrewStandingViewModel | null;
    onOpenFleet?: () => void;
    onOpenHeldUnits?: () => void;
    onOpenCrew?: () => void;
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

    const cranes = assets.filter((asset) => CRANE_KINDS.includes(asset.kind));
    const clearedCranes = cranes.filter((asset) =>
        ['available', 'on_job'].includes(fleetBucket(asset)),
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

    const units = heldUnits(assets);
    // Only part of a large register is loaded; the server counts all of it.
    const unitTotal = heldUnitTotal ?? units.length;
    const people = (crew?.held ?? []).map((person) => ({
        key: person.id,
        name: person.name,
        reason: person.reason ?? 'Reason not recorded',
    }));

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
            {unitTotal > 0 && (
                <HeldList
                    title={`${unitTotal} ${unitTotal === 1 ? 'unit' : 'units'} can't go out`}
                    items={units}
                    total={unitTotal}
                    linkLabel="See units"
                    onOpen={canOpenAssets ? onOpenHeldUnits : undefined}
                />
            )}
            {people.length > 0 && (
                <HeldList
                    title={`${people.length} of ${crew?.total} operators can't be assigned`}
                    items={people}
                    total={people.length}
                    linkLabel="See operators"
                    onOpen={onOpenCrew}
                />
            )}
        </section>
    );
}
