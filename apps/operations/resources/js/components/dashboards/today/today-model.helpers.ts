import type {
    ManagerQueueInput,
    ManagerQueueItem,
} from '@/components/dashboards/manager/manager-dashboard-model';
import {
    TODAY_URL,
    dispatchDetailHref,
    formatClockTime,
    hasDispatchBlockingWork,
    jobInterval,
    timestampOf,
} from '@/components/dashboards/manager/manager-dashboard-model';
import {
    declinedNames,
    declinedReasons,
    deriveDispatchDeskConflicts,
    hasCause,
    assignUrl,
    hasUnitProblem,
    isMissing,
    isUnderWay,
    missingTag,
    needsLine,
    replaceCrewUrl,
    reportsMissingCrew,
} from '@/components/workspace/dispatch-desk/dispatch-desk-helpers';
import { formatDay } from '@/lib/formatters';
import { isAdviceExpiredOrStale } from '@/lib/gpt-advice';
import type {
    AssetViewModel,
    DispatchJobViewModel,
    GptRecommendationViewModel,
    SosIncidentViewModel,
    WorkspaceSection,
} from '@/types/workspace';

/**
 * Today's "Do now" list (Docs/design/Design.md, "Web redesign v2" → Today):
 * what needs a person, most urgent first. Built only from data the workspace
 * already loads; nothing here is a new rule.
 */

export type DoNowTone = 'danger' | 'warning' | 'neutral';

export type DoNowIcon =
    | 'sos'
    | 'declined'
    | 'delayed'
    | 'blocked'
    | 'readiness'
    | 'conflict'
    | 'approval'
    | 'fuel'
    | 'ai'
    | 'hours'
    | 'anomaly'
    | 'health'
    | 'access'
    | 'permit';

export type DoNowStatusTone =
    'info' | 'warning' | 'danger' | 'success' | 'neutral';

export type DoNowAction =
    | {
          kind: 'section';
          label: string;
          section: WorkspaceSection;
          params?: Record<string, string>;
      }
    | { kind: 'link'; label: string; href: string }
    /** Acknowledge in place when allowed; otherwise open the incident. */
    | { kind: 'sos'; label: string; incident: SosIncidentViewModel }
    | { kind: 'hos'; label: string; assetId: number };

export interface DoNowItem {
    key: string;
    tone: DoNowTone;
    icon: DoNowIcon;
    title: string;
    facts: string;
    /** Age ("12 m ago") or deadline ("starts 14:00"), already worded. */
    when: string | null;
    /** Accessible name for the action, naming its subject. */
    actionLabel?: string;
    action: DoNowAction | null;
    /** The dispatch the item is about: each dispatch gets one row. */
    jobId?: number;
    /** How the item reads when it is folded into another row of its dispatch. */
    also?: string;
    /** What else was folded into this row. */
    folded?: string;
    /** The dispatch of a row that still lacks something, for the hero. */
    job?: DispatchJobViewModel;
    /** What that dispatch still lacks, as its own page words it. */
    needs?: string;
    /** A real workflow state shown as a pill (v3 M01 "Pending review"). */
    status?: { label: string; tone: DoNowStatusTone };
}

/** The kinds in the order Today lists them; see `orderRows` for what jumps it. */
export const RANK = {
    sos: 0,
    declined: 1,
    delayed: 2,
    readiness: 3,
    conflict: 4,
    /** At the cap now: ahead of jobs that only need crew another day. */
    hoursAtCap: 4.4,
    send: 4.5,
    readinessLater: 4.6,
    sendLater: 4.7,
    hours: 5,
    decision: 6,
    permit: 7,
    anomaly: 8,
} as const;

/** Permits within this many days of expiry are listed on Today. */
const PERMIT_WARNING_DAYS = 30;

const HOS_ALERT_STATUSES = ['warning', 'critical', 'violation'];
const MINUTE_MS = 60_000;

export function ago(
    value: string | null | undefined,
    now: number,
): string | null {
    const at = timestampOf(value);

    if (at === null) {
        return null;
    }

    const minutes = Math.max(0, Math.floor((now - at) / MINUTE_MS));

    if (minutes < 1) {
        return 'just now';
    }

    if (minutes < 60) {
        return `${minutes} min ago`;
    }

    const hours = Math.floor(minutes / 60);

    return hours < 24 ? `${hours} h ago` : `${Math.floor(hours / 24)} d ago`;
}

