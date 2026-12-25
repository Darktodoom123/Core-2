import {
    AlertTriangle,
    CalendarDays,
    ChevronLeft,
    ChevronRight,
    Clock,
    SearchX,
} from 'lucide-react';
import { useMemo } from 'react';
import { EmptyState, Panel } from '@/components/ui';
import { getScheduleAwareStatus } from '@/components/workspace/resource-schedule-status';
import {
    dateFromLocalKey,
    localDateKey,
    shiftLocalDate,
    startOfWeekLocalDate,
    weekDateKeys,
} from '@/lib/date-utils';
import { cn } from '@/lib/utils';
import {
    classifyAsset,
    formatDateLabel,
    formatJobTime,
    formatWeekRange,
    getAssetStatusTone,
    jobHasConflict,
    jobMatchesCategory,
    jobOverlapsLocalDate,
    jobTone,
} from './schedule-board-week-view.helpers';
import type {
    ScheduleBoardWeekViewProps,
    WeekResourceRow,
} from './schedule-board-week-view.helpers';
export { jobOverlapsLocalDate } from './schedule-board-week-view.helpers';
export type {
    ScheduleBoardWeekCategory,
    ScheduleBoardConflict,
    ScheduleBoardWeekViewProps,
    ScheduleBoardResourceCategory,
} from './schedule-board-week-view.helpers';

