import type { DerivedConflict } from '@/components/workspace/live-dispatch/live-dispatch-helpers';
import { crewAcceptance } from '@/lib/crew-acceptance';
import {
    dateFromLocalKey,
    localDateKey,
    parseScheduleDate,
    shiftLocalDate,
    shiftLocalMonth,
    startOfMonthLocalDate,
    startOfWeekLocalDate,
} from '@/lib/date-utils';
import { clockTime, formatDay, formatWorkWindow } from '@/lib/formatters';
import type {
    DispatchJobViewModel,
    DispatchSourceViewModel,
    RentalDispatchHandoffViewModel,
    ServiceRequestViewModel,
} from '@/types/workspace';

export type DispatchDeskJobGroup = 'preparation' | 'execution' | 'history';

export interface IncomingWorkItem {
    key: string;
    mode: 'service' | 'rental';
    sourceLabel: string;
    reference: string;
    client: string;
    detail: string;
    status: string;
    sourceId: number;
    linkedJobId: number | null;
}

export interface NextDispatchAction {
    label: string;
    detail: string;
    group: DispatchDeskJobGroup;
}

export const PREPARATION_STATUSES = [
    'draft',
    'pending_approval',
    'scheduled',
] as const;

export const EXECUTION_STATUSES = [
    'dispatched',
    'accepted',
    'en_route',
    'arrived',
    'working',
] as const;

export const HISTORY_STATUSES = ['completed', 'cancelled'] as const;

export function jobGroup(job: DispatchJobViewModel): DispatchDeskJobGroup {
    if (
        PREPARATION_STATUSES.includes(
            job.status.value as (typeof PREPARATION_STATUSES)[number],
        )
    ) {
        return 'preparation';
    }

    if (
        EXECUTION_STATUSES.includes(
            job.status.value as (typeof EXECUTION_STATUSES)[number],
        )
    ) {
        return 'execution';
    }

    return 'history';
}

export function sourceMatches(
    source: DispatchSourceViewModel | null,
    filter: string,
): boolean {
    if (filter === 'all') {
        return true;
    }

    if (filter === 'manual') {
        return (
            source === null ||
            source.type === 'direct' ||
            source.type === 'manual' ||
            source.manual_intake === true
        );
    }

    return source?.type === filter;
}

export function jobOverlapsDate(
    job: Pick<DispatchJobViewModel, 'scheduled_start' | 'scheduled_end'>,
    dateKey: string,
): boolean {
    return jobOverlapsPeriod(job, dateKey, 'day');
}

export type DispatchDeskPeriod = 'day' | 'week' | 'month';

export function scheduleInterval(
    job: Pick<DispatchJobViewModel, 'scheduled_start' | 'scheduled_end'>,
) {
    if (!job.scheduled_start || !job.scheduled_end) {
        return null;
    }

    const start = parseScheduleDate(job.scheduled_start);
    const end = parseScheduleDate(job.scheduled_end);

    if (start === null || end === null) {
        return null;
    }

    if (
        end <= start &&
        /^\d{4}-\d{2}-\d{2}$/.test(job.scheduled_start) &&
        /^\d{4}-\d{2}-\d{2}$/.test(job.scheduled_end) &&
        job.scheduled_start === job.scheduled_end
    ) {
        end.setDate(end.getDate() + 1);
    }

    return end > start ? { start, end } : null;
}

export function jobOverlapsPeriod(
    job: Pick<DispatchJobViewModel, 'scheduled_start' | 'scheduled_end'>,
    dateKey: string,
    period: DispatchDeskPeriod,
): boolean {
    const interval = scheduleInterval(job);
    const date = dateFromLocalKey(dateKey);

    if (!interval || Number.isNaN(date.getTime())) {
        return false;
    }

    let periodStartKey = dateKey;
    let periodEndKey = shiftLocalDate(dateKey, 1);

    if (period === 'week') {
        periodStartKey = startOfWeekLocalDate(dateKey);
        periodEndKey = shiftLocalDate(periodStartKey, 7);
    } else if (period === 'month') {
        const monthStart = startOfMonthLocalDate(dateKey);
        periodStartKey = `${monthStart.getFullYear()}-${String(monthStart.getMonth() + 1).padStart(2, '0')}-01`;
        periodEndKey = shiftLocalMonth(periodStartKey, 1);
    }

    const periodStart = dateFromLocalKey(periodStartKey);
    const periodEnd = dateFromLocalKey(periodEndKey);

    if (
        Number.isNaN(periodStart.getTime()) ||
        Number.isNaN(periodEnd.getTime())
    ) {
        return false;
    }

    return interval.start < periodEnd && interval.end > periodStart;
}

