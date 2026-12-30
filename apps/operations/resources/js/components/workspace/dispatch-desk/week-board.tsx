import { AlertTriangle } from 'lucide-react';
import type { ReactNode } from 'react';
import { useSosJobIds } from '@/components/sos/active-sos';
import type { DerivedConflict } from '@/components/workspace/live-dispatch/live-dispatch-helpers';
import { localDateKey } from '@/lib/date-utils';
import { cn } from '@/lib/utils';
import type { AssetViewModel, DispatchJobViewModel } from '@/types/workspace';
import { currentDelay, lateReason, notSentTag } from './dispatch-attention';
import { declinedNames, missingTag } from './dispatch-desk-helpers';

const DAY_MS = 86_400_000;
/** A job the filters leave out stays on its unit, so the unit never looks free. */
const FILTERED_OUT = {
    box: 'border border-dashed border-line-strong bg-surface',
    text: 'text-muted',
};
/** v3 T01 geometry: 148 px unit column, 84 px day columns, bars inset 4 px. */
const UNIT_COL = 148;
const DAY_COL = 84;

type BarTone =
    'draft' | 'late' | 'scheduled' | 'danger' | 'success' | 'neutral';

const BAR_STYLE: Record<BarTone, { box: string; text: string }> = {
    draft: {
        box: 'border-2 border-brand bg-warning-soft',
        text: 'text-warning',
    },
    late: {
        box: 'border border-warning-edge bg-warning-soft',
        text: 'text-warning',
    },
    scheduled: { box: 'border border-info bg-info-soft', text: 'text-info' },
    danger: { box: 'border border-danger bg-danger-soft', text: 'text-danger' },
    success: {
        box: 'border border-success bg-success-soft',
        text: 'text-success',
    },
    neutral: {
        box: 'border border-neutral-fg bg-pill-neutral',
        text: 'text-neutral-fg',
    },
};

function mondayOf(dateKey: string): Date {
    const date = new Date(`${dateKey}T00:00:00`);
    const offset = (date.getDay() + 6) % 7;

    return new Date(date.getTime() - offset * DAY_MS);
}

interface Bar {
    job: DispatchJobViewModel;
    startCol: number;
    span: number;
    tone: BarTone;
    /** Everything there is to say, most pressing first. */
    line: string;
    /** What fits without cutting a word: a one-day bar has room for one thing. */
    shownLine: string;
}

interface Lane {
    key: string;
    title: string;
    subtitle: string;
    bars: Bar[];
}

/** Bars that share a day stack into rows, so none hides another. */
function packRows(bars: Bar[]): { rows: number; rowOf: Map<Bar, number> } {
    const rowEnds: number[] = [];
    const rowOf = new Map<Bar, number>();

    for (const bar of [...bars].sort(
        (left, right) => left.startCol - right.startCol,
    )) {
        const row = rowEnds.findIndex((end) => end < bar.startCol);
        const index = row === -1 ? rowEnds.length : row;
        rowEnds[index] = bar.startCol + bar.span - 1;
        rowOf.set(bar, index);
    }

    return { rows: Math.max(1, rowEnds.length), rowOf };
}

function barFor(
    job: DispatchJobViewModel,
    weekStart: Date,
    overlapIds: ReadonlySet<number>,
    sosJobIds: ReadonlySet<number>,
): Bar | null {
    if (!job.scheduled_start) {
        return null;
    }

    const start = new Date(job.scheduled_start);
    const end = job.scheduled_end ? new Date(job.scheduled_end) : start;
    const dayIndex = (value: Date) =>
        Math.floor(
            (new Date(value).setHours(0, 0, 0, 0) - weekStart.getTime()) /
                DAY_MS,
        );
    const first = Math.max(0, dayIndex(start));
    // A job ending at midnight belongs to the day before.
    const lastRaw = dayIndex(new Date(end.getTime() - 1));
    const last = Math.min(6, Math.max(first, lastRaw));

    if (dayIndex(start) > 6 || lastRaw < 0) {
        return null;
    }

    const declined = declinedNames(job) !== null;
    const delayed = currentDelay(job) !== null;
    const late = lateReason(job);
    const overlap = overlapIds.has(job.id);
    const sos = sosJobIds.has(job.id);
    const value = job.status.value;
    const tone: BarTone =
        overlap || sos || declined || delayed
            ? 'danger'
            : late !== null
              ? 'late'
              : value === 'draft' || value === 'pending_approval'
                ? 'draft'
                : value === 'completed'
                  ? 'neutral'
                  : value === 'dispatched' || value === 'accepted'
                    ? 'success'
                    : value === 'cancelled'
                      ? 'neutral'
                      : 'scheduled';
    const words = [
        sos ? 'SOS active' : null,
        declined ? 'Crew declined' : null,
        delayed ? 'Delayed' : null,
        late !== null ? 'Late' : null,
        missingTag(job),
        notSentTag(job),
        job.status.label,
        overlap ? 'Overlap' : null,
    ].filter((word): word is string => word !== null);
    const span = last - first + 1;
    const line = [...words, late].filter(Boolean).join(' · ');

    return {
        job,
        startCol: first,
        span,
        tone,
        line,
        shownLine: span === 1 ? words[0] : line,
    };
}

