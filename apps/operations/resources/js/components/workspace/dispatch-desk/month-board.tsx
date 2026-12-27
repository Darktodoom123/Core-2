import { X } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { useSosJobIds } from '@/components/sos/active-sos';
import type { DerivedConflict } from '@/components/workspace/live-dispatch-workspace';
import { localDateKey } from '@/lib/date-utils';
import { cn } from '@/lib/utils';
import type { DispatchJobViewModel } from '@/types/workspace';

const DAY_MS = 86_400_000;
const CHIPS_PER_DAY = 3;

type Tone = 'draft' | 'info' | 'danger' | 'success' | 'neutral';

/** v3 T02 chips: full tint and border, never a coloured side edge. */
const CHIP: Record<Tone, string> = {
    draft: 'border-warning-edge/50 bg-warning-soft text-warning',
    info: 'border-info/30 bg-info-soft text-info',
    danger: 'border-danger/30 bg-danger-soft text-danger',
    success: 'border-success/30 bg-success-soft text-success',
    neutral: 'border-neutral-fg/25 bg-pill-neutral text-neutral-fg',
};

const DOT: Record<Tone, string> = {
    draft: 'bg-warning',
    info: 'bg-info',
    danger: 'bg-danger',
    success: 'bg-success',
    neutral: 'bg-neutral-fg',
};

function toneOf(job: DispatchJobViewModel, isUrgent: boolean): Tone {
    const value = job.status.value;

    if (isUrgent) {
        return 'danger';
    }

    if (value === 'draft' || value === 'pending_approval') {
        return 'draft';
    }

    if (value === 'dispatched' || value === 'accepted') {
        return 'success';
    }

    return value === 'completed' || value === 'cancelled' ? 'neutral' : 'info';
}

function needsCrew(job: DispatchJobViewModel): boolean {
    return (
        job.personnel_assignments.length === 0 ||
        job.asset_assignments.length === 0
    );
}

/**
 * v3 T02 month calendar: Mon–Sun weeks, up to three chips a day, "+N more"
 * opens the day's list. Selecting a chip opens the docked panel.
 */
