import { AlertTriangle } from 'lucide-react';
import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useSosJobIds } from '@/components/sos/active-sos';
import type { DerivedConflict } from '@/components/workspace/live-dispatch/live-dispatch-helpers';
import { localDateKey } from '@/lib/date-utils';
import { cn } from '@/lib/utils';
import type { DispatchJobViewModel } from '@/types/workspace';
import { currentDelay, lateReason, notSentTag } from './dispatch-attention';
import {
    declinedNames,
    jobRunsOn,
    missingTag,
    sortByStart,
} from './dispatch-desk-helpers';
import { MonthDayList } from './month-day-list';
import type { MonthTone as Tone } from './month-day-list';

const CHIPS_PER_DAY = 3;

/** v3 T02 chips: full tint and border, never a coloured side edge. */
const CHIP: Record<Tone, string> = {
    draft: 'border-warning-edge/50 bg-warning-soft text-warning',
    info: 'border-info/30 bg-info-soft text-info',
    danger: 'border-danger/30 bg-danger-soft text-danger',
    success: 'border-success/30 bg-success-soft text-success',
    neutral: 'border-neutral-fg/25 bg-pill-neutral text-neutral-fg',
};

function toneOf(job: DispatchJobViewModel, isUrgent: boolean): Tone {
    const value = job.status.value;

    if (isUrgent) {
        return 'danger';
    }

    // 'draft' is the warning tint.
    if (
        value === 'draft' ||
        value === 'pending_approval' ||
        lateReason(job) !== null
    ) {
        return 'draft';
    }

    if (value === 'dispatched' || value === 'accepted') {
        return 'success';
    }

    return value === 'completed' || value === 'cancelled' ? 'neutral' : 'info';
}

/** What to say beside a job's status, most pressing first. */
function flagsOf(
    job: DispatchJobViewModel,
    hasOpenSos: boolean,
    isOverlapping: boolean,
): string[] {
    const late = lateReason(job);

    return [
        hasOpenSos ? 'SOS active' : null,
        declinedNames(job) !== null ? 'Crew declined' : null,
        currentDelay(job) !== null ? 'Delayed' : null,
        late !== null ? `Late: ${late}` : null,
        isOverlapping ? 'Overlap' : null,
        missingTag(job),
        notSentTag(job),
    ].filter((flag): flag is string => flag !== null);
}

/**
 * v3 T02 month calendar: Mon–Sun weeks, up to three chips a day, "+N more"
 * opens the day's list. A job is on every day it runs, so a day's count equals
 * the list for that day. Selecting a chip opens the docked panel.
 */