/**
 * v3 T01 week board: units down the side, Mon–Sun across, one bar per dispatch.
 * Read-only: selecting a bar opens the docked panel, like a list row.
 */
export function WeekBoard({
    jobs,
    matchingJobIds = null,
    assets,
    conflicts,
    date,
    selectedJobId,
    toolbar,
    pageNote,
    onSelectJob,
}: {
    jobs: DispatchJobViewModel[];
    /** What the filters leave; null when nothing is filtered out. */
    matchingJobIds?: ReadonlySet<number> | null;
    assets: AssetViewModel[];
    conflicts: DerivedConflict[];
    date: string;
    selectedJobId: number | null;
    toolbar: ReactNode;
    pageNote: string | null;
    onSelectJob: (id: number) => void;
}) {
    const sosJobIds = useSosJobIds();
    const weekStart = mondayOf(date);
    const today = localDateKey(new Date());
    const days = Array.from({ length: 7 }, (_, index) => {
        const day = new Date(weekStart.getTime() + index * DAY_MS);

        return {
            key: localDateKey(day),
            label: new Intl.DateTimeFormat('en-GB', {
                weekday: 'short',
                day: 'numeric',
            }).format(day),
        };
    });
    const overlapIds = new Set(
        conflicts
            .filter((conflict) => conflict.type === 'overlap')
            .map((conflict) => conflict.jobId)
            .filter((id): id is number => id !== undefined),
    );
    const bars = jobs
        .map((job) => barFor(job, weekStart, overlapIds, sosJobIds))
        .filter((bar): bar is Bar => bar !== null);
    const assetById = new Map(assets.map((asset) => [asset.id, asset]));

    const unassigned = bars.filter(
        (bar) => bar.job.asset_assignments.length === 0,
    );
    const byAsset = new Map<number, Bar[]>();

    for (const bar of bars) {
        for (const assignment of bar.job.asset_assignments) {
            const list = byAsset.get(assignment.operational_asset_id) ?? [];
            list.push(bar);
            byAsset.set(assignment.operational_asset_id, list);
        }
    }

    const laneFor = (assetId: number, laneBars: Bar[]): Lane => {
        const asset = assetById.get(assetId);
        const assignment = laneBars[0].job.asset_assignments.find(
            (item) => item.operational_asset_id === assetId,
        );

        return {
            key: `asset-${assetId}`,
            title: asset?.code ?? assignment?.code ?? 'Unit',
            subtitle:
                [
                    asset?.subtype ?? asset?.name ?? assignment?.name,
                    asset?.rated_capacity
                        ? `${Number(asset.rated_capacity)}t`
                        : null,
                ]
                    .filter(Boolean)
                    .join(' · ') || '—',
            bars: laneBars,
        };
    };

    const isCrane = (assetId: number) => {
        const asset = assetById.get(assetId);
        const kind =
            asset?.kind ??
            byAsset
                .get(assetId)?.[0]
                .job.asset_assignments.find(
                    (item) => item.operational_asset_id === assetId,
                )?.kind;

        return typeof kind === 'string' && kind.includes('crane');
    };
    const assetIds = [...byAsset.keys()].sort((left, right) =>
        (assetById.get(left)?.code ?? '').localeCompare(
            assetById.get(right)?.code ?? '',
        ),
    );
    const groups: Array<{ label: string; lanes: Lane[] }> = [
        {
            label: 'No unit yet',
            lanes:
                unassigned.length > 0
                    ? [
                          {
                              key: 'unassigned',
                              title: 'No unit',
                              subtitle: `${unassigned.length} ${unassigned.every((bar) => bar.tone === 'draft') ? 'draft ' : ''}${unassigned.length === 1 ? 'job' : 'jobs'}`,
                              bars: unassigned,
                          },
                      ]
                    : [],
        },
        {
            label: 'Cranes',
            lanes: assetIds
                .filter(isCrane)
                .map((id) => laneFor(id, byAsset.get(id)!)),
        },
        {
            label: 'Trucks & equipment',
            lanes: assetIds
                .filter((id) => !isCrane(id))
                .map((id) => laneFor(id, byAsset.get(id)!)),
        },
    ].filter((group) => group.lanes.length > 0);

    return (
        <section
            aria-label="Week board"
            className="flex min-w-0 flex-col overflow-clip rounded-xl border border-line bg-surface shadow-(--shadow-card)"
        >
            {toolbar}
            {pageNote && (
                <p
                    role="status"
                    className="mx-4 mt-3 flex items-center gap-2 rounded-lg border border-info bg-info-soft px-3 py-3 text-xs font-semibold text-ink"
                >
                    <AlertTriangle
                        className="h-4 w-4 shrink-0 text-info"
                        aria-hidden="true"
                    />
                    {pageNote}
                </p>
            )}
            <div
                role="region"
                aria-label="Week schedule days"
                tabIndex={0}
                className="workspace-scroll-region mt-3 flex-1"
            >
                <div
                    role="grid"
                    aria-label="Dispatches by unit and day"
                    className="min-w-[736px]"
                >
                    <div
                        role="row"
                        className="flex h-9 border-b border-line bg-surface-subtle"
                    >
                        <span
                            role="columnheader"
                            className="flex items-center pl-4 text-xs font-bold text-ink-soft"
                            style={{ width: UNIT_COL }}
                        >
                            Unit
                        </span>
                        {days.map((day) => (
                            <span
                                key={day.key}
                                role="columnheader"
                                aria-current={
                                    day.key === today ? 'date' : undefined
                                }
                                className={cn(
                                    'flex items-center pl-1.5 text-xs',
                                    day.key === today
                                        ? 'bg-brand-soft font-bold text-brand-strong'
                                        : 'font-semibold text-ink-soft',
                                )}
                                style={{ width: DAY_COL }}
                            >
                                {day.label}
                            </span>
                        ))}
                    </div>

                    {groups.length === 0 && (
                        <p className="px-4 py-10 text-center text-sm text-ink-soft">
                            No dispatches this week.
                        </p>
                    )}

                    {groups.map((group) => (
                        <div key={group.label} role="rowgroup">
                            <div
                                role="row"
                                className="flex h-[30px] items-center border-b border-line bg-surface-subtle pl-4 text-xs font-bold text-ink-soft"
                            >
                                <span role="rowheader">{group.label}</span>
                            </div>
                            {group.lanes.map((lane) => {
                                const packed = packRows(lane.bars);

                                return (
                                    <div
                                        key={lane.key}
                                        role="row"
                                        className="grid border-b border-divider"
                                        style={{
                                            gridTemplateColumns: `${UNIT_COL}px repeat(7, ${DAY_COL}px)`,
                                        }}
                                    >
                                        <div
                                            role="rowheader"
                                            className="flex min-w-0 flex-col justify-center border-r border-divider py-3 pl-4 break-words"
                                            style={{
                                                gridColumn: 1,
                                                gridRow: `1 / span ${packed.rows}`,
                                            }}
                                        >
                                            <span className="text-[13px] leading-4 font-bold text-ink">
                                                {lane.title}
                                            </span>
                                            <span className="mt-1 pr-2 text-xs text-muted">
                                                {lane.subtitle}
                                            </span>
                                        </div>
                                        {lane.bars.map((bar) => {
                                            const isFilteredOut =
                                                matchingJobIds !== null &&
                                                !matchingJobIds.has(bar.job.id);
                                            const style = isFilteredOut
                                                ? FILTERED_OUT
                                                : BAR_STYLE[bar.tone];
                                            const selected =
                                                selectedJobId === bar.job.id;
                                            const row =
                                                packed.rowOf.get(bar) ?? 0;

                                            return (
                                                <button
                                                    key={`${lane.key}-${bar.job.id}`}
                                                    type="button"
                                                    role="gridcell"
                                                    aria-label={`${bar.job.reference}, ${bar.line}${isFilteredOut ? ', does not match the filter' : ''}`}
                                                    aria-pressed={selected}
                                                    onClick={() =>
                                                        onSelectJob(bar.job.id)
                                                    }
                                                    className={cn(
                                                        'mx-1 flex min-h-20 min-w-0 flex-col justify-center rounded-lg px-1 py-1 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                                                        row === 0
                                                            ? 'mt-3'
                                                            : 'mt-2',
                                                        row ===
                                                            packed.rows - 1 &&
                                                            'mb-3',
                                                        style.box,
                                                        selected &&
                                                            'shadow-(--shadow-panel) ring-2 ring-ink',
                                                    )}
                                                    title={`${bar.job.reference}: ${bar.line}`}
                                                    style={{
                                                        gridColumn: `${bar.startCol + 2} / span ${bar.span}`,
                                                        gridRow: row + 1,
                                                    }}
                                                >
                                                    <span className="text-[11px] leading-[14px] font-bold break-words text-ink">
                                                        {bar.job.reference}
                                                    </span>
                                                    <span
                                                        className={cn(
                                                            'mt-[3px] text-xs leading-[15px] break-words',
                                                            style.text,
                                                        )}
                                                    >
                                                        {bar.shownLine}
                                                    </span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                );
                            })}
                        </div>
                    ))}
                </div>
            </div>
            <p className="border-t border-line px-4 py-3 text-xs text-ink-soft">
                {bars.length === 1
                    ? '1 dispatch this week'
                    : `${bars.length} dispatches this week`}
                {matchingJobIds !== null &&
                    `, ${bars.filter((bar) => matchingJobIds.has(bar.job.id)).length} match the filter`}
            </p>
        </section>
    );
}
