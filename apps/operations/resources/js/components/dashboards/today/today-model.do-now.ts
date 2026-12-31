import type { AttentionItem } from '@/components/dashboards/admin/admin-dashboard-model';
import { buildManagerQueue } from '@/components/dashboards/manager/manager-dashboard-model';
import {
    jobInterval,
    localDayBounds,
} from '@/components/dashboards/manager/manager-dashboard-model';
import { isUnderWay } from '@/components/workspace/dispatch-desk/dispatch-desk-helpers';
import type { AssetViewModel, WorkspaceSection } from '@/types/workspace';
import {
    RANK,
    aiItems,
    blockedUnitJobs,
    declinedItems,
    deskItems,
    fromQueueItem,
    hoursItems,
    joinFacts,
    permitItems,
    readinessItems,
} from './today-model.helpers';
import type { DoNowItem, ManagerDoNowInput } from './today-model.helpers';
import { LEAD, orderRows } from './today-model.order';
import type { DoNowEntry } from './today-model.order';
import { delayedItems, lateItems } from './today-model.running';
import { readyToSendItems } from './today-model.send';

export function buildManagerDoNow(
    input: ManagerDoNowInput,
    now: number,
): DoNowItem[] {
    const canOpen = (section: WorkspaceSection) =>
        input.availableSections.includes(section);
    const jobs = [
        ...new Map(
            [...(input.todayJobs ?? []), ...(input.tomorrowJobs ?? [])].map(
                (job) => [job.id, job],
            ),
        ).values(),
    ];
    const unitJobs = blockedUnitJobs(jobs, input.assets);
    const queue = buildManagerQueue(input, now);
    const entries: DoNowEntry[] = queue.map((queued) => {
        const entry = fromQueueItem(queued, now, canOpen);
        const references =
            queued.kind === 'blocked_asset'
                ? (unitJobs.get(queued.asset.id) ?? [])
                : [];

        if (references.length === 0) {
            return { ...entry, lead: LEAD.review };
        }

        const starts = jobs
            .filter(
                (job) => references.includes(job.reference) && !isUnderWay(job),
            )
            .flatMap((job) => jobInterval(job)?.start.getTime() ?? []);

        return {
            rank: entry.rank,
            lead: LEAD.unit,
            blocksStart: starts.length > 0 ? Math.min(...starts) : undefined,
            item: {
                ...entry.item,
                facts: joinFacts([
                    `Booked on ${references.join(', ')}`,
                    entry.item.facts,
                ]),
            },
        };
    });
    const advice = input.canDecideAi
        ? aiItems(input.gptRecommendations, now, jobs)
        : [];
    const adviceKeys = new Set(advice.map((item) => item.key));
    const tomorrowStart = localDayBounds(now).end;
    const jobById = new Map(jobs.map((job) => [job.id, job]));
    const startsLater = (item: DoNowItem) => {
        const job = jobById.get(item.jobId ?? 0);

        return (
            job !== undefined &&
            (jobInterval(job)?.start ?? tomorrowStart) > tomorrowStart
        );
    };
    const as = (lead: number, rank: number) => (item: DoNowItem) => ({
        rank,
        lead,
        item,
    });
    const DESK_LEADS: Partial<Record<DoNowItem['icon'], number>> = {
        blocked: LEAD.unit,
        conflict: LEAD.overlap,
    };

    entries.push(
        ...declinedItems(jobs, now).map(as(LEAD.declined, RANK.declined)),
        ...delayedItems(jobs, now).map(as(LEAD.delayed, RANK.delayed)),
        ...lateItems(jobs, now).map(as(LEAD.late, RANK.delayed)),
        ...readinessItems(jobs, now).map((item) =>
            as(
                LEAD.missing,
                startsLater(item) ? RANK.readinessLater : RANK.readiness,
            )(item),
        ),
        ...readyToSendItems(jobs, now).map((item) =>
            as(LEAD.send, startsLater(item) ? RANK.sendLater : RANK.send)(item),
        ),
        ...deskItems(jobs, input.assets, now, {
            unitIds: new Set(unitJobs.keys()),
            approvalJobIds: new Set(
                queue.flatMap((queued) =>
                    queued.kind === 'approval'
                        ? [queued.approval.subject.id]
                        : [],
                ),
            ),
            adviceJobIds: new Set(
                input.gptRecommendations
                    .filter((advised) => adviceKeys.has(`ai-${advised.id}`))
                    .map((advised) => advised.subject_id),
            ),
        }).map(({ rank, item }) => ({
            rank,
            lead: DESK_LEADS[item.icon] ?? LEAD.review,
            item,
        })),
        ...advice.map(as(LEAD.review, RANK.decision)),
        ...hoursItems(input.assets).map((item) =>
            as(
                LEAD.review,
                item.tone === 'danger' ? RANK.hoursAtCap : RANK.hours,
            )(item),
        ),
        ...permitItems(input.assets, canOpen).map(as(LEAD.review, RANK.permit)),
    );

    return orderRows(entries, jobs, now);
}

/**
 * Today for the System Administrator: what the admin dashboard flags (platform
 * health, credentials, accounts, AI spend), danger before warning. An SOS is
 * not listed: the strip above every screen already carries it.
 */
export function buildAdminDoNow(attention: AttentionItem[]): DoNowItem[] {
    return attention.map((item) => ({
        key: item.id,
        tone: item.tone,
        icon: item.id.startsWith('health')
            ? 'health'
            : item.id.startsWith('ai')
              ? 'ai'
              : 'access',
        title: item.title,
        facts: item.detail,
        when: null,
        action: item.action
            ? {
                  kind: 'section',
                  label: item.action.label,
                  section: item.action.section,
                  params: item.action.tab
                      ? { tab: item.action.tab }
                      : undefined,
              }
            : null,
    }));
}

export function operatorIdForHosAsset(
    asset: AssetViewModel | null,
): number | null {
    if (!asset) {
        return null;
    }

    return asset.hos?.operator_id ?? asset.active_operator?.id ?? null;
}
