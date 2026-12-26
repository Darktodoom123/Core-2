import {
    AlertTriangle,
    CalendarDays,
    ChevronLeft,
    ChevronRight,
    X,
} from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import {
    isDateOnlyValue,
    isValidLocalDateKey,
    localDateKey,
    parseScheduleDate,
    shiftLocalDate,
    shiftLocalMonth,
    startOfMonthLocalDate,
} from '@/lib/date-utils';
import { cn } from '@/lib/utils';
import type {
    AssetViewModel,
    DispatchJobViewModel,
    DispatchResourceUserViewModel,
} from '@/types/workspace';

/** Categories shared by the day, week, and month schedule-board surfaces. */
export type ScheduleBoardCategory =
    'all' | 'cranes' | 'trucks' | 'equipment' | 'personnel';

/** The minimum conflict shape needed to mark a scheduled day. */
export interface ScheduleBoardConflict {
    description: string;
    jobId?: number;
}

export interface ScheduleBoardMonthViewProps {
    jobs: DispatchJobViewModel[];
    selectedDate: string;
    onSelectDate: (date: string) => void;
    onSelectJob: (jobId: number) => void;
    category: ScheduleBoardCategory;
    conflictsOnly: boolean;
    derivedConflicts: readonly ScheduleBoardConflict[];
    assets?: AssetViewModel[];
    users?: DispatchResourceUserViewModel[];
}

interface LocalDateSpan {
    start: string;
    end: string;
}

interface CalendarDay {
    date: Date;
    key: string;
}

/**
 * Month planning surface for the live dispatch board.
 *
 * The calendar is intentionally a planning surface rather than a replacement
 * for the hourly day board: it answers where work lands in a month, surfaces
 * conflicts, and hands the selected date/job back to the parent for detail.
 */
