import { isOnlyInUse } from '@/components/workspace/fleet/fleet-readiness';
import type { DerivedConflict } from '@/components/workspace/live-dispatch/live-dispatch-helpers';
import { humanize } from '@/lib/formatters';
import type {
    ApprovalViewModel,
    AssetViewModel,
    DispatchJobViewModel,
    DispatchPriorityValue,
} from '@/types/workspace';
import {
    declinedNames,
    declinedReasons,
    hasCause,
    isMissing,
    missingTag,
    needsLine,
    reportsMissingCrew,
} from './dispatch-attention';
import { HISTORY_STATUSES, scheduleInterval } from './dispatch-desk-job-status';
export {
    PREPARATION_STATUSES,
    EXECUTION_STATUSES,
    HISTORY_STATUSES,
    jobGroup,
    sourceMatches,
    jobOverlapsDate,
    jobOverlapsPeriod,
    jobRunsOn,
    resourceLabel,
    jobNeedsAssignment,
    nextActionForJob,
    dispatchDetailUrl,
    replaceCrewUrl,
    sortByStart,
    formatDeskDate,
    formatDeskPeriod,
    formatDeskTime,
    incomingWorkItems,
} from './dispatch-desk-job-status';
export type {
    DispatchDeskJobGroup,
    IncomingWorkItem,
    NextDispatchAction,
    DispatchDeskPeriod,
} from './dispatch-desk-job-status';
export * from './dispatch-attention';
export {
    deskNextStep,
    deskReadiness,
    SHOWN_BY_SIDE,
} from './dispatch-desk-readiness';
export type { DeskNextStep } from './dispatch-desk-readiness';

function isOverlapping(
    first: DispatchJobViewModel,
    second: DispatchJobViewModel,
): boolean {
    const firstInterval = scheduleInterval(first);
    const secondInterval = scheduleInterval(second);

    if (!firstInterval || !secondInterval) {
        return false;
    }

    return (
        firstInterval.start < secondInterval.end &&
        secondInterval.start < firstInterval.end
    );
}

function severityRank(value: DerivedConflict['severity']): number {
    return value === 'danger' ? 0 : value === 'warning' ? 1 : 2;
}

function unassignedSeverity(
    job: DispatchJobViewModel,
): DerivedConflict['severity'] {
    if (
        job.priority.value === 'emergency' ||
        job.status.value === 'pending_approval'
    ) {
        return 'danger';
    }

    if (job.priority.value === 'priority') {
        return 'warning';
    }

    return 'info';
}

interface Booking {
    job: DispatchJobViewModel;
    resourceId: number;
    label: string;
}

/** Names who or what is booked twice, on each dispatch the server flags for it. */
function doubleBookings(
    bookings: Booking[],
    resource: 'user' | 'asset',
): DerivedConflict[] {
    const byResource = new Map<number, Booking[]>();

    bookings.forEach((booking) => {
        byResource.set(booking.resourceId, [
            ...(byResource.get(booking.resourceId) ?? []),
            booking,
        ]);
    });

    return [...byResource.entries()].flatMap(([resourceId, list]) =>
        list.flatMap((first, index) =>
            list
                .slice(index + 1)
                .filter((second) => isOverlapping(first.job, second.job))
                .flatMap((second) =>
                    [
                        [first, second],
                        [second, first],
                    ]
                        .filter(([own]) =>
                            hasCause(own.job, 'schedule_overlap'),
                        )
                        .map(([own, other]): DerivedConflict => ({
                            id: `desk-overlap-${resource}-${resourceId}-${own.job.id}-${other.job.id}`,
                            type: 'overlap',
                            severity: 'danger',
                            title:
                                resource === 'user'
                                    ? `${first.label} is booked twice`
                                    : `Unit ${first.label} is booked twice`,
                            description: `${first.job.reference} and ${second.job.reference} run at the same time.`,
                            actionRequired:
                                resource === 'user'
                                    ? 'Change the time, or choose someone else.'
                                    : 'Change the time, or choose another unit.',
                            jobId: own.job.id,
                            jobReference: own.job.reference,
                        })),
                ),
        ),
    );
}

