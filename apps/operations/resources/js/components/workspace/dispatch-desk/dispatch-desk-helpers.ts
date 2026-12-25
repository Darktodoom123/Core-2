import type { DerivedConflict } from '@/components/workspace/live-dispatch-workspace';
import { humanize } from '@/lib/formatters';
import type {
    ApprovalViewModel,
    AssetViewModel,
    DispatchJobViewModel,
    DispatchPriorityValue,
    GptRecommendationViewModel,
} from '@/types/workspace';
import { HISTORY_STATUSES, scheduleInterval } from './dispatch-desk-job-status';
export {
    PREPARATION_STATUSES,
    EXECUTION_STATUSES,
    HISTORY_STATUSES,
    jobGroup,
    sourceMatches,
    jobOverlapsDate,
    jobOverlapsPeriod,
    resourceLabel,
    jobNeedsAssignment,
    nextActionForJob,
    dispatchDetailUrl,
    formatDeskDate,
    formatDeskTime,
    incomingWorkItems,
} from './dispatch-desk-job-status';
export type {
    DispatchDeskJobGroup,
    IncomingWorkItem,
    NextDispatchAction,
    DispatchDeskPeriod,
} from './dispatch-desk-job-status';
export { deskNextStep, deskReadiness } from './dispatch-desk-readiness';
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