/** "Yesterday " or "Tomorrow " when a time is not on today's date, else nothing. */
export function dayHint(date: Date, now: number): string {
    const day = new Date(now);
    day.setHours(0, 0, 0, 0);
    const other = new Date(date);
    other.setHours(0, 0, 0, 0);
    const days = Math.round((other.getTime() - day.getTime()) / 86_400_000);

    if (days === 0) {
        return '';
    }

    if (days === -1) {
        return 'Yesterday ';
    }

    if (days === 1) {
        return 'Tomorrow ';
    }

    return `${formatDay(date)} `;
}

export function joinFacts(parts: Array<string | null | undefined>): string {
    return parts.filter(Boolean).join(' · ');
}

export function fromQueueItem(
    item: ManagerQueueItem,
    now: number,
    canOpen: (section: WorkspaceSection) => boolean,
): { rank: number; item: DoNowItem } {
    const when = ago(item.since, now);

    switch (item.kind) {
        case 'sos':
            return {
                rank: RANK.sos,
                item: {
                    key: item.key,
                    tone: 'danger',
                    icon: 'sos',
                    title: item.title,
                    facts: item.detail,
                    when,
                    action: {
                        kind: 'sos',
                        label: 'Open incident',
                        incident: item.incident,
                    },
                },
            };
        case 'blocked_asset':
            return {
                rank: RANK.readiness,
                item: {
                    key: item.key,
                    tone: 'danger',
                    icon: 'blocked',
                    title: item.title,
                    facts: joinFacts([item.detail, item.subjectDetail]),
                    when,
                    actionLabel: `Review unit ${item.asset.code} (blocked)`,
                    action: canOpen('assets')
                        ? {
                              kind: 'section',
                              label: 'Review unit',
                              section: 'assets',
                              params: {
                                  asset_scope: assetScope(item.asset),
                                  asset_search: item.asset.code,
                              },
                          }
                        : null,
                },
            };
        case 'approval': {
            const { id, reference } = item.approval.subject;

            return {
                rank: RANK.decision,
                item: {
                    key: item.key,
                    jobId: id,
                    tone: 'warning',
                    icon: 'approval',
                    title: item.title,
                    facts: item.detail,
                    when,
                    actionLabel: item.approval.can_decide
                        ? `Review approval for ${reference}`
                        : `View dispatch ${reference}`,
                    action:
                        item.approval.can_decide && canOpen('approvals')
                            ? {
                                  kind: 'section',
                                  label: 'Review approval',
                                  section: 'approvals',
                              }
                            : {
                                  kind: 'link',
                                  label: item.approval.can_decide
                                      ? 'Review approval'
                                      : 'View dispatch',
                                  href: dispatchDetailHref(id),
                              },
                },
            };
        }
        case 'fuel_request': {
            const request = item.request;
            const litres = Number(request.quantity_litres);
            const level = request.current_fuel_level_percent;

            return {
                rank: RANK.decision,
                item: {
                    key: item.key,
                    tone: 'warning',
                    icon: 'fuel',
                    // v3 M01: "Fuel request · 80 L diesel" / "DEF-CRN-3003 · tank 25% · …"
                    title: `Fuel request · ${Number.isFinite(litres) ? `${Math.round(litres)} L` : request.quantity_litres} ${request.fuel_type.replace(/_/g, ' ')}`,
                    facts: joinFacts([
                        request.asset?.code ?? 'No equipment linked',
                        typeof level === 'number' ? `tank ${level}%` : null,
                        request.job?.reference,
                    ]),
                    when: null,
                    status: {
                        label: request.status.label,
                        tone: 'info',
                    },
                    actionLabel: `Review fuel request ${item.request.reference}`,
                    action: canOpen('fuel')
                        ? {
                              kind: 'section',
                              label: 'Review',
                              section: 'fuel',
                              params: {
                                  fuel_request: String(item.request.id),
                              },
                          }
                        : null,
                },
            };
        }
        case 'fuel_anomalies':
            return {
                rank: RANK.anomaly,
                item: {
                    key: item.key,
                    tone: 'neutral',
                    icon: 'anomaly',
                    title: item.title,
                    facts: joinFacts([item.subject, item.detail]),
                    when,
                    action: canOpen('fuel')
                        ? {
                              kind: 'section',
                              label: 'Review fuel logs',
                              section: 'fuel',
                              params: {
                                  fuel_tab: 'consumption',
                                  fuel_status: 'anomalies',
                              },
                          }
                        : null,
                },
            };
    }
}

