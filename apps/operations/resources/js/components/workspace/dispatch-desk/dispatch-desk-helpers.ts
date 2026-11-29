import { describeNeeds } from '@/components/dispatch-detail/next-action';
import type { ReadinessCheck } from '@/components/dispatch-detail/next-action';
import type { DerivedConflict } from '@/components/workspace/live-dispatch-workspace';
import {
    dateFromLocalKey,
    localDateKey,
    parseScheduleDate,
    shiftLocalDate,
    shiftLocalMonth,
    startOfMonthLocalDate,
    startOfWeekLocalDate,
} from '@/lib/date-utils';
import {
    clockTime,
    formatDay,
    formatWorkWindow,
    humanize,
} from '@/lib/formatters';
import type {
    ApprovalViewModel,
    AssetViewModel,
    DispatchJobViewModel,
    DispatchPriorityValue,
    DispatchSourceViewModel,
    GptRecommendationViewModel,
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

function scheduleInterval(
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
        return 'No assigned resources shown';
    }

    if (resources.length <= 2) {
        return resources.join(' · ');
    }

    return `${resources.slice(0, 2).join(' · ')} +${resources.length - 2} shown`;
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
                    : 'Assign driver, operator, and equipment, and verify HoS/DVIR compliance.',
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
                    : 'Open the authoritative readiness review to confirm activation.',
            group: 'preparation',
        };
    }

    const execution: Record<string, string> = {
        dispatched: 'Monitor field acceptance',
        accepted: 'Monitor en route progress',
        en_route: 'Monitor arrival',
        arrived: 'Monitor work start',
        working: 'Monitor field execution',
    };

    if (job.status.value in execution) {
        return {
            label: execution[job.status.value],
            detail: 'Field execution follows the assigned dispatch lifecycle.',
            group: 'execution',
        };
    }

    return {
        label:
            job.status.value === 'cancelled'
                ? 'Review cancellation record'
                : 'Review completion record',
        detail: 'Open the dispatch history and audit context.',
        group: 'history',
    };
}

/** Where on the job page each group of dispatches is worked on. */
const DETAIL_SECTIONS: Record<DispatchDeskJobGroup, string> = {
    preparation: '#assignment-summary',
    execution: '#field-execution',
    history: '#dispatch-context',
};

/** The job page for a dispatch, remembering the desk view to come back to. */
export function dispatchDetailUrl(
    job: DispatchJobViewModel,
    returnTo: string,
): string {
    const params = new URLSearchParams({ return_to: returnTo });

    return `/operations/dispatch-jobs/${job.id}?${params.toString()}${DETAIL_SECTIONS[jobGroup(job)]}`;
}

export interface DeskNextStep {
    label: string;
    /** `attention` needs the dispatcher, `ready` can go ahead, `info` is underway. */
    tone: 'attention' | 'ready' | 'info';
}

/** Recorded problems, as the short step that resolves each one. */
const CONFLICT_STEPS: Partial<Record<DerivedConflict['type'], string>> = {
    maintenance: 'Replace blocked equipment',
    overlap: 'Resolve schedule overlap',
    response: 'Replace declined crew',
    advisory: 'Review AI suggestion',
};

function requiredCount(
    job: DispatchJobViewModel,
    side: 'personnel' | 'assets',
): number {
    return Object.values(
        job.resource_requirements?.[side] ?? {},
    ).reduce<number>((sum, count) => sum + (count ?? 0), 0);
}

function savedCount(
    job: DispatchJobViewModel,
    side: 'personnel' | 'assets',
): number {
    return side === 'personnel'
        ? job.personnel_assignments.length
        : job.asset_assignments.length;
}

function isShort(
    job: DispatchJobViewModel,
    side: 'personnel' | 'assets',
): boolean {
    return savedCount(job, side) < Math.max(1, requiredCount(job, side));
}

/**
 * The one step a dispatcher takes next on the desk, from recorded facts only.
 * The job page runs the full activation check; this never claims more.
 */
