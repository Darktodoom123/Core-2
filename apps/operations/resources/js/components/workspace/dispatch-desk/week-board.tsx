import { AlertTriangle } from 'lucide-react';
import type { ReactNode } from 'react';
import { useSosJobIds } from '@/components/sos/active-sos';
import type { DerivedConflict } from '@/components/workspace/live-dispatch-workspace';
import { localDateKey } from '@/lib/date-utils';
import { cn } from '@/lib/utils';
import type { AssetViewModel, DispatchJobViewModel } from '@/types/workspace';

const DAY_MS = 86_400_000;
/** v3 T01 geometry: 148 px unit column, 84 px day columns, 72 px lanes, bars inset 4 px. */
const UNIT_COL = 148;
const DAY_COL = 84;

type BarTone = 'draft' | 'scheduled' | 'danger' | 'success' | 'neutral';

const BAR_STYLE: Record<BarTone, { box: string; text: string }> = {
    draft: { box: 'border-2 border-brand bg-[#fef3c7]', text: 'text-warning' },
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
    line: string;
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

    const missingCrew =
        job.personnel_assignments.length === 0 ||
        job.asset_assignments.length === 0;
    const overlap = overlapIds.has(job.id);
    const sos = sosJobIds.has(job.id);
    const value = job.status.value;
    const tone: BarTone =
        overlap || sos
            ? 'danger'
            : value === 'draft' || value === 'pending_approval'
              ? 'draft'
              : value === 'completed'
                ? 'neutral'
                : value === 'dispatched' || value === 'accepted'
                  ? 'success'
                  : value === 'cancelled'
                    ? 'neutral'
                    : 'scheduled';
    const line = [
        sos ? 'Open SOS' : null,
        job.status.label,
        missingCrew && tone === 'draft' ? 'Needs crew' : null,
        overlap ? 'Overlap' : null,
    ]
        .filter(Boolean)
        .join(' · ');

    return { job, startCol: first, span: last - first + 1, tone, line };
}

/**
 * v3 T01 week board: units down the side, Mon–Sun across, one bar per dispatch.
 * Read-only: selecting a bar opens the docked panel, like a list row.
 */
export function WeekBoard({
    jobs,
    assets,
    conflicts,
    date,
    selectedJobId,
    toolbar,
    pageNote,
    onSelectJob,
}: {
    jobs: DispatchJobViewModel[];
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
            label: 'No unit yet (needs assignment)',
            lanes:
                unassigned.length > 0
                    ? [
                          {
                              key: 'unassigned',
                              title: 'Unassigned',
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
            <div className="mt-3 flex-1 overflow-x-auto">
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
                                        ? 'bg-[rgb(255_243_196/0.6)] font-bold text-brand-strong'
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
                                        className="relative flex border-b border-divider"
                                        style={{
                                            height: 72 + (packed.rows - 1) * 54,
                                        }}
                                    >
                                        <div
                                            role="rowheader"
                                            className="flex flex-col justify-center border-r border-divider pl-4"
                                            style={{ width: UNIT_COL }}
                                        >
                                            <span className="text-[13px] leading-4 font-bold text-ink">
                                                {lane.title}
                                            </span>
                                            <span className="mt-1 truncate text-xs text-muted">
                                                {lane.subtitle}
                                            </span>
                                        </div>
                                        {lane.bars.map((bar) => {
                                            const style = BAR_STYLE[bar.tone];
                                            const selected =
                                                selectedJobId === bar.job.id;

                                            return (
                                                <button
                                                    key={`${lane.key}-${bar.job.id}`}
                                                    type="button"
                                                    role="gridcell"
                                                    aria-label={`${bar.job.reference}, ${bar.line}`}
                                                    aria-pressed={selected}
                                                    onClick={() =>
                                                        onSelectJob(bar.job.id)
                                                    }
                                                    className={cn(
                                                        'absolute flex h-[46px] flex-col justify-center overflow-hidden rounded-lg px-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                                                        style.box,
                                                        selected &&
                                                            'shadow-(--shadow-panel) ring-2 ring-ink',
                                                    )}
                                                    style={{
                                                        top:
                                                            12 +
                                                            (packed.rowOf.get(
                                                                bar,
                                                            ) ?? 0) *
                                                                54,
                                                        left:
                                                            UNIT_COL +
                                                            bar.startCol *
                                                                DAY_COL +
                                                            4,
                                                        width:
                                                            bar.span * DAY_COL -
                                                            8,
                                                    }}
                                                >
                                                    <span className="truncate text-xs leading-[15px] font-bold text-ink">
                                                        {bar.job.reference}
                                                    </span>
                                                    <span
                                                        className={cn(
                                                            'mt-[3px] truncate text-xs leading-[15px]',
                                                            style.text,
                                                        )}
                                                    >
                                                        {bar.line}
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
                {bars.length} this week · Read-only schedule board
            </p>
        </section>
    );
}