/** Trucks and vehicles are on Fleet; everything else on Cranes & equipment. */
export function assetScope(asset: AssetViewModel): string {
    return asset.kind === 'truck' || asset.kind === 'vehicle'
        ? 'fleet'
        : 'equipment';
}

export function startLabel(
    job: DispatchJobViewModel,
    now: number,
): string | null {
    const interval = jobInterval(job);

    if (!interval) {
        return null;
    }

    const passed = isUnderWay(job) ? 'started' : 'should have started';

    return `${interval.start.getTime() <= now ? passed : 'starts'} ${dayHint(interval.start, now).toLowerCase()}${formatClockTime(interval.start)}`;
}

/** Crew who declined: one item per job, whoever and however many declined. */
export function declinedItems(
    jobs: DispatchJobViewModel[],
    now: number,
): DoNowItem[] {
    return jobs.flatMap((job) => {
        const names = declinedNames(job);

        if (names === null) {
            return [];
        }

        const start = startLabel(job, now);

        return [
            {
                key: `declined-${job.id}`,
                jobId: job.id,
                also: `${names} declined`,
                tone: 'danger',
                icon: 'declined',
                title: `${names} declined · ${[job.reference, start].filter(Boolean).join(' ')}`,
                facts: joinFacts([declinedReasons(job), job.title, job.site]),
                when: null,
                actionLabel: `Replace crew on ${job.reference}`,
                action: {
                    kind: 'link',
                    label: 'Replace crew',
                    href: replaceCrewUrl(job, TODAY_URL),
                },
            } satisfies DoNowItem,
        ];
    });
}

function needsText(job: DispatchJobViewModel): string {
    return [
        reportsMissingCrew(job) ? needsLine(job, 'personnel') : null,
        isMissing(job, 'assets') ? needsLine(job, 'assets') : null,
    ]
        .filter(Boolean)
        .join('; ');
}

/** Dispatches still being prepared that lack crew or equipment. */
export function readinessItems(
    jobs: DispatchJobViewModel[],
    now: number,
): DoNowItem[] {
    return jobs.flatMap((job) => {
        const tag = missingTag(job);

        return tag === null
            ? []
            : [
                  {
                      key: `readiness-${job.id}`,
                      jobId: job.id,
                      also: tag,
                      tone: 'warning',
                      icon: 'readiness',
                      title: `${job.reference} ${tag.charAt(0).toLowerCase()}${tag.slice(1)}`,
                      facts: joinFacts([job.title, job.site, job.client]),
                      when: startLabel(job, now),
                      actionLabel: `Assign crew & equipment for ${job.reference}`,
                      action: {
                          kind: 'link',
                          label: 'Assign crew & equipment',
                          href: assignUrl(job, TODAY_URL),
                      },
                      job,
                      needs: needsText(job),
                  } satisfies DoNowItem,
              ];
    });
}

const DESK_ITEMS = {
    overlap: {
        rank: RANK.conflict,
        icon: 'conflict',
        tone: 'danger',
        label: 'Resolve',
        actionLabel: 'Resolve the overlap on',
    },
    maintenance: {
        rank: RANK.readiness,
        icon: 'blocked',
        tone: 'danger',
        label: 'Open dispatch',
        actionLabel: 'Open dispatch',
    },
    approval: {
        rank: RANK.decision,
        icon: 'approval',
        tone: 'warning',
        label: 'Review approval',
        actionLabel: 'Review approval for',
    },
    advisory: {
        rank: RANK.decision,
        icon: 'ai',
        tone: 'neutral',
        label: 'Review',
        actionLabel: 'Review the AI suggestion for',
    },
} as const;

