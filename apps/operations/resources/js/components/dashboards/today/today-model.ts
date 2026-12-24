import type { AttentionItem } from '@/components/dashboards/admin/admin-dashboard-model';
import type {
    ManagerQueueInput,
    ManagerQueueItem,
} from '@/components/dashboards/manager/manager-dashboard-model';
import {
    buildManagerQueue,
    dispatchDetailHref,
    formatClockTime,
    jobInterval,
    timestampOf,
} from '@/components/dashboards/manager/manager-dashboard-model';
import { isUnresolvedSos } from '@/components/dashboards/manager/manager-dashboard-model';
import {
    deriveDispatchDeskConflicts,
    jobNeedsAssignment,
} from '@/components/workspace/dispatch-desk/dispatch-desk-helpers';
import { isAdviceExpiredOrStale } from '@/lib/gpt-advice';
import type {
    AssetViewModel,
    DispatchJobViewModel,
    GptRecommendationViewModel,
    HandledTodayItemViewModel,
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
    /** The dispatch the item is about, for the v3 "Next decision" hero. */
    job?: DispatchJobViewModel;
    /** A real workflow state shown as a pill (v3 M01 "Pending review"). */
    status?: { label: string; tone: DoNowStatusTone };
}

/** Ranks in the order the v3 Today board (M01) lists them. */
const RANK = {
    sos: 0,
    readiness: 1,
    conflict: 2,
    hours: 3,
    decision: 4,
    permit: 5,
    anomaly: 6,
} as const;

/** Permits within this many days of expiry are listed on Today. */
const PERMIT_WARNING_DAYS = 30;

const HOS_ALERT_STATUSES = ['warning', 'critical', 'violation'];
const MINUTE_MS = 60_000;

