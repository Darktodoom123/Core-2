import type { AttentionItem } from '@/components/dashboards/admin/admin-dashboard-model';
import { buildManagerQueue } from '@/components/dashboards/manager/manager-dashboard-model';
import { isUnresolvedSos } from '@/components/dashboards/manager/manager-dashboard-model';
import type {
    AssetViewModel,
    SosIncidentViewModel,
    WorkspaceSection,
} from '@/types/workspace';
import {
    RANK,
    ago,
    aiItems,
    deskItems,
    fromQueueItem,
    hoursItems,
    joinFacts,
    permitItems,
    readinessItems,
} from './today-model.helpers';
import type { DoNowItem, ManagerDoNowInput } from './today-model.helpers';

export function buildManagerDoNow(
    input: ManagerDoNowInput,
    now: number,
): DoNowItem[] {
    const canOpen = (section: WorkspaceSection) =>
        input.availableSections.includes(section);
    const ranked = buildManagerQueue(input, now).map((item) =>
        fromQueueItem(item, now, canOpen),
    );
    const jobs = input.todayJobs ?? [];

    ranked.push(
        ...readinessItems(jobs, now).map((item) => ({
            rank: RANK.readiness,
            item,
        })),
        ...deskItems(jobs, input.assets),
        ...(input.canDecideAi
            ? aiItems(input.gptRecommendations, now, jobs).map((item) => ({
                  rank: RANK.decision,
                  item,
              }))
            : []),
        ...hoursItems(input.assets).map((item) => ({
            rank: RANK.hours,
            item,
        })),
        ...permitItems(input.assets, canOpen).map((item) => ({
            rank: RANK.permit,
            item,
        })),
    );

    // Stable: items keep their queue order within a rank.
    return ranked
        .map((entry, index) => ({ ...entry, index }))
        .sort(
            (left, right) => left.rank - right.rank || left.index - right.index,
        )
        .map((entry) => entry.item);
}

/**
 * Today for the System Administrator: SOS first, view only (BR-SOS-006), then
 * what the admin dashboard already flags (platform health, credentials,
 * accounts, AI spend), danger before warning.
 */
export function buildAdminDoNow(
    attention: AttentionItem[],
    incidents: SosIncidentViewModel[],
    now: number,
): DoNowItem[] {
    const sos: DoNowItem[] = incidents
        .filter(isUnresolvedSos)
        .map((incident) => ({
            key: `sos-${incident.id}`,
            tone: 'danger',
            icon: 'sos',
            title: `${incident.category.value === 'unclassified' ? 'Emergency SOS' : incident.category.label} reported by ${incident.worker.name}`,
            facts: joinFacts([
                incident.dispatch?.reference,
                incident.dispatch?.site ?? incident.location?.context,
                incident.status.label,
            ]),
            when: ago(incident.received_at, now),
            action: { kind: 'sos', label: 'View incident', incident },
        }));

    const flagged: DoNowItem[] = attention.map((item) => ({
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

    return [...sos, ...flagged];
}

export function operatorIdForHosAsset(
    asset: AssetViewModel | null,
): number | null {
    if (!asset) {
        return null;
    }

    return asset.hos?.operator_id ?? asset.active_operator?.id ?? null;
}