export function ScheduleBoardWeekView({
    jobs,
    selectedDate,
    onSelectDate,
    onSelectJob,
    category,
    conflictsOnly,
    derivedConflicts,
    assets = [],
    users = [],
}: ScheduleBoardWeekViewProps) {
    const safeSelectedDate = dateFromLocalKey(selectedDate)
        ? selectedDate
        : localDateKey(new Date());
    const week = useMemo(
        () => weekDateKeys(safeSelectedDate),
        [safeSelectedDate],
    );
    const todayKey = localDateKey(new Date());
    const currentWeekStart = startOfWeekLocalDate(todayKey);
    const weekStart = week[0];

    const visibleJobs = useMemo(
        () =>
            jobs.filter(
                (job) =>
                    jobMatchesCategory(job, category, assets) &&
                    (!conflictsOnly || jobHasConflict(job, derivedConflicts)) &&
                    week.some((date) => jobOverlapsLocalDate(job, date)),
            ),
        [assets, category, conflictsOnly, derivedConflicts, jobs, week],
    );

    const rows = useMemo(() => {
        const resourceRows: WeekResourceRow[] = [];
        const representedJobIds = new Set<number>();
        const addResourceRow = (row: WeekResourceRow) => {
            if (row.jobs.length === 0) {
                return;
            }

            if (conflictsOnly && !row.hasConflict) {
                return;
            }

            row.jobs.forEach((job) => representedJobIds.add(job.id));
            resourceRows.push(row);
        };

        for (const asset of assets) {
            const resourceCategory = classifyAsset(asset);

            if (category !== 'all' && category !== resourceCategory) {
                continue;
            }

            const assignedJobs = visibleJobs.filter((job) =>
                job.asset_assignments.some(
                    (assignment) =>
                        assignment.operational_asset_id === asset.id ||
                        assignment.code === asset.code,
                ),
            );

            const assetStatus = getScheduleAwareStatus(
                asset.status.label,
                getAssetStatusTone(
                    asset.status.value,
                    asset.blocking_work_orders_count,
                ),
                assignedJobs,
            );

            addResourceRow({
                id: `asset-${asset.id}`,
                name: asset.name || asset.code,
                code: asset.code,
                category: resourceCategory,
                statusLabel: assetStatus.label,
                statusTone: assetStatus.tone,
                jobs: assignedJobs,
                hasConflict: assignedJobs.some((job) =>
                    jobHasConflict(job, derivedConflicts),
                ),
            });
        }

        if (category === 'all' || category === 'personnel') {
            for (const user of users) {
                const assignedJobs = visibleJobs.filter((job) =>
                    job.personnel_assignments.some(
                        (assignment) => assignment.user_id === user.id,
                    ),
                );

                const userStatus = getScheduleAwareStatus(
                    user.is_active ? 'Active' : 'Inactive',
                    user.is_active ? 'success' : 'error',
                    assignedJobs,
                );

                addResourceRow({
                    id: `user-${user.id}`,
                    name: user.name,
                    code: user.role_label ?? 'Personnel',
                    category: 'personnel',
                    statusLabel: userStatus.label,
                    statusTone: userStatus.tone,
                    jobs: assignedJobs,
                    hasConflict: assignedJobs.some((job) =>
                        jobHasConflict(job, derivedConflicts),
                    ),
                });
            }
        }

        const unassignedJobs = visibleJobs.filter(
            (job) => !representedJobIds.has(job.id),
        );

        if (unassignedJobs.length > 0) {
            resourceRows.push({
                id: 'unassigned-jobs',
                name: 'Unassigned work',
                code: 'Needs resource review',
                category: 'unassigned',
                statusLabel: 'Review',
                statusTone: 'warning',
                jobs: unassignedJobs,
                hasConflict: unassignedJobs.some((job) =>
                    jobHasConflict(job, derivedConflicts),
                ),
            });
        }

        // Keep a job-level schedule visible when the parent has not supplied
        // resource catalogs yet. The surface remains useful during loading or
        // partial rollout without inventing resource assignments.
        if (resourceRows.length === 0 && visibleJobs.length > 0) {
            resourceRows.push({
                id: 'scheduled-jobs',
                name: 'Scheduled jobs',
                code: 'Resource details unavailable',
                category: 'unassigned',
                statusLabel: 'Schedule',
                statusTone: 'info',
                jobs: visibleJobs,
                hasConflict: visibleJobs.some((job) =>
                    jobHasConflict(job, derivedConflicts),
                ),
            });
        }

        return resourceRows;
    }, [assets, category, conflictsOnly, derivedConflicts, users, visibleJobs]);

    const weekJobCount = visibleJobs.length;

    return (
        <section aria-label="Weekly schedule board">
            <Panel className="overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 md:px-5">
                    <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-subtle text-ink">
                            <CalendarDays
                                className="h-5 w-5"
                                aria-hidden="true"
                            />
                        </div>
                        <div className="min-w-0">
                            <h3 className="truncate text-sm font-semibold text-ink">
                                Week of {formatWeekRange(week)}
                            </h3>
                            <p
                                className="mt-0.5 text-xs text-ink-soft"
                                role="status"
                                aria-live="polite"
                            >
                                {weekJobCount} scheduled job
                                {weekJobCount === 1 ? '' : 's'} across seven
                                days
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={() =>
                                onSelectDate(shiftLocalDate(weekStart, -7))
                            }
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                            aria-label="Show previous week"
                        >
                            <ChevronLeft
                                className="h-4 w-4"
                                aria-hidden="true"
                            />
                            Previous week
                        </button>
                        <button
                            type="button"
                            onClick={() => onSelectDate(todayKey)}
                            className={cn(
                                'inline-flex min-h-11 items-center rounded-lg px-3 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                                weekStart === currentWeekStart
                                    ? 'border border-ink bg-surface-subtle text-ink'
                                    : 'border border-line-strong bg-surface text-ink hover:bg-surface-subtle',
                            )}
                            aria-label="Show current week"
                            aria-pressed={weekStart === currentWeekStart}
                        >
                            This week
                        </button>
                        <button
                            type="button"
                            onClick={() =>
                                onSelectDate(shiftLocalDate(weekStart, 7))
                            }
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                            aria-label="Show next week"
                        >
                            Next week
                            <ChevronRight
                                className="h-4 w-4"
                                aria-hidden="true"
                            />
                        </button>
                    </div>
                </div>

                {visibleJobs.length === 0 ? (
                    <EmptyState
                        compact
                        icon={SearchX}
                        title={
                            conflictsOnly
                                ? 'No conflicting jobs in this week'
                                : 'No scheduled jobs in this week'
                        }
                        message={
                            conflictsOnly
                                ? 'Turn off Conflicts only or choose another week to review more work.'
                                : 'Choose another week or adjust the resource category to find scheduled work.'
                        }
                        announce
                    />
                ) : (
                    <div
                        className="workspace-scroll-region"
                        role="region"
                        aria-label="Weekly resource schedule scroll region"
                        tabIndex={0}
                    >
                        <div
                            className="min-w-[72rem]"
                            role="grid"
                            aria-label="Weekly resource schedule"
                        >
                            <div
                                className="grid grid-cols-[14rem_repeat(7,minmax(8rem,1fr))] border-b border-line bg-surface-subtle text-xs font-semibold"
                                role="row"
                            >
                                <div
                                    className="border-r border-line px-4 py-3 text-ink"
                                    role="columnheader"
                                >
                                    Resource &amp; status
                                </div>
                                {week.map((date) => {
                                    const dayJobs = visibleJobs.filter((job) =>
                                        jobOverlapsLocalDate(job, date),
                                    );
                                    const isToday = date === todayKey;
                                    const isSelected =
                                        date === safeSelectedDate;

                                    return (
                                        <div
                                            key={date}
                                            className={cn(
                                                'border-r border-line px-2 py-2 last:border-r-0',
                                                isToday && 'bg-surface-subtle',
                                            )}
                                            role="columnheader"
                                            aria-current={
                                                isToday ? 'date' : undefined
                                            }
                                        >
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    onSelectDate(date)
                                                }
                                                className={cn(
                                                    'flex min-h-11 w-full flex-col items-center justify-center rounded-md px-1 text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                                                    isSelected
                                                        ? 'border border-ink bg-surface font-semibold text-ink'
                                                        : 'hover:bg-surface',
                                                )}
                                                aria-label={`Show ${formatDateLabel(date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}`}
                                                aria-pressed={isSelected}
                                            >
                                                <span className="text-[11px] tracking-[0.08em] text-ink-soft uppercase">
                                                    {formatDateLabel(date, {
                                                        weekday: 'short',
                                                    })}
                                                </span>
                                                <span className="mt-0.5 text-sm font-bold text-ink">
                                                    {formatDateLabel(date, {
                                                        month: 'short',
                                                        day: 'numeric',
                                                    })}
                                                </span>
                                                <span className="mt-0.5 text-[10px] font-medium text-ink-soft">
                                                    {dayJobs.length} job
                                                    {dayJobs.length === 1
                                                        ? ''
                                                        : 's'}
                                                    {isToday ? ' · Today' : ''}
                                                </span>
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>

                            <div className="divide-y divide-line">
                                {rows.map((row) => (
                                    <div
                                        key={row.id}
                                        className="grid grid-cols-[14rem_repeat(7,minmax(8rem,1fr))] items-stretch"
                                        role="row"
                                    >
                                        <div
                                            className="flex min-h-28 items-start justify-between gap-2 border-r border-line px-4 py-3"
                                            role="rowheader"
                                        >
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-1.5">
                                                    <p className="truncate text-xs font-semibold text-ink">
                                                        {row.name}
                                                    </p>
                                                    {row.hasConflict && (
                                                        <AlertTriangle
                                                            className="h-3.5 w-3.5 shrink-0 text-danger"
                                                            aria-label="Conflict on resource"
                                                        />
                                                    )}
                                                </div>
                                                <p className="mt-0.5 truncate text-[11px] text-ink-soft">
                                                    {row.code}
                                                </p>
                                            </div>
                                            <span
                                                className={cn(
                                                    'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide transition-colors',
                                                    row.statusTone ===
                                                        'success' &&
                                                        'border border-success/25 bg-success-soft text-success-strong',
                                                    row.statusTone ===
                                                        'brand' &&
                                                        'border border-border-control bg-surface-subtle text-ink',
                                                    row.statusTone === 'info' &&
                                                        'border border-info/25 bg-info-soft text-info-strong',
                                                    row.statusTone ===
                                                        'warning' &&
                                                        'border border-warning/30 bg-warning-soft text-warning-strong',
                                                    row.statusTone ===
                                                        'error' &&
                                                        'border border-danger/25 bg-danger-soft text-danger',
                                                    row.statusTone ===
                                                        'neutral' &&
                                                        'border border-line-strong bg-surface-subtle text-ink-soft',
                                                )}
                                            >
                                                {row.statusLabel}
                                            </span>
                                        </div>

                                        {week.map((date) => {
                                            const dayJobs = row.jobs.filter(
                                                (job) =>
                                                    jobOverlapsLocalDate(
                                                        job,
                                                        date,
                                                    ),
                                            );
                                            const isToday = date === todayKey;
                                            const isSelected =
                                                date === safeSelectedDate;

                                            return (
                                                <div
                                                    key={`${row.id}-${date}`}
                                                    className={cn(
                                                        'min-h-28 border-r border-line p-1.5 last:border-r-0',
                                                        isToday &&
                                                            'bg-surface-subtle',
                                                        isSelected &&
                                                            'ring-1 ring-ink/30 ring-inset',
                                                    )}
                                                    role="gridcell"
                                                    aria-label={`${row.name}, ${formatDateLabel(date, { weekday: 'long', month: 'long', day: 'numeric' })}`}
                                                >
                                                    <div className="space-y-1.5">
                                                        {dayJobs.map((job) => {
                                                            const hasConflict =
                                                                jobHasConflict(
                                                                    job,
                                                                    derivedConflicts,
                                                                );

                                                            return (
                                                                <button
                                                                    key={`${row.id}-${date}-job-${job.id}`}
                                                                    type="button"
                                                                    onClick={() =>
                                                                        onSelectJob(
                                                                            job.id,
                                                                        )
                                                                    }
                                                                    className={cn(
                                                                        'flex min-h-16 w-full flex-col justify-between rounded-lg border px-2 py-1.5 text-left shadow-xs transition-colors hover:brightness-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                                                                        jobTone(
                                                                            job,
                                                                            hasConflict,
                                                                        ),
                                                                    )}
                                                                    title={`${job.reference}: ${job.title} (${job.client})`}
                                                                    aria-label={`${job.reference}, ${job.title}, ${formatJobTime(job, date)}${hasConflict ? ', conflict' : ''}`}
                                                                >
                                                                    <span className="flex items-center justify-between gap-1 text-[11px] font-bold tracking-tight">
                                                                        <span className="truncate">
                                                                            {
                                                                                job.reference
                                                                            }
                                                                        </span>
                                                                        {hasConflict && (
                                                                            <AlertTriangle
                                                                                className="h-3.5 w-3.5 shrink-0"
                                                                                aria-hidden="true"
                                                                            />
                                                                        )}
                                                                    </span>
                                                                    <span className="truncate text-[10px] leading-tight font-medium">
                                                                        {
                                                                            job.title
                                                                        }
                                                                    </span>
                                                                    <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-medium opacity-80">
                                                                        <Clock
                                                                            className="h-3 w-3 shrink-0"
                                                                            aria-hidden="true"
                                                                        />
                                                                        {formatJobTime(
                                                                            job,
                                                                            date,
                                                                        )}
                                                                    </span>
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                )}
            </Panel>
        </section>
    );
}