export function ScheduleBoardMonthView({
    jobs,
    selectedDate,
    onSelectDate,
    onSelectJob,
    category,
    conflictsOnly,
    derivedConflicts,
    assets = [],
}: ScheduleBoardMonthViewProps) {
    const todayKey = localDateKey(new Date());
    const safeSelectedDate = isValidLocalDateKey(selectedDate)
        ? selectedDate
        : todayKey;
    const monthStart = startOfMonthLocalDate(safeSelectedDate);
    const gridDays = buildMonthGrid(monthStart);
    const gridStart = gridDays[0]?.key ?? safeSelectedDate;
    const gridEnd = gridDays.at(-1)?.key ?? safeSelectedDate;
    const [popoverDayKey, setPopoverDayKey] = useState<string | null>(null);
    const popoverRef = useRef<HTMLDivElement | null>(null);
    const popoverTriggerRef = useRef<HTMLButtonElement | null>(null);
    const popoverTitleId = useId();

    useEffect(() => {
        if (!popoverDayKey) {
            return;
        }

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                setPopoverDayKey(null);
                requestAnimationFrame(() => popoverTriggerRef.current?.focus());
            }
        };

        const handlePointerDown = (event: MouseEvent) => {
            const target = event.target as Node | null;

            if (
                target &&
                popoverRef.current &&
                !popoverRef.current.contains(target) &&
                target !== popoverTriggerRef.current
            ) {
                setPopoverDayKey(null);
            }
        };

        document.addEventListener('keydown', handleKeyDown);
        document.addEventListener('mousedown', handlePointerDown);

        return () => {
            document.removeEventListener('keydown', handleKeyDown);
            document.removeEventListener('mousedown', handlePointerDown);
        };
    }, [popoverDayKey]);

    const visibleJobs = jobs.filter((job) => {
        if (!jobMatchesCategory(job, category, assets)) {
            return false;
        }

        return (
            !conflictsOnly ||
            derivedConflicts.some((conflict) =>
                conflictAppliesToJob(conflict, job),
            )
        );
    });

    const jobsByDate = indexJobsByDate(visibleJobs, gridStart, gridEnd);
    const monthJobs = visibleJobs.filter((job) => {
        const span = localDateSpanForJob(job);

        return Boolean(span && span.start <= gridEnd && span.end >= gridStart);
    });
    const monthConflictCount = monthJobs.reduce(
        (count, job) =>
            count +
            derivedConflicts.filter((conflict) =>
                conflictAppliesToJob(conflict, job),
            ).length,
        0,
    );

    const monthHeading = new Intl.DateTimeFormat(undefined, {
        month: 'long',
        year: 'numeric',
    }).format(monthStart);

    const goToMonth = (offset: number) => {
        onSelectDate(shiftLocalMonth(safeSelectedDate, offset));
    };

    return (
        <div className="elevation-1 overflow-hidden rounded-xl border border-border-raised bg-surface">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface-subtle px-4 py-3 sm:px-5">
                <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface text-ink">
                        <CalendarDays className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                        <h3 className="truncate text-sm font-semibold text-ink">
                            {monthHeading}
                        </h3>
                        <p
                            className="text-xs text-ink-soft"
                            role="status"
                            aria-live="polite"
                        >
                            {monthJobs.length}{' '}
                            {monthJobs.length === 1
                                ? 'scheduled job'
                                : 'scheduled jobs'}
                            {monthConflictCount > 0 && (
                                <>
                                    <span aria-hidden="true"> · </span>
                                    {monthConflictCount}{' '}
                                    {monthConflictCount === 1
                                        ? 'conflict'
                                        : 'conflicts'}
                                </>
                            )}
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-1.5">
                    <button
                        type="button"
                        onClick={() => goToMonth(-1)}
                        className="inline-flex min-h-11 min-w-11 items-center gap-1 rounded-lg border border-line-strong bg-surface px-2.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        aria-label="Show previous month"
                    >
                        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                        <span className="hidden sm:inline">Previous</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => onSelectDate(todayKey)}
                        className="inline-flex min-h-11 items-center rounded-lg border border-line-strong bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:bg-surface-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        aria-label="Show current month"
                    >
                        Today
                    </button>
                    <button
                        type="button"
                        onClick={() => goToMonth(1)}
                        className="inline-flex min-h-11 min-w-11 items-center gap-1 rounded-lg border border-line-strong bg-surface px-2.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        aria-label="Show next month"
                    >
                        <span className="hidden sm:inline">Next</span>
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                </div>
            </div>

            <div
                className="workspace-scroll-region"
                role="region"
                aria-label={`${monthHeading} dispatch schedule scroll region`}
                tabIndex={0}
            >
                <div className="min-w-[44rem]">
                    <div
                        className="grid grid-cols-7 border-b border-line bg-surface-subtle"
                        role="row"
                    >
                        {WEEKDAY_LABELS.map((label) => (
                            <div
                                key={label.short}
                                className="border-r border-line px-2 py-2 text-center text-[11px] font-semibold tracking-wide text-ink-soft last:border-r-0"
                                role="columnheader"
                                aria-label={label.long}
                            >
                                <span className="sm:hidden">{label.short}</span>
                                <span className="hidden sm:inline">
                                    {label.long}
                                </span>
                            </div>
                        ))}
                    </div>

                    <div
                        role="grid"
                        aria-label={`${monthHeading} dispatch schedule`}
                    >
                        {Array.from({ length: 6 }, (_, weekIndex) => (
                            <div
                                key={`week-${weekIndex}`}
                                className="grid grid-cols-7"
                                role="row"
                            >
                                {gridDays
                                    .slice(weekIndex * 7, weekIndex * 7 + 7)
                                    .map((day, dayIndex) => {
                                        const dayJobs =
                                            jobsByDate.get(day.key) ?? [];
                                        const visibleDayJobs = dayJobs.slice(
                                            0,
                                            3,
                                        );
                                        const overflowCount = Math.max(
                                            0,
                                            dayJobs.length - 3,
                                        );
                                        const isPopoverOpen =
                                            popoverDayKey === day.key;
                                        const dayConflicts =
                                            countConflictsForJobs(
                                                dayJobs,
                                                derivedConflicts,
                                            );
                                        const isCurrentMonth =
                                            day.date.getMonth() ===
                                            monthStart.getMonth();
                                        const isToday = day.key === todayKey;
                                        const isSelected =
                                            day.key === safeSelectedDate;

                                        return (
                                            <div
                                                key={day.key}
                                                className={cn(
                                                    'relative flex min-h-32 min-w-0 flex-col border-r border-b border-line p-1.5 last:border-r-0 sm:min-h-36 sm:p-2',
                                                    !isCurrentMonth &&
                                                        'bg-surface-subtle/45',
                                                    isSelected &&
                                                        'bg-surface-subtle',
                                                )}
                                                role="gridcell"
                                                aria-selected={isSelected}
                                            >
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        onSelectDate(day.key)
                                                    }
                                                    className={cn(
                                                        'flex min-h-11 w-full items-start justify-between gap-1 rounded-md px-1.5 py-1 text-left text-xs transition-colors hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                                                        !isCurrentMonth &&
                                                            'text-ink-soft/70',
                                                        isSelected &&
                                                            'border border-ink bg-surface font-semibold text-ink',
                                                    )}
                                                    aria-current={
                                                        isToday
                                                            ? 'date'
                                                            : undefined
                                                    }
                                                    aria-pressed={isSelected}
                                                    aria-label={formatDayLabel(
                                                        day.date,
                                                        dayJobs.length,
                                                        dayConflicts,
                                                    )}
                                                >
                                                    <span
                                                        className={cn(
                                                            'inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1',
                                                            isToday &&
                                                                'bg-ink text-surface',
                                                        )}
                                                    >
                                                        {day.date.getDate()}
                                                    </span>
                                                    {dayJobs.length > 0 && (
                                                        <span className="pt-1 text-[10px] font-medium text-ink-soft">
                                                            {dayJobs.length}{' '}
                                                            {dayJobs.length ===
                                                            1
                                                                ? 'job'
                                                                : 'jobs'}
                                                        </span>
                                                    )}
                                                </button>

                                                {dayConflicts > 0 && (
                                                    <div className="mt-1 inline-flex w-fit max-w-full items-center gap-1 rounded bg-warning-soft px-1.5 py-1 text-[10px] font-semibold text-warning-strong">
                                                        <AlertTriangle
                                                            className="h-3 w-3 shrink-0"
                                                            aria-hidden="true"
                                                        />
                                                        <span>
                                                            {dayConflicts}{' '}
                                                            {dayConflicts === 1
                                                                ? 'conflict'
                                                                : 'conflicts'}
                                                        </span>
                                                    </div>
                                                )}

                                                {dayJobs.length > 0 && (
                                                    <div className="mt-1.5 space-y-1">
                                                        {visibleDayJobs.map(
                                                            (job) => (
                                                                <MonthJobChip
                                                                    key={job.id}
                                                                    job={job}
                                                                    derivedConflicts={
                                                                        derivedConflicts
                                                                    }
                                                                    onSelect={
                                                                        onSelectJob
                                                                    }
                                                                />
                                                            ),
                                                        )}
                                                        {overflowCount > 0 && (
                                                            <button
                                                                type="button"
                                                                aria-expanded={
                                                                    isPopoverOpen
                                                                }
                                                                aria-haspopup="dialog"
                                                                onClick={(
                                                                    event,
                                                                ) => {
                                                                    if (
                                                                        isPopoverOpen
                                                                    ) {
                                                                        setPopoverDayKey(
                                                                            null,
                                                                        );
                                                                    } else {
                                                                        popoverTriggerRef.current =
                                                                            event.currentTarget;
                                                                        setPopoverDayKey(
                                                                            day.key,
                                                                        );
                                                                        requestAnimationFrame(
                                                                            () =>
                                                                                popoverRef.current?.focus(),
                                                                        );
                                                                    }
                                                                }}
                                                                className="flex min-h-11 w-full items-center justify-center rounded-md border border-line bg-surface-subtle px-1.5 py-0.5 text-[10px] font-semibold text-ink hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring lg:min-h-8"
                                                            >
                                                                +{overflowCount}{' '}
                                                                more
                                                            </button>
                                                        )}
                                                    </div>
                                                )}

                                                {isPopoverOpen && (
                                                    <div
                                                        ref={popoverRef}
                                                        role="dialog"
                                                        aria-modal="false"
                                                        aria-labelledby={
                                                            popoverTitleId
                                                        }
                                                        tabIndex={-1}
                                                        className={cn(
                                                            'elevation-4 absolute z-30 w-64 rounded-xl border border-border-raised bg-surface p-2.5 outline-none',
                                                            weekIndex >= 4
                                                                ? 'bottom-full mb-1'
                                                                : 'top-full mt-1',
                                                            dayIndex >= 4
                                                                ? 'right-0'
                                                                : 'left-0',
                                                        )}
                                                    >
                                                        <div className="mb-2 flex items-center justify-between gap-2 border-b border-line pb-1.5">
                                                            <h4
                                                                id={
                                                                    popoverTitleId
                                                                }
                                                                className="text-xs font-semibold text-ink"
                                                            >
                                                                {new Intl.DateTimeFormat(
                                                                    undefined,
                                                                    {
                                                                        month: 'short',
                                                                        day: 'numeric',
                                                                    },
                                                                ).format(
                                                                    day.date,
                                                                )}{' '}
                                                                (
                                                                {dayJobs.length}
                                                                )
                                                            </h4>
                                                            <button
                                                                type="button"
                                                                aria-label="Close day dispatches"
                                                                onClick={() => {
                                                                    setPopoverDayKey(
                                                                        null,
                                                                    );
                                                                    requestAnimationFrame(
                                                                        () =>
                                                                            popoverTriggerRef.current?.focus(),
                                                                    );
                                                                }}
                                                                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-ink-soft hover:bg-surface-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring lg:min-h-8 lg:min-w-8"
                                                            >
                                                                <X
                                                                    className="h-3.5 w-3.5"
                                                                    aria-hidden="true"
                                                                />
                                                            </button>
                                                        </div>
                                                        <div className="max-h-56 space-y-1 overflow-y-auto">
                                                            {dayJobs.map(
                                                                (job) => (
                                                                    <MonthJobChip
                                                                        key={
                                                                            job.id
                                                                        }
                                                                        job={
                                                                            job
                                                                        }
                                                                        derivedConflicts={
                                                                            derivedConflicts
                                                                        }
                                                                        onSelect={(
                                                                            jobId,
                                                                        ) => {
                                                                            setPopoverDayKey(
                                                                                null,
                                                                            );
                                                                            onSelectJob(
                                                                                jobId,
                                                                            );
                                                                        }}
                                                                    />
                                                                ),
                                                            )}
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
}

function MonthJobChip({
    job,
    derivedConflicts,
    onSelect,
}: {
    job: DispatchJobViewModel;
    derivedConflicts: readonly ScheduleBoardConflict[];
    onSelect: (jobId: number) => void;
}) {
    const hasConflict = derivedConflicts.some((conflict) =>
        conflictAppliesToJob(conflict, job),
    );

    return (
        <button
            type="button"
            onClick={() => onSelect(job.id)}
            className={cn(
                'block min-h-11 w-full rounded-md border px-1.5 py-1 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                monthJobTone(job, hasConflict),
            )}
            title={`${job.reference}: ${job.title}`}
            aria-label={`Open dispatch ${job.reference}: ${job.title}`}
        >
            <span className="flex items-center justify-between gap-1">
                <span className="truncate text-[10px] font-bold text-ink">
                    {job.reference}
                </span>
                {hasConflict && (
                    <AlertTriangle
                        className="h-3 w-3 shrink-0 text-danger"
                        aria-hidden="true"
                    />
                )}
            </span>
            <span className="block truncate text-[10px] leading-tight text-ink-soft">
                {job.title}
            </span>
        </button>
    );
}

const WEEKDAY_LABELS = [
    { short: 'Sun', long: 'Sunday' },
    { short: 'Mon', long: 'Monday' },
    { short: 'Tue', long: 'Tuesday' },
    { short: 'Wed', long: 'Wednesday' },
    { short: 'Thu', long: 'Thursday' },
    { short: 'Fri', long: 'Friday' },
    { short: 'Sat', long: 'Saturday' },
] as const;

export function buildMonthGrid(monthStart: Date): CalendarDay[] {
    const firstGridDate = new Date(
        monthStart.getFullYear(),
        monthStart.getMonth(),
        1 - monthStart.getDay(),
    );

    return Array.from({ length: 42 }, (_, index) => {
        const date = new Date(firstGridDate);
        date.setDate(firstGridDate.getDate() + index);

        return { date, key: localDateKey(date) };
    });
}

function indexJobsByDate(
    jobs: DispatchJobViewModel[],
    gridStart: string,
    gridEnd: string,
): Map<string, DispatchJobViewModel[]> {
    const jobsByDate = new Map<string, DispatchJobViewModel[]>();

    for (const job of jobs) {
        const span = localDateSpanForJob(job);

        if (!span || span.end < gridStart || span.start > gridEnd) {
            continue;
        }

        let dateKey = span.start < gridStart ? gridStart : span.start;
        const lastDate = span.end > gridEnd ? gridEnd : span.end;

        while (dateKey <= lastDate) {
            const dayJobs = jobsByDate.get(dateKey) ?? [];
            dayJobs.push(job);
            jobsByDate.set(dateKey, dayJobs);
            dateKey = shiftLocalDate(dateKey, 1);
        }
    }

    return jobsByDate;
}

function localDateSpanForJob(job: DispatchJobViewModel): LocalDateSpan | null {
    const start = parseScheduleDate(job.scheduled_start);

    if (!start) {
        return null;
    }

    const end = job.scheduled_end
        ? parseScheduleDate(job.scheduled_end)
        : new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);

    if (!end || end <= start) {
        // A date-only same-day range is a valid all-day single-day record.
        if (
            isDateOnlyValue(job.scheduled_start) &&
            isDateOnlyValue(job.scheduled_end) &&
            localDateKey(start) === localDateKey(end ?? new Date(Number.NaN))
        ) {
            return { start: localDateKey(start), end: localDateKey(start) };
        }

        return null;
    }

    const lastCoveredInstant = new Date(end.getTime() - 1);

    return {
        start: localDateKey(start),
        end: localDateKey(lastCoveredInstant),
    };
}

function jobMatchesCategory(
    job: DispatchJobViewModel,
    category: ScheduleBoardCategory,
    assets: AssetViewModel[],
): boolean {
    if (category === 'all') {
        return true;
    }

    if (category === 'personnel') {
        return job.personnel_assignments.length > 0;
    }

    return job.asset_assignments.some((assignment) => {
        const asset = assets.find(
            (candidate) =>
                candidate.id === assignment.operational_asset_id ||
                candidate.code === assignment.code,
        );
        const kind = (asset?.kind || assignment.type || '').toLowerCase();

        if (category === 'cranes') {
            return kind.includes('crane');
        }

        if (category === 'trucks') {
            return kind.includes('truck') || kind.includes('vehicle');
        }

        return (
            !kind.includes('crane') &&
            !kind.includes('truck') &&
            !kind.includes('vehicle')
        );
    });
}

function conflictAppliesToJob(
    conflict: ScheduleBoardConflict,
    job: DispatchJobViewModel,
): boolean {
    if (conflict.jobId !== undefined) {
        return conflict.jobId === job.id;
    }

    const description = conflict.description.toLowerCase();

    return (
        description.includes(job.reference.toLowerCase()) ||
        description.includes(job.title.toLowerCase())
    );
}

function countConflictsForJobs(
    jobs: DispatchJobViewModel[],
    conflicts: readonly ScheduleBoardConflict[],
): number {
    return conflicts.filter((conflict) =>
        jobs.some((job) => conflictAppliesToJob(conflict, job)),
    ).length;
}

function formatDayLabel(
    date: Date,
    jobCount: number,
    conflictCount: number,
): string {
    const dayLabel = new Intl.DateTimeFormat(undefined, {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
    }).format(date);
    const jobLabel = `${jobCount} ${jobCount === 1 ? 'scheduled job' : 'scheduled jobs'}`;
    const conflictLabel =
        conflictCount > 0
            ? `, ${conflictCount} ${conflictCount === 1 ? 'conflict' : 'conflicts'}`
            : '';

    return `${dayLabel}, ${jobLabel}${conflictLabel}`;
}

function monthJobTone(job: DispatchJobViewModel, hasConflict: boolean) {
    if (hasConflict || job.priority.value === 'emergency') {
        return 'border-danger/60 bg-danger-soft/60 hover:bg-danger-soft';
    }

    if (job.priority.value === 'priority') {
        return 'border-warning/60 bg-warning-soft/60 hover:bg-warning-soft';
    }

    if (job.status.value === 'completed') {
        return 'border-success/30 bg-success-soft/20 hover:bg-success-soft/40';
    }

    if (
        ['working', 'active', 'en_route', 'dispatched'].includes(
            job.status.value,
        )
    ) {
        return 'border-info/40 bg-info-soft text-info-strong hover:bg-info-soft/80';
    }

    return 'border-line bg-surface hover:border-ink hover:bg-surface-subtle';
}