export function MonthBoard({
    jobs,
    matchingJobIds = null,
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
    const openDayTrigger = useRef<HTMLButtonElement | null>(null);
    const today = localDateKey(new Date());
    const anchor = new Date(`${date}T00:00:00`);
    const monthStart = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const gridStart = new Date(
        monthStart.getFullYear(),
        monthStart.getMonth(),
        1 - ((monthStart.getDay() + 6) % 7),
    );
    const days = Array.from(
        { length: 42 },
        (_, index) =>
            new Date(
                gridStart.getFullYear(),
                gridStart.getMonth(),
                gridStart.getDate() + index,
            ),
    );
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
    const orderedJobs = sortByStart(jobs);
    const isUrgent = (job: DispatchJobViewModel) =>
        currentDelay(job) !== null ||
        overlapIds.has(job.id) ||
        sosJobIds.has(job.id) ||
        declinedNames(job) !== null;

    const wordsFor = (job: DispatchJobViewModel) => [
        job.status.label,
        ...flagsOf(job, sosJobIds.has(job.id), overlapIds.has(job.id)),
    ];

    const dayLabel = (day: Date) =>
        new Intl.DateTimeFormat('en-GB', {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
        }).format(day);

    // Edge to edge on the narrowest phones: seven days need 44px each.
    return (
        <section
            aria-label="Month calendar"
            className="min-w-0 overflow-clip rounded-xl border border-line bg-surface shadow-(--shadow-card) max-[359px]:-mx-4 max-[359px]:rounded-none max-[359px]:border-x-0"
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
            {/* A phone fits seven short days; a tablet scrolls the full ones. */}
            <div
                role="region"
                aria-label="Month schedule days"
                tabIndex={0}
                className="workspace-scroll-region mt-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring max-lg:overflow-x-auto"
            >
                <div
                    role="grid"
                    aria-label="Dispatches by day"
                    className="border-t border-line md:max-lg:min-w-[640px]"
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
                                    className="flex items-center text-xs font-bold text-ink-soft max-md:justify-center md:pl-2.5"
                                >
                                    {name}
                                </span>
                            ),
                        )}
                    </div>
                    {weeks.map((week, weekIndex) => (
                        <div
                            key={localDateKey(week[0])}
                            role="row"
                            className="relative grid grid-cols-7 border-t border-divider"
                        >
                            {week.map((day, dayIndex) => {
                                const key = localDateKey(day);
                                const allDayJobs = orderedJobs.filter((job) =>
                                    jobRunsOn(job, key),
                                );
                                const dayJobs = matchingJobIds
                                    ? allDayJobs.filter((job) =>
                                          matchingJobIds.has(job.id),
                                      )
                                    : allDayJobs;
                                const isFiltered =
                                    dayJobs.length < allDayJobs.length;
                                const countLabel = `${isFiltered ? `${dayJobs.length} of ` : ''}${allDayJobs.length} ${allDayJobs.length === 1 ? 'job' : 'jobs'}`;
                                const inMonth =
                                    day.getMonth() === anchor.getMonth();
                                const shown = dayJobs.slice(0, CHIPS_PER_DAY);
                                const hidden = dayJobs.length - shown.length;
                                const crewNeeded = dayJobs.filter(
                                    (job) => missingTag(job) !== null,
                                ).length;
                                const crewDeclined = dayJobs.filter(
                                    (job) => declinedNames(job) !== null,
                                ).length;
                                const problems = dayJobs.filter(
                                    (job) =>
                                        isUrgent(job) ||
                                        missingTag(job) !== null ||
                                        lateReason(job) !== null,
                                ).length;
                                const openOrClose = (
                                    trigger: HTMLButtonElement,
                                ) => {
                                    openDayTrigger.current = trigger;
                                    setOpenDay(openDay === key ? null : key);
                                };

                                return (
                                    <div
                                        key={key}
                                        role="gridcell"
                                        aria-label={`${dayLabel(day)}, ${countLabel}`}
                                        className={cn(
                                            'relative flex min-w-0 flex-col border-r border-divider last:border-r-0 max-md:min-h-16 max-md:items-center max-md:pt-1 md:static md:min-h-[158px] md:px-2 md:pt-2 md:pb-2',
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
                                        {allDayJobs.length > 0 && (
                                            <button
                                                type="button"
                                                aria-haspopup="dialog"
                                                aria-expanded={openDay === key}
                                                aria-label={[
                                                    `Open ${dayLabel(day)}: ${countLabel}`,
                                                    problems > 0
                                                        ? `${problems} ${problems === 1 ? 'needs' : 'need'} action`
                                                        : null,
                                                ]
                                                    .filter(Boolean)
                                                    .join(', ')}
                                                onClick={(event) =>
                                                    openOrClose(
                                                        event.currentTarget,
                                                    )
                                                }
                                                className="absolute inset-0 flex flex-col items-center justify-end gap-0.5 pb-1 text-xs font-bold text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring md:hidden"
                                            >
                                                <span className="tabular-nums">
                                                    {isFiltered
                                                        ? `${dayJobs.length}/${allDayJobs.length}`
                                                        : allDayJobs.length}
                                                </span>
                                                {problems > 0 && (
                                                    <AlertTriangle
                                                        className="size-3.5 text-danger"
                                                        aria-hidden="true"
                                                    />
                                                )}
                                            </button>
                                        )}
                                        <div className="mt-1.5 space-y-1 max-md:hidden">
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
                                                    aria-label={[
                                                        job.reference,
                                                        ...wordsFor(job),
                                                    ].join(', ')}
                                                    title={[
                                                        job.reference,
                                                        ...wordsFor(job),
                                                    ].join(', ')}
                                                    className={cn(
                                                        'block min-h-[22px] w-full rounded-md border px-1.5 py-0.5 text-left text-xs leading-4 font-semibold break-words focus-visible:outline-2 focus-visible:outline-focus-ring',
                                                        CHIP[
                                                            toneOf(
                                                                job,
                                                                isUrgent(job),
                                                            )
                                                        ],
                                                        selectedJobId ===
                                                            job.id &&
                                                            'ring-2 ring-ink',
                                                    )}
                                                >
                                                    {sosJobIds.has(job.id)
                                                        ? `SOS · ${job.reference}`
                                                        : lateReason(job) !==
                                                            null
                                                          ? `Late · ${job.reference}`
                                                          : notSentTag(job)
                                                            ? `${notSentTag(job)} · ${job.reference}`
                                                            : job.reference}
                                                </button>
                                            ))}
                                            {hidden > 0 && (
                                                <button
                                                    type="button"
                                                    aria-haspopup="dialog"
                                                    aria-expanded={
                                                        openDay === key
                                                    }
                                                    aria-label={`${hidden} more ${hidden === 1 ? 'dispatch' : 'dispatches'} on ${dayLabel(day)}`}
                                                    onClick={(event) =>
                                                        openOrClose(
                                                            event.currentTarget,
                                                        )
                                                    }
                                                    className="inline-flex min-h-7 items-center rounded-xs text-xs font-bold text-brand-link underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
                                                >
                                                    +{hidden} more
                                                </button>
                                            )}
                                        </div>
                                        {allDayJobs.length > 0 && (
                                            <span className="mt-auto pt-1 text-xs break-words text-muted max-md:hidden">
                                                {[
                                                    countLabel,
                                                    crewDeclined > 0
                                                        ? `${crewDeclined} declined`
                                                        : null,
                                                    crewNeeded > 0
                                                        ? `${crewNeeded} to assign`
                                                        : null,
                                                ]
                                                    .filter(Boolean)
                                                    .join(' · ')}
                                            </span>
                                        )}
                                        {openDay === key && (
                                            <MonthDayList
                                                label={`${dayLabel(day)} · ${countLabel}`}
                                                entries={dayJobs.map((job) => ({
                                                    id: job.id,
                                                    reference: job.reference,
                                                    line: wordsFor(job).join(
                                                        ' · ',
                                                    ),
                                                    tone: toneOf(
                                                        job,
                                                        isUrgent(job),
                                                    ),
                                                }))}
                                                column={dayIndex}
                                                opensUp={weekIndex > 2}
                                                onSelect={(id) => {
                                                    setOpenDay(null);
                                                    onSelectJob(id);
                                                }}
                                                onDismiss={() =>
                                                    setOpenDay(null)
                                                }
                                                onClose={() => {
                                                    setOpenDay(null);
                                                    openDayTrigger.current?.focus();
                                                }}
                                            />
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    ))}
                </div>
            </div>
            <p className="flex items-center gap-1.5 border-t border-line px-4 py-3 text-xs text-ink-soft md:hidden">
                <AlertTriangle
                    className="size-3.5 shrink-0 text-danger"
                    aria-hidden="true"
                />
                Needs action. Tap a day to see its jobs.
            </p>
        </section>
    );
}