export function deskNextStep(
    job: DispatchJobViewModel,
    conflicts: readonly DerivedConflict[],
): DeskNextStep {
    if (jobGroup(job) !== 'preparation') {
        return { label: nextActionForJob(job, conflicts).label, tone: 'info' };
    }

    const jobConflicts = conflicts.filter(
        (conflict) => conflict.jobId === job.id,
    );

    if (jobConflicts.some((conflict) => conflict.type === 'approval')) {
        return { label: 'Review approval', tone: 'attention' };
    }

    const blocker = jobConflicts.find(
        (conflict) => CONFLICT_STEPS[conflict.type] !== undefined,
    );

    if (blocker) {
        return { label: CONFLICT_STEPS[blocker.type]!, tone: 'attention' };
    }

    const noCrew = job.personnel_assignments.length === 0;
    const noEquipment = job.asset_assignments.length === 0;

    if (noCrew && noEquipment) {
        return { label: 'Needs crew and equipment', tone: 'attention' };
    }

    if (noCrew || noEquipment) {
        return {
            label: noCrew ? 'Needs crew' : 'Needs equipment',
            tone: 'attention',
        };
    }

    if (isShort(job, 'personnel') || isShort(job, 'assets')) {
        return {
            label: isShort(job, 'personnel')
                ? 'Needs more crew'
                : 'Needs more equipment',
            tone: 'attention',
        };
    }

    return { label: 'Ready to activate', tone: 'ready' };
}

function listNames(names: string[]): string {
    const shown = names.slice(0, 2).join(', ');
    const rest = names.length - 2;

    return rest > 0 ? `${shown} and ${rest} more` : shown;
}

function sideCheck(
    job: DispatchJobViewModel,
    side: 'personnel' | 'assets',
    blockedBy: string | null,
): ReadinessCheck {
    const id = side === 'personnel' ? 'crew' : 'equipment';
    const title = side === 'personnel' ? 'Crew' : 'Equipment';
    const names =
        side === 'personnel'
            ? job.personnel_assignments.map((assignment) => assignment.name)
            : job.asset_assignments.map((assignment) => assignment.code);

    if (blockedBy !== null) {
        return { id, title, state: 'blocked', detail: blockedBy };
    }

    if (isShort(job, side)) {
        const saved = savedCount(job, side);

        return {
            id,
            title,
            state: 'missing',
            detail: `Needs ${describeNeeds(job, side)}${saved > 0 ? ` · ${saved} saved` : ''}`,
        };
    }

    return { id, title, state: 'done', detail: listNames(names) };
}

/**
 * The desk's version of the job page's three readiness checks, built from
 * the saved assignments and recorded conflicts. The job page's check against
 * the server stays the authority before activation.
 */
export function deskReadiness(
    job: DispatchJobViewModel,
    conflicts: readonly DerivedConflict[],
): ReadinessCheck[] {
    const jobConflicts = conflicts.filter(
        (conflict) =>
            conflict.jobId === job.id && conflict.type !== 'unassigned',
    );
    const declined = job.personnel_assignments.find(
        (assignment) => assignment.response_status.value === 'rejected',
    );
    const equipmentBlocked = jobConflicts.some(
        (conflict) => conflict.type === 'maintenance',
    );
    const [first, ...rest] = jobConflicts;

    return [
        sideCheck(
            job,
            'personnel',
            declined ? `${declined.name} declined` : null,
        ),
        sideCheck(
            job,
            'assets',
            equipmentBlocked
                ? listNames(
                      job.asset_assignments.map(
                          (assignment) => assignment.code,
                      ),
                  )
                : null,
        ),
        first
            ? {
                  id: 'before',
                  title: 'Before activation',
                  state: 'blocked',
                  detail:
                      rest.length > 0
                          ? `${first.title} and ${rest.length} more`
                          : first.title,
              }
            : {
                  id: 'before',
                  title: 'Before activation',
                  state: 'missing',
                  detail: 'Checked again when you activate',
              },
    ];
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