export function MonthBoard({
    jobs,
    conflicts,
    date,
    selectedJobId,
    toolbar,
    pageNote,
    onSelectJob,
}: {
    jobs: DispatchJobViewModel[];
    /** Accepted so Week and Month share one prop shape; the month does not group by unit. */
    assets?: unknown;
    conflicts: DerivedConflict[];
    date: string;
    selectedJobId: number | null;
    toolbar: ReactNode;
    pageNote: string | null;
    onSelectJob: (id: number) => void;
}) {
    const [openDay, setOpenDay] = useState<string | null>(null);
    const today = localDateKey(new Date());
    const anchor = new Date(`${date}T00:00:00`);
    const monthStart = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const gridStart = new Date(
        monthStart.getTime() - ((monthStart.getDay() + 6) % 7) * DAY_MS,
    );
    const days = Array.from({ length: 42 }, (_, index) => {
        const day = new Date(gridStart.getTime() + index * DAY_MS);
        day.setHours(0, 0, 0, 0);

        return day;
    });
    const weeks = Array.from({ length: 6 }, (_, index) =>
        days.slice(index * 7, index * 7 + 7),
    ).filter(
        (week, index) =>
            index < 5 ||
            week.some((day) => day.getMonth() === anchor.getMonth()),
    );
    const sosJobIds = useSosJobIds();
    const overlapIds = new Set(
        conflicts
            .filter((conflict) => conflict.type === 'overlap')
            .map((conflict) => conflict.jobId),
    );
    const byDay = new Map<string, DispatchJobViewModel[]>();

    for (const job of jobs) {
        if (!job.scheduled_start) {
            continue;
        }

        const key = localDateKey(new Date(job.scheduled_start));
        byDay.set(key, [...(byDay.get(key) ?? []), job]);
    }

    const dayLabel = (day: Date) =>
        new Intl.DateTimeFormat('en-GB', {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
        }).format(day);

    return (
        <section
            aria-label="Month calendar"
            className="min-w-0 overflow-clip rounded-xl border border-line bg-surface shadow-(--shadow-card)"
        >
            {toolbar}
            {pageNote && (
                <p
                    role="status"
                    className="mx-4 mt-3 rounded-lg border border-info bg-info-soft px-3 py-3 text-xs font-semibold text-ink"
                >
                    {pageNote}
                </p>
            )}
            <div
                role="grid"
                aria-label="Dispatches by day"
                className="mt-3 border-t border-line"
            >
                <div
                    role="row"
                    className="grid h-8 grid-cols-7 bg-surface-subtle"
                >
                    {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(
                        (name) => (
                            <span
                                key={name}
                                role="columnheader"
                                className="flex items-center pl-2.5 text-xs font-bold text-ink-soft"
                            >
                                {name}
                            </span>
                        ),
                    )}
                </div>
                {weeks.map((week) => (
                    <div
                        key={localDateKey(week[0])}
                        role="row"
                        className="grid grid-cols-7 border-t border-divider"
                    >
                        {week.map((day) => {
                            const key = localDateKey(day);
                            const dayJobs = byDay.get(key) ?? [];
                            const inMonth =
                                day.getMonth() === anchor.getMonth();
                            const shown = dayJobs.slice(0, CHIPS_PER_DAY);
                            const hidden = dayJobs.length - shown.length;
                            const crewNeeded = dayJobs.filter(needsCrew).length;

                            return (
                                <div
                                    key={key}
                                    role="gridcell"
                                    aria-label={`${dayLabel(day)}, ${dayJobs.length} ${dayJobs.length === 1 ? 'job' : 'jobs'}`}
                                    className={cn(
                                        'relative flex h-[158px] flex-col border-r border-divider px-2 pt-2 pb-2 last:border-r-0',
                                        !inMonth && 'bg-surface-subtle/60',
                                    )}
                                >
                                    <span
                                        className={cn(
                                            'flex h-[22px] w-[22px] items-center justify-center rounded-full text-xs font-semibold',
                                            key === today
                                                ? 'bg-ink font-bold text-surface'
                                                : inMonth
                                                  ? 'text-ink'
                                                  : 'text-muted',
                                        )}
                                    >
                                        {day.getDate()}
                                    </span>
                                    <div className="mt-1.5 space-y-1">
                                        {shown.map((job) => (
                                            <button
                                                key={job.id}
                                                type="button"
                                                onClick={() =>
                                                    onSelectJob(job.id)
                                                }
                                                aria-pressed={
                                                    selectedJobId === job.id
                                                }
                                                className={cn(
                                                    'block h-[22px] w-full truncate rounded-md border px-2 text-left text-xs leading-5 font-semibold focus-visible:outline-2 focus-visible:outline-focus-ring',
                                                    CHIP[
                                                        toneOf(
                                                            job,
                                                            overlapIds.has(
                                                                job.id,
                                                            ) ||
                                                                sosJobIds.has(
                                                                    job.id,
                                                                ),
                                                        )
                                                    ],
                                                    selectedJobId === job.id &&
                                                        'ring-2 ring-ink',
                                                )}
                                            >
                                                {sosJobIds.has(job.id)
                                                    ? `SOS · ${job.reference}`
                                                    : job.reference}
                                            </button>
                                        ))}
                                        {hidden > 0 && (
                                            <button
                                                type="button"
                                                aria-expanded={openDay === key}
                                                onClick={() =>
                                                    setOpenDay(
                                                        openDay === key
                                                            ? null
                                                            : key,
                                                    )
                                                }
                                                className="inline-flex min-h-7 items-center rounded-xs text-xs font-bold text-brand-link underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
                                            >
                                                +{hidden} more
                                            </button>
                                        )}
                                    </div>
                                    {dayJobs.length > 0 && (
                                        <span className="mt-auto truncate text-xs text-muted">
                                            {dayJobs.length}{' '}
                                            {dayJobs.length === 1
                                                ? 'job'
                                                : 'jobs'}
                                            {crewNeeded > 0
                                                ? ` · ${crewNeeded} needs crew`
                                                : ''}
                                        </span>
                                    )}
                                    {openDay === key && (
                                        <div
                                            role="dialog"
                                            aria-label={`${dayLabel(day)} · ${dayJobs.length} jobs`}
                                            className="absolute top-8 left-10 z-20 w-[296px] rounded-xl border border-line bg-surface shadow-(--shadow-hero)"
                                        >
                                            <div className="flex items-center justify-between border-b border-divider px-4 py-3">
                                                <p className="text-sm font-bold text-ink">
                                                    {dayLabel(day)} ·{' '}
                                                    {dayJobs.length} jobs
                                                </p>
                                                <button
                                                    type="button"
                                                    aria-label="Close day"
                                                    onClick={() =>
                                                        setOpenDay(null)
                                                    }
                                                    className="flex h-7 w-7 items-center justify-center rounded text-ink-soft hover:bg-surface-subtle"
                                                >
                                                    <X
                                                        className="h-4 w-4"
                                                        aria-hidden="true"
                                                    />
                                                </button>
                                            </div>
                                            <ul className="py-1">
                                                {dayJobs.map((job) => {
                                                    const tone = toneOf(
                                                        job,
                                                        overlapIds.has(
                                                            job.id,
                                                        ) ||
                                                            sosJobIds.has(
                                                                job.id,
                                                            ),
                                                    );

                                                    return (
                                                        <li key={job.id}>
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setOpenDay(
                                                                        null,
                                                                    );
                                                                    onSelectJob(
                                                                        job.id,
                                                                    );
                                                                }}
                                                                className="flex h-9 w-full items-center gap-2.5 px-4 text-left hover:bg-surface-subtle"
                                                            >
                                                                <span
                                                                    className={cn(
                                                                        'h-2 w-2 shrink-0 rounded-full',
                                                                        DOT[
                                                                            tone
                                                                        ],
                                                                    )}
                                                                    aria-hidden="true"
                                                                />
                                                                <span className="w-[124px] shrink-0 truncate text-xs font-bold text-ink">
                                                                    {
                                                                        job.reference
                                                                    }
                                                                </span>
                                                                <span
                                                                    className={cn(
                                                                        'truncate text-xs',
                                                                        CHIP[
                                                                            tone
                                                                        ]
                                                                            .split(
                                                                                ' ',
                                                                            )
                                                                            .find(
                                                                                (
                                                                                    cls,
                                                                                ) =>
                                                                                    cls.startsWith(
                                                                                        'text-',
                                                                                    ),
                                                                            ),
                                                                    )}
                                                                >
                                                                    {
                                                                        job
                                                                            .status
                                                                            .label
                                                                    }
                                                                    {needsCrew(
                                                                        job,
                                                                    ) &&
                                                                    tone ===
                                                                        'draft'
                                                                        ? ' · Needs crew'
                                                                        : ''}
                                                                    {overlapIds.has(
                                                                        job.id,
                                                                    )
                                                                        ? ' · Overlap'
                                                                        : ''}
                                                                    {sosJobIds.has(
                                                                        job.id,
                                                                    )
                                                                        ? ' · Open SOS'
                                                                        : ''}
                                                                </span>
                                                            </button>
                                                        </li>
                                                    );
                                                })}
                                            </ul>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                ))}
            </div>
        </section>
    );
}