const REPAIR_STATUSES = ['under_maintenance', 'under_inspection'];

/** Used only to name the unit behind the server's `unit_problem`. */
export function hasUnitProblem(asset: AssetViewModel): boolean {
    return (
        asset.blocking_work_orders_count > 0 ||
        REPAIR_STATUSES.includes(asset.status.value) ||
        (!asset.is_dispatchable && !isOnlyInUse(asset))
    );
}

function unitProblems(
    job: DispatchJobViewModel,
    assets: AssetViewModel[],
): DerivedConflict[] {
    if (!hasCause(job, 'unit_problem')) {
        return [];
    }

    const units = job.asset_assignments;
    const known = units.filter((assignment) =>
        assets.some(
            (asset) =>
                asset.id === assignment.operational_asset_id &&
                hasUnitProblem(asset),
        ),
    );
    // The unit can be outside the loaded register; one of several is then unnamed.
    const named = known.length > 0 ? known : units.length === 1 ? units : [];
    const subject =
        named.length > 0
            ? `Unit ${named.map((assignment) => assignment.code).join(', ')}`
            : 'A unit on this job';

    return [
        {
            id: `desk-maintenance-${job.id}`,
            type: 'maintenance',
            severity: 'danger',
            title: `${subject} can't be dispatched`,
            description: `${subject} can't be dispatched on ${job.reference}.`,
            actionRequired: 'Open the unit to see why, or choose another one.',
            jobId: job.id,
            jobReference: job.reference,
        },
    ];
}