/** Units with an item of their own on Today, each with the dispatches it is on. */
export function blockedUnitJobs(
    jobs: DispatchJobViewModel[],
    assets: AssetViewModel[],
): Map<number, string[]> {
    return new Map(
        assets
            .filter(hasDispatchBlockingWork)
            .map((asset) => [
                asset.id,
                jobs
                    .filter(
                        (job) =>
                            hasCause(job, 'unit_problem') &&
                            job.asset_assignments.some(
                                (unit) =>
                                    unit.operational_asset_id === asset.id,
                            ),
                    )
                    .map((job) => job.reference),
            ]),
    );
}

/**
 * The attention causes that no other item states: a double booking, a unit that
 * cannot go out, and an approval or AI suggestion missing from the page's lists.
 */
export function deskItems(
    jobs: DispatchJobViewModel[],
    assets: AssetViewModel[],
    now: number,
    listed: {
        unitIds: ReadonlySet<number>;
        approvalJobIds: ReadonlySet<number>;
        adviceJobIds: ReadonlySet<number>;
    },
): Array<{ rank: number; item: DoNowItem }> {
    const seen = new Set<string>();
    const jobById = new Map(jobs.map((job) => [job.id, job]));
    const assetById = new Map(assets.map((asset) => [asset.id, asset]));
    /** Every unit on the job that cannot go out already has its own item. */
    const statedElsewhere = (job: DispatchJobViewModel) => {
        const unitIds = job.asset_assignments.map(
            (unit) => unit.operational_asset_id,
        );
        const others = unitIds
            .filter((id) => !listed.unitIds.has(id))
            .map((id) => assetById.get(id));

        return (
            others.length < unitIds.length &&
            !others.some(
                (asset) => asset !== undefined && hasUnitProblem(asset),
            )
        );
    };
    const isListed = (
        type: keyof typeof DESK_ITEMS,
        job: DispatchJobViewModel,
    ) =>
        (type === 'maintenance' && statedElsewhere(job)) ||
        (type === 'approval' && listed.approvalJobIds.has(job.id)) ||
        (type === 'advisory' && listed.adviceJobIds.has(job.id));

    return deriveDispatchDeskConflicts({ jobs, assets, approvals: [] }).flatMap(
        (conflict) => {
            const job =
                conflict.jobId === undefined
                    ? undefined
                    : jobById.get(conflict.jobId);
            const type = conflict.type as keyof typeof DESK_ITEMS;
            const wording = DESK_ITEMS[type];

            if (!job || !wording || isListed(type, job)) {
                return [];
            }

            // Each overlap is reported once per dispatch; show it once.
            const isOverlap = type === 'overlap';
            const identity = isOverlap
                ? `${conflict.title}|${conflict.description}`
                : conflict.id;

            if (seen.has(identity)) {
                return [];
            }

            seen.add(identity);

            return [
                {
                    rank: wording.rank,
                    item: {
                        key: conflict.id,
                        jobId: job.id,
                        tone: wording.tone,
                        icon: wording.icon,
                        title: conflict.title,
                        facts: isOverlap
                            ? conflict.description
                            : joinFacts([job.reference, job.title, job.site]),
                        when: startLabel(job, now),
                        actionLabel: `${wording.actionLabel} ${job.reference}`,
                        action: {
                            kind: 'link',
                            label: wording.label,
                            href: dispatchDetailHref(job.id),
                        },
                    } satisfies DoNowItem,
                },
            ];
        },
    );
}

/** AI suggestions waiting for a person to accept or reject them. */
export function aiItems(
    recommendations: GptRecommendationViewModel[],
    now: number,
    todayJobs: DispatchJobViewModel[] = [],
): DoNowItem[] {
    const jobById = new Map(todayJobs.map((job) => [job.id, job]));

    return recommendations
        .filter((recommendation) => {
            if (
                recommendation.status !== 'pending_review' ||
                recommendation.subject_type !== 'dispatch_job'
            ) {
                return false;
            }

            const matchingJob = jobById.get(recommendation.subject_id);

            if (
                isAdviceExpiredOrStale(
                    recommendation,
                    typeof matchingJob?.version === 'number'
                        ? matchingJob.version
                        : undefined,
                    now,
                )
            ) {
                return false;
            }

            return true;
        })
        .map((recommendation) => ({
            key: `ai-${recommendation.id}`,
            jobId: recommendation.subject_id,
            tone: 'neutral',
            icon: 'ai',
            title: 'AI suggestion waiting for review',
            facts: joinFacts([
                recommendation.response_summary ??
                    recommendation.prompt_summary,
                recommendation.requested_by
                    ? `requested by ${recommendation.requested_by.name}`
                    : 'automatic',
            ]),
            when: ago(recommendation.generated_at, now),
            actionLabel: `Review the AI suggestion for dispatch ${recommendation.subject_id}`,
            action: {
                kind: 'link',
                label: 'Review',
                href: dispatchDetailHref(recommendation.subject_id),
            },
        }));
}