export function resourceLabel(job: DispatchJobViewModel): string {
    const resources = [
        ...job.personnel_assignments.map((assignment) => assignment.name),
        ...job.asset_assignments.map((assignment) => assignment.code),
    ];

    if (resources.length === 0) {
        return 'No crew or equipment assigned';
    }

    if (resources.length <= 2) {
        return resources.join(' · ');
    }

    return `${resources.slice(0, 2).join(' · ')} +${resources.length - 2} shown`;
}

/**
 * Whether a job runs on a day. A job that ends at midnight does not touch the next
 * day, and one without a usable end is shown on its start day.
 */
export function jobRunsOn(
    job: Pick<DispatchJobViewModel, 'scheduled_start' | 'scheduled_end'>,
    dateKey: string,
): boolean {
    if (scheduleInterval(job)) {
        return jobOverlapsDate(job, dateKey);
    }

    const start = parseScheduleDate(job.scheduled_start);

    return start !== null && localDateKey(start) === dateKey;
}

export function jobNeedsAssignment(job: DispatchJobViewModel): boolean {
    return (
        job.status.value === 'draft' ||
        (PREPARATION_STATUSES.includes(
            job.status.value as (typeof PREPARATION_STATUSES)[number],
        ) &&
            (job.personnel_assignments.length === 0 ||
                job.asset_assignments.length === 0))
    );
}

export function nextActionForJob(
    job: DispatchJobViewModel,
    conflicts: readonly DerivedConflict[],
): NextDispatchAction {
    const jobConflicts = conflicts.filter(
        (conflict) => conflict.jobId === job.id,
    );
    const hasPendingApproval = jobConflicts.some(
        (conflict) => conflict.type === 'approval',
    );

    if (hasPendingApproval) {
        return {
            label: 'Review approval',
            detail: 'An approval decision is required before activation.',
            group: 'preparation',
        };
    }

    if (job.status.value === 'draft') {
        return {
            label: 'Review schedule and resources',
            detail:
                jobConflicts.length > 0
                    ? `${jobConflicts.length} issue${jobConflicts.length === 1 ? '' : 's'} need review before activation.`
                    : 'Choose the crew and equipment, then check the job page.',
            group: 'preparation',
        };
    }

    // Dispatches no longer wait for approval, so a job left in the legacy
    // pending_approval status is reviewed for activation like a scheduled one.
    if (
        job.status.value === 'scheduled' ||
        job.status.value === 'pending_approval'
    ) {
        return {
            label: 'Review readiness before activation',
            detail:
                jobConflicts.length > 0
                    ? `${jobConflicts.length} recorded blocker${jobConflicts.length === 1 ? '' : 's'} need review.`
                    : 'Open the job page to check it and activate.',
            group: 'preparation',
        };
    }

    const execution: Record<string, string> = {
        dispatched: 'Crew to accept the job',
        accepted: 'Crew to set off',
        en_route: 'Crew to arrive',
        arrived: 'Crew to start work',
        working: 'Crew to finish the work',
    };

    if (job.status.value in execution) {
        const step =
            job.status.value === 'dispatched' && crewAcceptance(job)
                ? 'accepted'
                : job.status.value;

        return {
            label: execution[step],
            detail: 'The crew reports each step from the field app.',
            group: 'execution',
        };
    }

    return {
        label:
            job.status.value === 'cancelled'
                ? 'Review cancellation record'
                : 'Review completion record',
        detail: 'Open the job page to see its record.',
        group: 'history',
    };
}

/** Earliest start first; undated drafts go last. */
export function sortByStart(
    jobs: DispatchJobViewModel[],
): DispatchJobViewModel[] {
    const startOf = (job: DispatchJobViewModel) =>
        parseScheduleDate(job.scheduled_start)?.getTime() ??
        Number.MAX_SAFE_INTEGER;

    return [...jobs].sort(
        (left, right) =>
            startOf(left) - startOf(right) ||
            left.reference.localeCompare(right.reference),
    );
}

/** Where on the job page each group of dispatches is worked on. */
const DETAIL_SECTIONS: Record<DispatchDeskJobGroup, string> = {
    preparation: '#assignment-summary',
    execution: '#field-execution',
    history: '',
};

