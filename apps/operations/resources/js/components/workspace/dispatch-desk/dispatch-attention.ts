import { describeNeeds } from '@/components/dispatch-detail/next-action';
import { localDateKey } from '@/lib/date-utils';
import { clockTime, formatDay } from '@/lib/formatters';
import type {
    DeclinedAssignmentViewModel,
    DispatchAttentionCause,
    DispatchExecutionDelayViewModel,
    DispatchJobViewModel,
} from '@/types/workspace';
import { jobGroup } from './dispatch-desk-job-status';

/*
 * What a dispatch needs, read the same way by Today and the Dispatch desk so
 * one job is never described differently on the two. The server alone decides
 * whether a job needs attention and why (`attention_causes`, FR-DSP-053); this
 * file only words it. Rows of the page snapshot carry no causes: they count as
 * not checked, and show their recorded assignments until the answer is in.
 */

export type ResourceSide = 'personnel' | 'assets';

export function hasCause(
    job: DispatchJobViewModel,
    cause: DispatchAttentionCause,
): boolean {
    return job.attention_causes?.includes(cause) ?? false;
}

export function needsAttention(job: DispatchJobViewModel): boolean {
    return (job.attention_causes?.length ?? 0) > 0;
}

/** People who declined this job and are not replaced; none once it has ended. */
export function declinedCrew(
    job: DispatchJobViewModel,
): DeclinedAssignmentViewModel[] {
    return jobGroup(job) === 'history' ? [] : (job.declined_assignments ?? []);
}

/** "Noel Castillo", "Noel Castillo and Ana Cruz" or "Noel Castillo and 2 others". */
export function declinedNames(job: DispatchJobViewModel): string | null {
    const names = [...new Set(declinedCrew(job).map((person) => person.name))];

    if (names.length === 0) {
        return null;
    }

    if (names.length <= 2) {
        return names.join(' and ');
    }

    return `${names[0]} and ${names.length - 1} others`;
}

/** The reason each person gave, named only when more than one declined. */
export function declinedReasons(job: DispatchJobViewModel): string {
    const people = declinedCrew(job);

    return people
        .map((person) => {
            const reason = person.reason?.trim() || 'Reason not recorded';

            return people.length > 1 ? `${person.name}: ${reason}` : reason;
        })
        .join(' · ');
}

/** The reported delay, while it still counts. */
export function currentDelay(
    job: DispatchJobViewModel,
): DispatchExecutionDelayViewModel | null {
    const isCurrent = job.attention_causes
        ? hasCause(job, 'delayed')
        : jobGroup(job) === 'execution';

    return isCurrent ? (job.latest_delay ?? null) : null;
}

/** "08:48", with its day when that is not today. */
export function plannedTime(value: string | null, now: number): string {
    const date = value ? new Date(value) : null;

    if (!date || Number.isNaN(date.getTime())) {
        return 'not recorded';
    }

    return localDateKey(date) === localDateKey(new Date(now))
        ? clockTime(date)
        : `${formatDay(date)} ${clockTime(date)}`;
}

/**
 * Late against the planned times: "Not started, planned 08:48". Null when the
 * crew reported a delay, which is said as "Delayed" instead.
 */
export function lateReason(
    job: DispatchJobViewModel,
    now = Date.now(),
): string | null {
    if (hasCause(job, 'delayed')) {
        return null;
    }

    if (hasCause(job, 'not_started')) {
        return `Not started, planned ${plannedTime(job.scheduled_start, now)}`;
    }

    return hasCause(job, 'past_end')
        ? `Still open, planned end ${plannedTime(job.scheduled_end, now)}`
        : null;
}

/** Due by tomorrow and not sent: only the resource plan is missing. */
export function lacksPlan(job: DispatchJobViewModel): boolean {
    return hasCause(job, 'plan_missing');
}

/** Saved but never activated, and due by tomorrow. */
export function notSentTag(job: DispatchJobViewModel): string | null {
    if (lacksPlan(job)) {
        return 'No resource plan';
    }

    return hasCause(job, 'ready_to_send') ? 'Not sent' : null;
}

/** Still being prepared, or sent and nobody has set off. */
export function isUnderWay(job: DispatchJobViewModel): boolean {
    return (
        jobGroup(job) !== 'preparation' &&
        !['dispatched', 'accepted'].includes(job.status.value)
    );
}

export function isLateOrDelayed(job: DispatchJobViewModel): boolean {
    return currentDelay(job) !== null || lateReason(job) !== null;
}

/** "about 45 min expected", or says the length was not given. */
export function delayLength(delay: DispatchExecutionDelayViewModel): string {
    return delay.estimated_minutes
        ? `about ${delay.estimated_minutes} min expected`
        : 'length not recorded';
}

function requiredCount(job: DispatchJobViewModel, side: ResourceSide): number {
    return Object.values(
        job.resource_requirements?.[side] ?? {},
    ).reduce<number>((sum, count) => sum + (count ?? 0), 0);
}

function savedCount(job: DispatchJobViewModel, side: ResourceSide): number {
    return side === 'personnel'
        ? job.personnel_assignments.length
        : job.asset_assignments.length;
}

/** Whether a job still being prepared lacks the crew or equipment it needs. */
export function isMissing(
    job: DispatchJobViewModel,
    side: ResourceSide,
): boolean {
    if (job.attention_causes) {
        return hasCause(
            job,
            side === 'personnel' ? 'crew_missing' : 'equipment_missing',
        );
    }

    return (
        jobGroup(job) === 'preparation' &&
        savedCount(job, side) < Math.max(1, requiredCount(job, side))
    );
}

/** A declined place is reported as declined, not as missing crew as well. */
export function reportsMissingCrew(job: DispatchJobViewModel): boolean {
    return isMissing(job, 'personnel') && declinedCrew(job).length === 0;
}

/**
 * The job page already on its assign view, at the part that is short. A project
 * shift is staffed in its coverage record, so it opens there.
 */
export function assignUrl(job: DispatchJobViewModel, returnTo: string): string {
    if (job.project_coverage_url) {
        return job.project_coverage_url;
    }

    let section =
        !isMissing(job, 'personnel') && isMissing(job, 'assets')
            ? 'equipment-candidates'
            : 'crew-candidates';

    if (lacksPlan(job)) {
        section = 'resource-plan';
    }

    const params = new URLSearchParams({ return_to: returnTo });

    return `/operations/dispatch-jobs/${job.id}?${params.toString()}#${section}`;
}

/** "Needs 1 driver and 1 crane operator · 1 saved", as the job page says it. */
export function needsLine(
    job: DispatchJobViewModel,
    side: ResourceSide,
): string {
    const saved = savedCount(job, side);

    return `Needs ${describeNeeds(job, side)}${saved > 0 ? ` · ${saved} saved` : ''}`;
}

/** The short tag for what a job still lacks: "Needs crew", "Needs more equipment". */
export function missingTag(job: DispatchJobViewModel): string | null {
    const crew = reportsMissingCrew(job);
    const equipment = isMissing(job, 'assets');

    if (crew && equipment) {
        return savedCount(job, 'personnel') + savedCount(job, 'assets') === 0
            ? 'Needs crew and equipment'
            : 'Needs more crew and equipment';
    }

    if (crew) {
        return savedCount(job, 'personnel') === 0
            ? 'Needs crew'
            : 'Needs more crew';
    }

    if (equipment) {
        return savedCount(job, 'assets') === 0
            ? 'Needs equipment'
            : 'Needs more equipment';
    }

    return null;
}