export function deriveDispatchDeskConflicts({
    jobs,
    assets,
    approvals,
    gptRecommendations,
}: {
    jobs: DispatchJobViewModel[];
    assets: AssetViewModel[];
    approvals: ApprovalViewModel[];
    gptRecommendations: GptRecommendationViewModel[];
}): DerivedConflict[] {
    const conflicts: DerivedConflict[] = [];
    const liveJobs = jobs.filter(
        (job) =>
            !HISTORY_STATUSES.includes(
                job.status.value as (typeof HISTORY_STATUSES)[number],
            ),
    );
    const byJob = new Map(liveJobs.map((job) => [job.id, job]));

    const personnel = new Map<
        number,
        Array<{ job: DispatchJobViewModel; name: string }>
    >();
    liveJobs.forEach((job) =>
        job.personnel_assignments.forEach((assignment) => {
            const list = personnel.get(assignment.user_id) ?? [];
            list.push({ job, name: assignment.name });
            personnel.set(assignment.user_id, list);
        }),
    );

    personnel.forEach((assignments, userId) => {
        for (let index = 0; index < assignments.length; index += 1) {
            for (let next = index + 1; next < assignments.length; next += 1) {
                const first = assignments[index];
                const second = assignments[next];

                if (!isOverlapping(first.job, second.job)) {
                    continue;
                }

                conflicts.push({
                    id: `desk-overlap-user-${userId}-${first.job.id}-${second.job.id}`,
                    type: 'overlap',
                    severity: 'danger',
                    title: 'Personnel schedule overlap',
                    description: `${first.name} is assigned to overlapping schedules: ${first.job.reference} and ${second.job.reference}.`,
                    actionRequired:
                        'Adjust the schedule or reassign personnel in the dispatch detail.',
                    jobId: first.job.id,
                    jobReference: first.job.reference,
                });
                conflicts.push({
                    id: `desk-overlap-user-${userId}-${second.job.id}-${first.job.id}`,
                    type: 'overlap',
                    severity: 'danger',
                    title: 'Personnel schedule overlap',
                    description: `${second.name} is assigned to overlapping schedules: ${first.job.reference} and ${second.job.reference}.`,
                    actionRequired:
                        'Adjust the schedule or reassign personnel in the dispatch detail.',
                    jobId: second.job.id,
                    jobReference: second.job.reference,
                });
            }
        }
    });

    const assetAssignments = new Map<
        number,
        Array<{ job: DispatchJobViewModel; code: string }>
    >();
    liveJobs.forEach((job) =>
        job.asset_assignments.forEach((assignment) => {
            const list =
                assetAssignments.get(assignment.operational_asset_id) ?? [];
            list.push({ job, code: assignment.code });
            assetAssignments.set(assignment.operational_asset_id, list);
        }),
    );

    assetAssignments.forEach((assignments, assetId) => {
        for (let index = 0; index < assignments.length; index += 1) {
            for (let next = index + 1; next < assignments.length; next += 1) {
                const first = assignments[index];
                const second = assignments[next];

                if (!isOverlapping(first.job, second.job)) {
                    continue;
                }

                conflicts.push({
                    id: `desk-overlap-asset-${assetId}-${first.job.id}-${second.job.id}`,
                    type: 'overlap',
                    severity: 'danger',
                    title: 'Asset schedule overlap',
                    description: `${first.code} is assigned to overlapping schedules: ${first.job.reference} and ${second.job.reference}.`,
                    actionRequired:
                        'Adjust the schedule or replace the asset in the dispatch detail.',
                    jobId: first.job.id,
                    jobReference: first.job.reference,
                });
                conflicts.push({
                    id: `desk-overlap-asset-${assetId}-${second.job.id}-${first.job.id}`,
                    type: 'overlap',
                    severity: 'danger',
                    title: 'Asset schedule overlap',
                    description: `${second.code} is assigned to overlapping schedules: ${first.job.reference} and ${second.job.reference}.`,
                    actionRequired:
                        'Adjust the schedule or replace the asset in the dispatch detail.',
                    jobId: second.job.id,
                    jobReference: second.job.reference,
                });
            }
        }
    });

    liveJobs.forEach((job) => {
        job.asset_assignments.forEach((assignment) => {
            const asset = assets.find(
                (candidate) =>
                    candidate.id === assignment.operational_asset_id ||
                    candidate.code === assignment.code,
            );

            if (
                !asset ||
                (asset.is_dispatchable &&
                    asset.blocking_work_orders_count === 0 &&
                    !['under_maintenance', 'under_inspection'].includes(
                        asset.status.value,
                    ))
            ) {
                return;
            }

            conflicts.push({
                id: `desk-maintenance-${job.id}-${assignment.code}`,
                type: 'maintenance',
                severity: 'danger',
                title: 'Asset has a dispatch blocker',
                description: `${assignment.code} is recorded as unavailable for dispatch on ${job.reference}.`,
                actionRequired:
                    'Review asset evidence or choose another eligible asset.',
                jobId: job.id,
                jobReference: job.reference,
            });
        });
    });

    approvals.forEach((approval) => {
        if (approval.status.value !== 'pending') {
            return;
        }

        conflicts.push({
            id: `desk-approval-${approval.id}`,
            type: 'approval',
            severity: 'warning',
            title: `Pending approval: ${humanize(approval.kind)}`,
            description: `Approval is pending for ${approval.subject.reference}.`,
            actionRequired: approval.can_decide
                ? 'Review the requested changes in the dispatch detail.'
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
        job.personnel_assignments.forEach((assignment) => {
            if (assignment.response_status.value !== 'rejected') {
                return;
            }

            conflicts.push({
                id: `desk-rejected-${job.id}-${assignment.id}`,
                type: 'response',
                severity: 'danger',
                title: 'Assignment response rejected',
                description: `${assignment.name} rejected the assignment on ${job.reference}.`,
                actionRequired: 'Reassign the role in the dispatch detail.',
                jobId: job.id,
                jobReference: job.reference,
            });
        });

        if (
            (job.status.value === 'draft' ||
                job.status.value === 'pending_approval') &&
            job.personnel_assignments.length === 0 &&
            job.asset_assignments.length === 0
        ) {
            conflicts.push({
                id: `desk-unassigned-${job.id}`,
                type: 'unassigned',
                severity: unassignedSeverity(job),
                title: 'Resource assignment needed',
                description: `${job.reference} has no personnel or assets assigned yet.`,
                actionRequired: 'Assign qualified resources before activation.',
                jobId: job.id,
                jobReference: job.reference,
            });
        }
    });

    gptRecommendations.forEach((recommendation) => {
        if (
            recommendation.subject_type !== 'dispatch_job' ||
            recommendation.purpose !== 'dispatch_assignment' ||
            recommendation.status !== 'pending_review' ||
            recommendation.is_expired ||
            recommendation.conflicts.length === 0
        ) {
            return;
        }

        conflicts.push({
            id: `desk-advisory-${recommendation.id}`,
            type: 'advisory',
            severity: 'info',
            title: 'Recommendation needs review',
            description: `Recommendation ${recommendation.id} contains recorded constraint notes.`,
            actionRequired: 'Review the advisory in the dispatch detail.',
            jobId:
                recommendation.subject_type === 'dispatch_job'
                    ? recommendation.subject_id
                    : undefined,
        });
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
