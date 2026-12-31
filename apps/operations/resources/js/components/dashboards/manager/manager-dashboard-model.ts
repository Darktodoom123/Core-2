import type { FuelRequestViewModel } from '@/types/workspace';
import {
    PRIORITY_RANK,
    URGENCY_RANK,
    approvalItem,
    blockedAssetItem,
    compareNullableTimestamps,
    criticalDefectCount,
    fuelAnomalyItem,
    fuelNextStep,
    fuelRequestItem,
    hasDispatchBlockingWork,
    isUnacknowledgedSos,
    isUnresolvedSos,
    sosItem,
} from './manager-dashboard-model.helpers';
import type {
    ManagerQueueInput,
    ManagerQueueItem,
} from './manager-dashboard-model.types';
export type {
    QueueCategory,
    QueueFilter,
    QueueGroup,
    ManagerQueueItem,
    ManagerQueueInput,
    AuthorizationSummary,
    SafetySummary,
    FleetBucket,
    FleetCategorySummary,
    FleetSummary,
    ScheduleState,
    ScheduleSourceFilter,
    JobInterval,
    ScheduleSummary,
    TimelineWindow,
    TimelineBar,
} from './manager-dashboard-model.types';
export {
    timestampOf,
    formatElapsed,
    formatCountdown,
    isSameLocalDay,
    formatClockTime,
    QUEUE_CATEGORY_ORDER,
    QUEUE_CATEGORY_LABELS,
    isUnresolvedSos,
    isUnacknowledgedSos,
    hasDispatchBlockingWork,
    fuelNextStep,
    countQueueCategories,
    QUEUE_PREVIEW_LIMIT,
    visibleQueueItems,
    summarizeAuthorizations,
    summarizeSafety,
    FLEET_BUCKET_ORDER,
    FLEET_BUCKET_LABELS,
    fleetBucket,
} from './manager-dashboard-model.helpers';
export {
    summarizeFleet,
    SCHEDULE_STATE_ORDER,
    SCHEDULE_STATE_LABELS,
    isExecutionJob,
    scheduleState,
    matchesScheduleSource,
    sourceLabel,
    jobInterval,
    localDayBounds,
    partitionTodayJobs,
    sortScheduleJobs,
    summarizeSchedule,
    countBySource,
    timelineWindow,
    timelineBar,
    nowMarkerPercent,
    upcomingJobs,
    dispatchDetailHref,
    TODAY_URL,
} from './manager-dashboard-model.schedule';

/**
 * Builds the manager queue from live workspace data only. Ordering is
 * emergencies → safety blockers → decisions the user can make → fuel.
 */
export function buildManagerQueue(
    input: ManagerQueueInput,
    now: number,
): ManagerQueueItem[] {
    const sos = input.activeSosIncidents
        .filter(isUnresolvedSos)
        .sort(
            (left, right) =>
                Number(isUnacknowledgedSos(right)) -
                    Number(isUnacknowledgedSos(left)) ||
                compareNullableTimestamps(left.received_at, right.received_at),
        )
        .map(sosItem);

    const blocked = input.assets
        .filter(hasDispatchBlockingWork)
        .map(blockedAssetItem)
        .sort((left, right) => {
            const leftAsset = left.kind === 'blocked_asset' ? left.asset : null;
            const rightAsset =
                right.kind === 'blocked_asset' ? right.asset : null;
            const criticalOrder =
                Number(rightAsset ? criticalDefectCount(rightAsset) > 0 : 0) -
                Number(leftAsset ? criticalDefectCount(leftAsset) > 0 : 0);

            return (
                criticalOrder ||
                compareNullableTimestamps(left.since, right.since) ||
                left.subject.localeCompare(right.subject)
            );
        });

    const approvals = input.approvals
        .filter((approval) => approval.status.value === 'pending')
        .sort(
            (left, right) =>
                Number(right.can_decide) - Number(left.can_decide) ||
                (PRIORITY_RANK[left.subject.priority?.value ?? 'routine'] ??
                    2) -
                    (PRIORITY_RANK[
                        right.subject.priority?.value ?? 'routine'
                    ] ?? 2) ||
                compareNullableTimestamps(
                    left.subject.scheduled_start,
                    right.subject.scheduled_start,
                ) ||
                compareNullableTimestamps(left.created_at, right.created_at),
        )
        .map((approval) => approvalItem(approval, now));

    const fuel = input.fuelRequests
        .map((request) => ({
            request,
            nextStep: fuelNextStep(request, input.capabilities),
        }))
        .filter(
            (
                entry,
            ): entry is { request: FuelRequestViewModel; nextStep: string } =>
                entry.nextStep !== null,
        )
        .sort(
            (left, right) =>
                (URGENCY_RANK[left.request.urgency?.value ?? 'normal'] ?? 2) -
                    (URGENCY_RANK[right.request.urgency?.value ?? 'normal'] ??
                        2) ||
                compareNullableTimestamps(
                    left.request.needed_by,
                    right.request.needed_by,
                ) ||
                compareNullableTimestamps(
                    left.request.submitted_at ?? left.request.created_at,
                    right.request.submitted_at ?? right.request.created_at,
                ),
        )
        .map(({ request, nextStep }) =>
            fuelRequestItem(request, nextStep, now),
        );

    const anomalies = fuelAnomalyItem(input.fuelRequests, input.flaggedRefuels);

    return [
        ...sos,
        ...blocked,
        ...approvals,
        ...fuel,
        ...(anomalies ? [anomalies] : []),
    ];
}
