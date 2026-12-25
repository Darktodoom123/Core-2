import {
    EXECUTION_STATUSES,
    jobNeedsAssignment,
    sourceMatches,
} from '@/components/workspace/dispatch-desk/dispatch-desk-helpers';
import { parseScheduleDate } from '@/lib/date-utils';
import { humanize } from '@/lib/formatters';
import type { AssetViewModel, DispatchJobViewModel } from '@/types/workspace';
import {
    CATEGORY_LABELS,
    CATEGORY_ORDER,
    HOS_WARNING_STATUSES,
    HOUR_MS,
    compareNullableTimestamps,
    fleetBucket,
    isSameLocalDay,
} from './manager-dashboard-model.helpers';
import type {
    FleetBucket,
    FleetCategorySummary,
    FleetSummary,
    JobInterval,
    ScheduleSourceFilter,
    ScheduleState,
    ScheduleSummary,
    TimelineBar,
    TimelineWindow,
} from './manager-dashboard-model.types';

export function summarizeFleet(
    assets: AssetViewModel[],
    assetsTotal: number | undefined,
    now: number,
): FleetSummary {
    const counts: Record<FleetBucket, number> = {
        available: 0,
        on_job: 0,
        maintenance: 0,
        blocked: 0,
        not_cleared: 0,
    };
    const categories = new Map<string, FleetCategorySummary>();
    const warnedOperators = new Set<string>();
    let dvirsToday = 0;

    for (const asset of assets) {
        const bucket = fleetBucket(asset);
        const categoryValue = asset.category ?? 'other';
        const category = categories.get(categoryValue) ?? {
            value: categoryValue,
            label:
                CATEGORY_LABELS[categoryValue] ??
                asset.category_label ??
                humanize(categoryValue),
            total: 0,
            inService: 0,
            available: 0,
        };

        counts[bucket] += 1;
        category.total += 1;
        category.inService += Number(
            bucket === 'available' || bucket === 'on_job',
        );
        category.available += Number(bucket === 'available');
        categories.set(categoryValue, category);

        if (isSameLocalDay(asset.latest_dvir?.completed_at, now)) {
            dvirsToday += 1;
        }

        if (
            asset.hos &&
            (asset.hos.dole_warning ||
                HOS_WARNING_STATUSES.includes(asset.hos.fatigue_status))
        ) {
            warnedOperators.add(
                asset.active_operator
                    ? `operator-${asset.active_operator.id}`
                    : `asset-${asset.id}`,
            );
        }
    }

    const loaded = assets.length;
    const inService = counts.available + counts.on_job;

    return {
        loaded,
        total: Math.max(assetsTotal ?? loaded, loaded),
        partial: (assetsTotal ?? loaded) > loaded,
        counts,
        inService,
        readinessPercent:
            loaded > 0 ? Math.round((inService / loaded) * 100) : null,
        categories: [...categories.values()].sort(
            (left, right) =>
                (CATEGORY_ORDER.indexOf(left.value) + 1 || 99) -
                    (CATEGORY_ORDER.indexOf(right.value) + 1 || 99) ||
                left.label.localeCompare(right.label),
        ),
        dvirsToday,
        hosWarnings: warnedOperators.size,
    };
}

export const SCHEDULE_STATE_ORDER: readonly ScheduleState[] = [
    'in_progress',
    'scheduled',
    'awaiting_approval',
    'needs_resources',
];

export const SCHEDULE_STATE_LABELS: Record<ScheduleState, string> = {
    in_progress: 'In progress',
    scheduled: 'Scheduled',
    awaiting_approval: 'Awaiting approval',
    needs_resources: 'Needs resources',
};

const SOURCE_FILTER_VALUES: Record<ScheduleSourceFilter, string> = {
    all: 'all',
    service: 'service_request',
    rental: 'rental_reservation',
    manual: 'manual',
};

export function isExecutionJob(job: DispatchJobViewModel): boolean {
    return (EXECUTION_STATUSES as readonly string[]).includes(job.status.value);
}

export function scheduleState(job: DispatchJobViewModel): ScheduleState {
    if (isExecutionJob(job)) {
        return 'in_progress';
    }

    if (job.status.value === 'pending_approval') {
        return 'awaiting_approval';
    }

    return jobNeedsAssignment(job) ? 'needs_resources' : 'scheduled';
}

export function matchesScheduleSource(
    job: DispatchJobViewModel,
    filter: ScheduleSourceFilter,
): boolean {
    return sourceMatches(job.source, SOURCE_FILTER_VALUES[filter]);
}

/** Same grouping as the dispatch desk source filter: non-Core 1 work is manual intake. */
export function sourceLabel(
    job: DispatchJobViewModel,
): 'Service' | 'Rental' | 'Manual' {
    if (matchesScheduleSource(job, 'service')) {
        return 'Service';
    }

    return matchesScheduleSource(job, 'rental') ? 'Rental' : 'Manual';
}

export function jobInterval(job: DispatchJobViewModel): JobInterval | null {
    const start = parseScheduleDate(job.scheduled_start);
    const end = parseScheduleDate(job.scheduled_end);

    if (!start || !end || end <= start) {
        return null;
    }

    return { start, end };
}

export function localDayBounds(now: number): { start: Date; end: Date } {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);

    return { start, end };
}