/** Operators past the 9 h warning on the equipment they are running. */
export function hoursItems(assets: AssetViewModel[]): DoNowItem[] {
    return assets
        .filter(
            (asset) =>
                asset.hos &&
                (asset.hos.dole_warning ||
                    HOS_ALERT_STATUSES.includes(asset.hos.fatigue_status)),
        )
        .map((asset) => {
            const hos = asset.hos!;
            const atCap =
                hos.fatigue_status === 'critical' ||
                hos.fatigue_status === 'violation';
            const operator = asset.active_operator?.name ?? 'Operator';
            // The cap counts operating plus driving, not the whole shift.
            const countedHours =
                hos.limit_counter_minutes != null
                    ? hos.limit_counter_minutes / 60
                    : hos.hours_elapsed;

            return {
                key: `hours-${asset.id}`,
                tone: atCap ? 'danger' : 'warning',
                icon: 'hours',
                // v3 M01: "Operator past 9 h DOLE-OSHC warning" / "Ricardo Manalo · 9.2 h of 10 h · DSP-…"
                title: atCap
                    ? 'Operator at the 10 h DOLE-OSHC cap'
                    : 'Operator past 9 h DOLE-OSHC warning',
                facts: joinFacts([
                    operator,
                    `${countedHours.toFixed(1)} h of 10 h`,
                    // The shift, not the crew: it stays open after a replacement.
                    `shift open on ${asset.code}`,
                ]),
                when: null,
                actionLabel: `View hours for ${operator} (${asset.code})`,
                action: {
                    kind: 'hos',
                    label: 'View hours',
                    assetId: asset.id,
                },
            } satisfies DoNowItem;
        });
}

/** Valid permits that expire within PERMIT_WARNING_DAYS (v3 M01 "Load test permit expires in 18 days"). */
export function permitItems(
    assets: AssetViewModel[],
    canOpen: (section: WorkspaceSection) => boolean,
): DoNowItem[] {
    return assets.flatMap((asset) =>
        (asset.permit_compliance?.items ?? [])
            .filter(
                (permit) =>
                    permit.state === 'valid' &&
                    permit.days_left !== null &&
                    permit.days_left >= 0 &&
                    permit.days_left <= PERMIT_WARNING_DAYS,
            )
            .map(
                (permit) =>
                    ({
                        key: `permit-${asset.id}-${permit.category}`,
                        tone: 'neutral',
                        icon: 'permit',
                        title: `${permit.label} expires in ${permit.days_left} ${permit.days_left === 1 ? 'day' : 'days'}`,
                        facts: joinFacts([
                            asset.code,
                            asset.name,
                            permit.blocks_dispatch
                                ? 'blocks activation on expiry'
                                : null,
                        ]),
                        when: null,
                        actionLabel: `Open asset ${asset.code}`,
                        action: canOpen('assets')
                            ? {
                                  kind: 'section',
                                  label: 'Open asset',
                                  section: 'assets',
                                  params: {
                                      asset_scope: assetScope(asset),
                                      asset_search: asset.code,
                                  },
                              }
                            : null,
                    }) satisfies DoNowItem,
            ),
    );
}

export interface ManagerDoNowInput extends ManagerQueueInput {
    /** Today's dispatches; null while they are still loading. */
    todayJobs: DispatchJobViewModel[] | null;
    /** Tomorrow's dispatches; null while they are still loading. */
    tomorrowJobs?: DispatchJobViewModel[] | null;
    gptRecommendations: GptRecommendationViewModel[];
    canDecideAi: boolean;
    availableSections: WorkspaceSection[];
}

export type HandledTodayTarget =
    | { kind: 'link'; href: string }
    | {
          kind: 'section';
          section: WorkspaceSection;
          params?: Record<string, string>;
      };