/** The job page for a dispatch, remembering the desk view to come back to. */
export function dispatchDetailUrl(
    job: DispatchJobViewModel,
    returnTo: string,
): string {
    const params = new URLSearchParams({ return_to: returnTo });

    return `/operations/dispatch-jobs/${job.id}?${params.toString()}${DETAIL_SECTIONS[jobGroup(job)]}`;
}

/**
 * The job page opens the right way to replace a declined person from this hash.
 * A project shift is staffed in its coverage record, so it opens there.
 */
export function replaceCrewUrl(
    job: DispatchJobViewModel,
    returnTo: string,
): string {
    if (job.project_coverage_url) {
        return job.project_coverage_url;
    }

    const params = new URLSearchParams({ return_to: returnTo });

    return `/operations/dispatch-jobs/${job.id}?${params.toString()}#replace-crew`;
}

/** "Today, Wed 7 Oct", "Mon 12 Oct", or "Mon 4 Jan 2027" in another year. */
export function formatDeskDate(dateKey: string, today = new Date()): string {
    const date = dateFromLocalKey(dateKey);
    const todayKey = localDateKey(today);
    const day =
        date.getFullYear() === today.getFullYear()
            ? formatDay(date)
            : `${formatDay(date)} ${date.getFullYear()}`;

    if (dateKey === todayKey) {
        return `Today, ${day}`;
    }

    if (dateKey === shiftLocalDate(todayKey, 1)) {
        return `Tomorrow, ${day}`;
    }

    if (dateKey === shiftLocalDate(todayKey, -1)) {
        return `Yesterday, ${day}`;
    }

    return day;
}

/** What a board shows: a day, "Mon 9 Nov – Sun 15 Nov" or "November 2026". */
export function formatDeskPeriod(
    dateKey: string,
    period: DispatchDeskPeriod,
    today = new Date(),
): string {
    if (period === 'month') {
        return new Intl.DateTimeFormat('en-GB', {
            month: 'long',
            year: 'numeric',
        }).format(dateFromLocalKey(dateKey));
    }

    if (period === 'day') {
        return formatDeskDate(dateKey, today);
    }

    const first = startOfWeekLocalDate(dateKey);
    const last = dateFromLocalKey(shiftLocalDate(first, 6));
    const year =
        last.getFullYear() === today.getFullYear()
            ? ''
            : ` ${last.getFullYear()}`;

    return `${formatDay(dateFromLocalKey(first))} – ${formatDay(last)}${year}`;
}

/**
 * Clock times when the dispatch sits inside the selected day ("08:00–12:00"),
 * otherwise the full window with its day ("Thu 8 Oct, 22:00 – Fri 9 Oct, 06:00").
 */
export function formatDeskTime(
    job: DispatchJobViewModel,
    dateKey: string | null,
): string {
    const start = parseScheduleDate(job.scheduled_start);
    const end = parseScheduleDate(job.scheduled_end);

    if (
        dateKey !== null &&
        start !== null &&
        localDateKey(start) === dateKey &&
        (end === null || localDateKey(end) === dateKey)
    ) {
        return end === null
            ? clockTime(start)
            : `${clockTime(start)}–${clockTime(end)}`;
    }

    return formatWorkWindow(job.scheduled_start, job.scheduled_end);
}

export function incomingWorkItems({
    serviceRequests,
    rentalHandoffs,
}: {
    serviceRequests: ServiceRequestViewModel[];
    rentalHandoffs: RentalDispatchHandoffViewModel[];
}): IncomingWorkItem[] {
    return [
        ...serviceRequests
            .filter((request) => request.dispatch_jobs_count === 0)
            .map((request): IncomingWorkItem => ({
                key: `service-${request.id}`,
                mode: 'service',
                sourceLabel: 'Service request',
                reference: request.reference,
                client: request.client.company_name,
                detail:
                    request.project_name ||
                    request.service_type ||
                    request.location ||
                    'Service demand awaiting dispatch',
                status: request.status.label,
                sourceId: request.id,
                linkedJobId: null,
            })),
        ...rentalHandoffs
            .filter((handoff) => !handoff.dispatch_job_id)
            .map((handoff): IncomingWorkItem => ({
                key: `rental-${handoff.id}`,
                mode: 'rental',
                sourceLabel: 'Rental delivery',
                reference: handoff.reference,
                client: handoff.client.company_name,
                detail: handoff.location || 'Delivery location needs review',
                status: handoff.status.label,
                sourceId: handoff.id,
                linkedJobId: handoff.dispatch_job_id,
            })),
    ];
}