export function deriveDispatchDeskConflicts({
    jobs,
    assets,
    approvals,
}: {
    jobs: DispatchJobViewModel[];
    assets: AssetViewModel[];
    approvals: ApprovalViewModel[];
}): DerivedConflict[] {
    const conflicts: DerivedConflict[] = [];
    const liveJobs = jobs.filter(
        (job) =>
            !HISTORY_STATUSES.includes(
                job.status.value as (typeof HISTORY_STATUSES)[number],
            ),
    );
    const byJob = new Map(liveJobs.map((job) => [job.id, job]));

    const crewBookings = liveJobs.flatMap((job) =>
        job.personnel_assignments.map((assignment) => ({
            job,
            resourceId: assignment.user_id,
            label: assignment.name,
        })),
    );
    const unitBookings = liveJobs.flatMap((job) =>
        job.asset_assignments.map((assignment) => ({
            job,
            resourceId: assignment.operational_asset_id,
            label: assignment.code,
        })),
    );

    conflicts.push(
        ...doubleBookings(crewBookings, 'user'),
        ...doubleBookings(unitBookings, 'asset'),
    );

    const overlapJobIds = new Set(conflicts.map((conflict) => conflict.jobId));

    liveJobs.forEach((job) => {
        // The other dispatch can be outside the loaded days; the server still knows.
        if (hasCause(job, 'schedule_overlap') && !overlapJobIds.has(job.id)) {
            conflicts.push({
                id: `desk-overlap-server-${job.id}`,
                type: 'overlap',
                severity: 'danger',
                title: 'Booked twice at the same time',
                description: `Crew or a unit on ${job.reference} is also booked on another dispatch at the same time.`,
                actionRequired: 'Change the time, or choose someone else.',
                jobId: job.id,
                jobReference: job.reference,
            });
        }

        conflicts.push(...unitProblems(job, assets));
    });

    approvals.forEach((approval) => {
        if (approval.status.value !== 'pending') {
            return;
        }

        conflicts.push({
            id: `desk-approval-${approval.id}`,
            type: 'approval',
            severity: 'warning',
            title: `Approval waiting: ${humanize(approval.kind)}`,
            description: `${approval.subject.reference} is waiting for a decision.`,
            actionRequired: approval.can_decide
                ? 'Review the requested changes on the dispatch page.'
                : approval.decision_blocker ||
                  'Your role cannot decide this approval.',
            approvalId: approval.id,
            canDecide: approval.can_decide,
            decisionBlocker: approval.decision_blocker,
            jobId:
                approval.subject.status !== null &&
                byJob.has(approval.subject.id)
                    ? approval.subject.id
                    : undefined,
            jobReference: approval.subject.reference,
        });
    });

    liveJobs.forEach((job) => {
        const declined = declinedNames(job);
        const missing = missingTag(job);

        if (declined !== null) {
            conflicts.push({
                id: `desk-declined-${job.id}`,
                type: 'response',
                severity: 'danger',
                title: 'Crew declined',
                description: `${declined} declined ${job.reference}. ${declinedReasons(job)}`,
                actionRequired: 'Choose someone else for this job.',
                jobId: job.id,
                jobReference: job.reference,
            });
        }

        if (missing !== null) {
            const sides = (['personnel', 'assets'] as const).filter((side) =>
                side === 'personnel'
                    ? reportsMissingCrew(job)
                    : isMissing(job, side),
            );

            conflicts.push({
                id: `desk-unassigned-${job.id}`,
                type: 'unassigned',
                severity: unassignedSeverity(job),
                title: missing,
                description: `${job.reference}: ${sides.map((side) => needsLine(job, side)).join('; ')}`,
                actionRequired: 'Assign them before you activate.',
                jobId: job.id,
                jobReference: job.reference,
            });
        }
    });

    const approvalJobIds = new Set(
        conflicts
            .filter((conflict) => conflict.type === 'approval')
            .map((conflict) => conflict.jobId),
    );

    liveJobs.forEach((job) => {
        // The page only carries the latest approvals; the server knows them all.
        if (hasCause(job, 'approval_pending') && !approvalJobIds.has(job.id)) {
            conflicts.push({
                id: `desk-approval-job-${job.id}`,
                type: 'approval',
                severity: 'warning',
                title: 'Approval waiting',
                description: `${job.reference} is waiting for a decision.`,
                actionRequired:
                    'Review the requested changes on the dispatch page.',
                jobId: job.id,
                jobReference: job.reference,
            });
        }

        if (hasCause(job, 'advice_conflict')) {
            conflicts.push({
                id: `desk-advisory-${job.id}`,
                type: 'advisory',
                severity: 'info',
                title: 'AI suggestion needs a check',
                description:
                    'The AI suggestion for this dispatch notes a possible problem.',
                actionRequired: 'Review it on the dispatch page.',
                jobId: job.id,
                jobReference: job.reference,
            });
        }
    });

    return conflicts
        .map((conflict) => {
            const job = conflict.jobId ? byJob.get(conflict.jobId) : undefined;

            return {
                ...conflict,
                jobTitle: job?.title,
                client: job?.client,
                source:
                    job?.source?.label ?? (job ? 'Direct intake' : undefined),
                site: job?.site,
                priority: job?.priority.label,
                priorityValue: job?.priority.value as
                    DispatchPriorityValue | undefined,
                assignedResources: job
                    ? [
                          ...job.personnel_assignments.map(
                              (assignment) => assignment.name,
                          ),
                          ...job.asset_assignments.map(
                              (assignment) => assignment.code,
                          ),
                      ]
                    : [],
                missingResourceTypes: job
                    ? [
                          job.personnel_assignments.length === 0
                              ? 'Personnel'
                              : null,
                          job.asset_assignments.length === 0 ? 'Assets' : null,
                      ].filter((value): value is string => value !== null)
                    : [],
                freshness: job?.updated_at ?? undefined,
                scheduledAt: job?.scheduled_start,
                scheduledEnd: job?.scheduled_end,
            };
        })
        .sort(
            (first, second) =>
                severityRank(first.severity) - severityRank(second.severity),
        );
}