function ago(value: string | null | undefined, now: number): string | null {
    const at = timestampOf(value);

    if (at === null) {
        return null;
    }

    const minutes = Math.max(0, Math.floor((now - at) / MINUTE_MS));

    if (minutes < 1) {
        return 'just now';
    }

    if (minutes < 60) {
        return `${minutes} m ago`;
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

    return `${new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date)} `;
}

function joinFacts(parts: Array<string | null | undefined>): string {
    return parts.filter(Boolean).join(' · ');
}

function fromQueueItem(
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

/** v3 M01 hero title: what is missing, in plain words. */
function missingTitle(job: DispatchJobViewModel): string {
    const crew = job.personnel_assignments.length === 0;
    const equipment = job.asset_assignments.length === 0;

    if (crew && equipment) {
        return `No crew or equipment on ${job.reference}`;
    }

    if (crew) {
        return `No certified operator on ${job.reference}`;
    }

    return equipment
        ? `No equipment on ${job.reference}`
        : `${job.reference} needs assignments`;
}

/** "a TESDA-certified operator and a crane with a valid load test": people first. */
export function requirementsSentence(requirements: string[]): string | null {
    if (requirements.length === 0) {
        return null;
    }

    const isPerson = (text: string) =>
        /operator|driver|rigger|crew/i.test(text);
    const ordered = [
        ...requirements.filter(isPerson),
        ...requirements.filter((text) => !isPerson(text)),
    ].map((text) => {
        const lower = /^[A-Z]{2,}/.test(text)
            ? text
            : text.charAt(0).toLowerCase() + text.slice(1);

        return /^(a|an|the)\s/i.test(lower) ? lower : `a ${lower}`;
    });

    return ordered.length === 1
        ? ordered[0]
        : `${ordered.slice(0, -1).join(', ')} and ${ordered[ordered.length - 1]}`;
}

function startLabel(job: DispatchJobViewModel, now: number): string | null {
    const interval = jobInterval(job);

    return interval
        ? `${interval.start.getTime() <= now ? 'started' : 'starts'} ${dayHint(interval.start, now).toLowerCase()}${formatClockTime(interval.start)}`
        : null;
}

/** Today's dispatches still being prepared that have nobody or nothing on them. */
function readinessItems(
    jobs: DispatchJobViewModel[],
    now: number,
): DoNowItem[] {
    return jobs.filter(jobNeedsAssignment).map((job) => ({
        key: `readiness-${job.id}`,
        tone: 'warning',
        icon: 'readiness',
        title: missingTitle(job),
        facts: joinFacts([job.title, job.site, job.client]),
        when: startLabel(job, now),
        actionLabel: `Assign crew & equipment for ${job.reference}`,
        action: {
            kind: 'link',
            label: 'Assign crew & equipment',
            href: dispatchDetailHref(job.id),
        },
        job,
    }));
}

/**
 * What the dispatch desk flags on today's dispatches: crew or equipment
 * booked twice at the same time (a schedule conflict), and crew who rejected
 * their assignment (a readiness blocker).
 */
function deskItems(
    jobs: DispatchJobViewModel[],
    assets: AssetViewModel[],
): Array<{ rank: number; item: DoNowItem }> {
    const seen = new Set<string>();

    return deriveDispatchDeskConflicts({
        jobs,
        assets,
        approvals: [],
        gptRecommendations: [],
    })
        .filter(
            (conflict) =>
                conflict.type === 'overlap' || conflict.type === 'response',
        )
        .filter((conflict) => {
            // Each overlap is reported once per dispatch; show it once.
            if (seen.has(conflict.description)) {
                return false;
            }

            seen.add(conflict.description);

            return true;
        })
        .map((conflict) => {
            const overlap = conflict.type === 'overlap';

            return {
                rank: overlap ? RANK.conflict : RANK.readiness,
                item: {
                    key: conflict.id,
                    tone: 'danger',
                    icon: overlap ? 'conflict' : 'readiness',
                    title: conflict.title,
                    facts: conflict.description,
                    when: null,
                    actionLabel: overlap
                        ? `Resolve the overlap on ${conflict.jobReference}`
                        : `Reassign on ${conflict.jobReference}`,
                    action:
                        conflict.jobId !== undefined
                            ? {
                                  kind: 'link',
                                  label: overlap ? 'Resolve' : 'Reassign',
                                  href: dispatchDetailHref(conflict.jobId),
                              }
                            : null,
                } satisfies DoNowItem,
            };
        });
}

/** AI suggestions waiting for a person to accept or reject them. */
function aiItems(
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
function hoursItems(assets: AssetViewModel[]): DoNowItem[] {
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
                    `${hos.hours_elapsed.toFixed(1)} h of 10 h`,
                    asset.code,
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

/**
 * v3 M01 hero line: "Next free crane: CRN-102 from 14:00 · DEF-CRN-8005 all day".
 * Available cranes with no booking today are free all day; booked ones are free
 * from the end of their last booking today. At most two are named.
 */
export function nextFreeCranes(
    assets: AssetViewModel[],
    todayJobs: DispatchJobViewModel[],
): string | null {
    const cranes = assets.filter(
        (asset) =>
            asset.kind === 'crane' &&
            asset.status.value === 'available' &&
            (asset.blocking_work_orders_count ?? 0) === 0 &&
            !asset.permit_compliance?.blocks_dispatch,
    );

    if (cranes.length === 0) {
        return null;
    }

    const freeFrom = cranes.map((crane) => {
        const ends = todayJobs
            .filter((job) =>
                job.asset_assignments.some(
                    (assignment) =>
                        assignment.operational_asset_id === crane.id,
                ),
            )
            .map((job) => jobInterval(job)?.end.getTime() ?? null)
            .filter((end): end is number => end !== null);

        return {
            code: crane.code,
            from: ends.length > 0 ? Math.max(...ends) : null,
        };
    });

    const named = freeFrom
        .sort(
            (left, right) =>
                (left.from === null ? 1 : 0) - (right.from === null ? 1 : 0) ||
                (left.from ?? 0) - (right.from ?? 0),
        )
        .slice(0, 2)
        .map((crane) =>
            crane.from === null
                ? `${crane.code} all day`
                : `${crane.code} from ${formatClockTime(new Date(crane.from))}`,
        );

    return `Next free crane: ${named.join(' · ')}`;
}

/** Valid permits that expire within PERMIT_WARNING_DAYS (v3 M01 "Load test permit expires in 18 days"). */
function permitItems(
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
    gptRecommendations: GptRecommendationViewModel[];
    canDecideAi: boolean;
    availableSections: WorkspaceSection[];
}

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

export type HandledTodayTarget =
    | { kind: 'link'; href: string }
    | {
          kind: 'section';
          section: WorkspaceSection;
          params?: Record<string, string>;
      };

/**
 * Resolve the safest deep-link or workspace section for a "Handled today"
 * audit entry without exposing non-navigable internal models.
 */
export function handledTodayTarget(
    item: HandledTodayItemViewModel,
    availableSections: WorkspaceSection[],
): HandledTodayTarget | null {
    const type = (item.subject_type ?? '').toLowerCase();
    const id = item.subject_id;
    const canOpen = (section: WorkspaceSection) =>
        availableSections.includes(section);
    const subjectId =
        id !== null && id !== undefined && String(id).trim() !== ''
            ? String(id).trim()
            : null;
    // Open the section with the record selected when the subject id is known.
    const withSubject = (
        section: WorkspaceSection,
        param: string,
    ): HandledTodayTarget =>
        subjectId === null
            ? { kind: 'section', section }
            : { kind: 'section', section, params: { [param]: subjectId } };

    if (
        (type.endsWith('dispatchjob') || type === 'dispatch_job') &&
        id !== null &&
        id !== undefined &&
        String(id).trim() !== ''
    ) {
        const numericId = Number(id);

        if (Number.isInteger(numericId) && numericId > 0) {
            return { kind: 'link', href: dispatchDetailHref(numericId) };
        }
    }

    if (
        (type.endsWith('fuelrequest') || type === 'fuel_request') &&
        canOpen('fuel')
    ) {
        return withSubject('fuel', 'fuel_request');
    }

    if (
        (type.endsWith('operationalasset') || type === 'asset') &&
        canOpen('assets')
    ) {
        return withSubject('assets', 'asset');
    }

    if (
        (type.endsWith('sosincident') || type === 'sos_incident') &&
        canOpen('sos')
    ) {
        return withSubject('sos', 'sos_incident');
    }

    if (
        (type.endsWith('approvalrequest') || type === 'approval_request') &&
        canOpen('approvals')
    ) {
        return { kind: 'section', section: 'approvals' };
    }

    if (
        (type.endsWith('gptrecommendation') || type === 'gpt_recommendation') &&
        canOpen('gpt-recommendations')
    ) {
        return {
            kind: 'section',
            section: 'gpt-recommendations',
            params:
                id !== null && id !== undefined
                    ? { selected: String(id) }
                    : undefined,
        };
    }

    if (
        (type.endsWith('dispatchjob') ||
            type === 'dispatch_job' ||
            type.endsWith('rentalreservation') ||
            type === 'rental_reservation' ||
            type.endsWith('servicerequest') ||
            type === 'service_request') &&
        canOpen('dispatch')
    ) {
        return { kind: 'section', section: 'dispatch' };
    }

    if (
        (type.endsWith('jobreport') || type === 'job_report') &&
        canOpen('reports')
    ) {
        return withSubject('reports', 'job_report');
    }

    return null;
}