/** Separates jobs that overlap today from undated preparation drafts. */
export function partitionTodayJobs(
    jobs: DispatchJobViewModel[],
    now: number,
): { dated: DispatchJobViewModel[]; undated: DispatchJobViewModel[] } {
    const day = localDayBounds(now);
    const dated: DispatchJobViewModel[] = [];
    const undated: DispatchJobViewModel[] = [];

    for (const job of jobs) {
        const interval = jobInterval(job);

        if (interval) {
            if (interval.start < day.end && interval.end > day.start) {
                dated.push(job);
            }
        } else if (!job.scheduled_start && !job.scheduled_end) {
            undated.push(job);
        }
    }

    return { dated, undated };
}

/** Active work first, then by start time; matches the dispatch desk ranking. */
export function sortScheduleJobs(
    jobs: DispatchJobViewModel[],
): DispatchJobViewModel[] {
    return [...jobs].sort(
        (left, right) =>
            Number(isExecutionJob(right)) - Number(isExecutionJob(left)) ||
            compareNullableTimestamps(
                left.scheduled_start,
                right.scheduled_start,
            ) ||
            left.reference.localeCompare(right.reference),
    );
}

export function summarizeSchedule(
    jobs: DispatchJobViewModel[],
): ScheduleSummary {
    const counts: Record<ScheduleState, number> = {
        in_progress: 0,
        scheduled: 0,
        awaiting_approval: 0,
        needs_resources: 0,
    };
    let delayReported = 0;

    for (const job of jobs) {
        counts[scheduleState(job)] += 1;

        if (isExecutionJob(job) && job.latest_delay) {
            delayReported += 1;
        }
    }

    return { total: jobs.length, counts, delayReported };
}

export function countBySource(
    jobs: DispatchJobViewModel[],
): Record<ScheduleSourceFilter, number> {
    return {
        all: jobs.length,
        service: jobs.filter((job) => matchesScheduleSource(job, 'service'))
            .length,
        rental: jobs.filter((job) => matchesScheduleSource(job, 'rental'))
            .length,
        manual: jobs.filter((job) => matchesScheduleSource(job, 'manual'))
            .length,
    };
}

const DEFAULT_WINDOW_START_HOUR = 7;
const DEFAULT_WINDOW_END_HOUR = 17;

/** 07:00–17:00 like the Day board, widened to fit today's scheduled work. */
export function timelineWindow(
    jobs: DispatchJobViewModel[],
    now: number,
): TimelineWindow {
    const day = localDayBounds(now);
    let startHour = DEFAULT_WINDOW_START_HOUR;
    let endHour = DEFAULT_WINDOW_END_HOUR;

    for (const job of jobs) {
        const interval = jobInterval(job);

        if (!interval) {
            continue;
        }

        const clampedStart =
            interval.start < day.start ? day.start : interval.start;
        const clampedEnd = interval.end > day.end ? day.end : interval.end;
        const jobStartHour =
            (clampedStart.getTime() - day.start.getTime()) / HOUR_MS;
        const jobEndHour =
            (clampedEnd.getTime() - day.start.getTime()) / HOUR_MS;

        startHour = Math.min(startHour, Math.floor(jobStartHour));
        endHour = Math.max(endHour, Math.ceil(jobEndHour));
    }

    startHour = Math.max(0, startHour);
    endHour = Math.min(24, Math.max(endHour, startHour + 1));

    const start = new Date(day.start.getTime() + startHour * HOUR_MS);
    const end = new Date(day.start.getTime() + endHour * HOUR_MS);

    return {
        start,
        end,
        hours: Array.from(
            { length: endHour - startHour },
            (_, index) => startHour + index,
        ),
    };
}

export function timelineBar(
    job: DispatchJobViewModel,
    window: TimelineWindow,
): TimelineBar | null {
    const interval = jobInterval(job);

    if (!interval) {
        return null;
    }

    const span = window.end.getTime() - window.start.getTime();
    const start = Math.max(interval.start.getTime(), window.start.getTime());
    const end = Math.min(interval.end.getTime(), window.end.getTime());

    if (end <= start || span <= 0) {
        return null;
    }

    return {
        leftPercent: ((start - window.start.getTime()) / span) * 100,
        widthPercent: ((end - start) / span) * 100,
        startsBeforeWindow: interval.start < window.start,
        endsAfterWindow: interval.end > window.end,
    };
}

export function nowMarkerPercent(
    window: TimelineWindow,
    now: number,
): number | null {
    const span = window.end.getTime() - window.start.getTime();
    const offset = now - window.start.getTime();

    if (span <= 0 || offset < 0 || offset > span) {
        return null;
    }

    return (offset / span) * 100;
}

/** Server-ranked active and upcoming work, used when today is empty. */
export function upcomingJobs(
    jobs: DispatchJobViewModel[],
    excludedIds: ReadonlySet<number>,
    limit = 5,
): DispatchJobViewModel[] {
    return jobs
        .filter(
            (job) =>
                !['completed', 'cancelled'].includes(job.status.value) &&
                !excludedIds.has(job.id),
        )
        .slice(0, limit);
}

export function dispatchDetailHref(jobId: number): string {
    const params = new URLSearchParams({ return_to: '/?view=overview' });

    return `/operations/dispatch-jobs/${jobId}?${params.toString()}`;
}
