import { isOnlyInUse } from '@/components/workspace/fleet/fleet-readiness';
import { isUnreviewedAnomaly } from '@/components/workspace/fuel/fuel-helpers';
import { parseScheduleDate } from '@/lib/date-utils';
import { clockTime, formatDay, humanize } from '@/lib/formatters';
import type {
    ApprovalViewModel,
    AssetViewModel,
    FuelRequestViewModel,
    SosIncidentViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';
import type {
    AuthorizationSummary,
    FleetBucket,
    ManagerQueueItem,
    QueueCategory,
    QueueFilter,
    SafetySummary,
} from './manager-dashboard-model.types';

/* =========================================================================
   Time helpers
   ========================================================================= */

const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export function timestampOf(value: string | null | undefined): number | null {
    if (!value) {
        return null;
    }

    const parsed = Date.parse(value);

    return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Compact elapsed time, e.g. "12 m", "1 h 05 m", "2 d". `precise` adds
 * seconds for the first ten minutes and is reserved for live-ticking values.
 */
export function formatElapsed(
    value: string | null | undefined,
    now: number,
    { precise = false }: { precise?: boolean } = {},
): string | null {
    const timestamp = timestampOf(value);

    if (timestamp === null) {
        return null;
    }

    const elapsed = Math.max(0, now - timestamp);

    if (elapsed < MINUTE_MS) {
        return precise ? `${Math.floor(elapsed / 1000)} s` : '<1 m';
    }

    if (elapsed < HOUR_MS) {
        const minutes = Math.floor(elapsed / MINUTE_MS);
        const seconds = Math.floor((elapsed % MINUTE_MS) / 1000);

        return precise && minutes < 10
            ? `${minutes} m ${seconds} s`
            : `${minutes} m`;
    }

    if (elapsed < DAY_MS) {
        const hours = Math.floor(elapsed / HOUR_MS);
        const minutes = Math.floor((elapsed % HOUR_MS) / MINUTE_MS);

        return `${hours} h ${String(minutes).padStart(2, '0')} m`;
    }

    return `${Math.floor(elapsed / DAY_MS)} d`;
}

/** Countdown clock such as "1:48" or "1:02:03". */
export function formatCountdown(milliseconds: number): string {
    const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const paddedSeconds = String(seconds).padStart(2, '0');

    return hours > 0
        ? `${hours}:${String(minutes).padStart(2, '0')}:${paddedSeconds}`
        : `${minutes}:${paddedSeconds}`;
}

export function isSameLocalDay(
    value: string | null | undefined,
    now: number,
): boolean {
    const timestamp = timestampOf(value);

    if (timestamp === null) {
        return false;
    }

    const date = new Date(timestamp);
    const today = new Date(now);

    return (
        date.getFullYear() === today.getFullYear() &&
        date.getMonth() === today.getMonth() &&
        date.getDate() === today.getDate()
    );
}

export function formatClockTime(value: string | Date | null): string {
    const date = value instanceof Date ? value : parseScheduleDate(value);

    if (!date) {
        return '';
    }

    return clockTime(date);
}

function formatStartLabel(value: string | null, now: number): string | null {
    const date = parseScheduleDate(value);

    if (!date) {
        return null;
    }

    if (isSameLocalDay(date.toISOString(), now)) {
        return `starts ${formatClockTime(date)}`;
    }

    return `starts ${formatDay(date)}, ${clockTime(date)}`;
}

function plural(count: number, singular: string, pluralForm?: string): string {
    return `${count} ${count === 1 ? singular : (pluralForm ?? `${singular}s`)}`;
}

export function compareNullableTimestamps(
    left: string | null | undefined,
    right: string | null | undefined,
): number {
    const leftTime = timestampOf(left);
    const rightTime = timestampOf(right);

    if (leftTime === null && rightTime === null) {
        return 0;
    }

    if (leftTime === null) {
        return 1;
    }

    if (rightTime === null) {
        return -1;
    }

    return leftTime - rightTime;
}

export const QUEUE_CATEGORY_ORDER: readonly QueueCategory[] = [
    'emergency',
    'safety',
    'approvals',
    'fuel',
];

export const QUEUE_CATEGORY_LABELS: Record<QueueCategory, string> = {
    emergency: 'Emergency',
    safety: 'Safety',
    approvals: 'Approvals',
    fuel: 'Fuel',
};

const UNRESOLVED_SOS_STATUSES = ['active', 'escalated', 'acknowledged'];
const UNACKNOWLEDGED_SOS_STATUSES = ['active', 'escalated'];

export function isUnresolvedSos(incident: SosIncidentViewModel): boolean {
    return UNRESOLVED_SOS_STATUSES.includes(incident.status.value);
}

export function isUnacknowledgedSos(incident: SosIncidentViewModel): boolean {
    return UNACKNOWLEDGED_SOS_STATUSES.includes(incident.status.value);
}

export function hasDispatchBlockingWork(asset: AssetViewModel): boolean {
    return asset.blocking_work_orders_count > 0;
}

/**
 * Mirrors the fuel card's action rules so the dashboard never promises a
 * step the current role cannot perform in Fuel Management.
 */
export function fuelNextStep(
    request: FuelRequestViewModel,
    capabilities: WorkspaceCapabilities,
): string | null {
    switch (request.status.value) {
        case 'submitted':
            if (capabilities.forward_fuel && capabilities.approve_fuel) {
                return 'Approve or reject';
            }

            return capabilities.forward_fuel ? 'Forward for review' : null;
        case 'forwarded':
            return capabilities.approve_fuel ? 'Approve or reject' : null;
        case 'approved':
            return capabilities.verify_fuel ? 'Release fuel' : null;
        default:
            return null;
    }
}

export function sosItem(incident: SosIncidentViewModel): ManagerQueueItem {
    const category =
        incident.category.value === 'unclassified'
            ? 'Emergency SOS'
            : incident.category.label;
    const state =
        incident.status.value === 'acknowledged'
            ? `Acknowledged by ${incident.acknowledged_by?.name ?? 'a responder'}`
            : incident.status.value === 'escalated'
              ? 'Escalated · not yet acknowledged'
              : 'Not yet acknowledged';
    const location = incident.dispatch?.site ?? incident.location?.context;

    return {
        kind: 'sos',
        key: `sos-${incident.id}`,
        category: 'emergency',
        group: 'act_now',
        incident,
        title: `${category} reported by ${incident.worker.name}`,
        detail: [incident.dispatch?.reference, location, state]
            .filter(Boolean)
            .join(' · '),
        subject: incident.asset
            ? `${incident.asset.code} · ${incident.asset.name}`
            : 'No equipment linked',
        subjectDetail: incident.dispatch?.title ?? null,
        since: incident.received_at,
        sinceLabel: 'since raised',
    };
}

function blockingOrderFor(asset: AssetViewModel) {
    return (asset.maintenance_work_orders ?? []).find(
        (order) => order.dispatch_blocking && order.released_at === null,
    );
}

export function criticalDefectCount(asset: AssetViewModel): number {
    return (
        asset.latest_dvir?.critical_defects_count ??
        asset.lockout?.critical_defects_count ??
        0
    );
}

const DEFECT_HEADING = /^Critical DVIR Defect Flagged \([^)]*\):\s*/i;

/** The defects of an automatic lockout in plain words, without the record text. */
function plainReason(reason: string, isCritical: boolean): string {
    const text = reason
        .replace(DEFECT_HEADING, '')
        .split(/\n|•/)
        .map((line) => line.replace(/^\s*\[[A-Z_ ]+\]\s*/, '').trim())
        .filter(Boolean)
        // A line that already ends a sentence needs no separator of its own.
        .reduce(
            (joined, line) =>
                joined === ''
                    ? line
                    : `${joined}${/[.!?;:]$/.test(joined) ? ' ' : '; '}${line}`,
            '',
        );

    return isCritical && !/^critical/i.test(text)
        ? `Critical defect: ${text}`
        : text;
}

export function blockedAssetItem(asset: AssetViewModel): ManagerQueueItem {
    const order = blockingOrderFor(asset);
    const critical = criticalDefectCount(asset) > 0;
    const reason =
        asset.lockout?.lockout_reason ??
        order?.defect ??
        'Repair work is still open';
    const since =
        order?.created_at ??
        (critical ? (asset.latest_dvir?.completed_at ?? null) : null) ??
        asset.latest_status_change?.occurred_at ??
        null;

    return {
        kind: 'blocked_asset',
        key: `asset-${asset.id}`,
        category: 'safety',
        group: 'act_now',
        asset,
        title: `${asset.code} blocked from dispatch`,
        detail: plainReason(reason, critical),
        subject: `${asset.code} · ${asset.name}`,
        subjectDetail: `${plural(asset.blocking_work_orders_count, 'blocking work order')} open`,
        since,
        sinceLabel: 'since reported',
    };
}

function approvalTitle(approval: ApprovalViewModel): string {
    const reference = approval.subject.reference;

    switch (approval.kind) {
        case 'dispatch_activation':
            return `Activate dispatch ${reference}`;
        case 'assignment_override':
            return `Approve assignment override for ${reference}`;
        case 'reassignment_override':
            return `Approve reassignment for ${reference}`;
        default:
            return `Review ${humanize(approval.kind)} for ${reference}`;
    }
}

export function approvalItem(
    approval: ApprovalViewModel,
    now: number,
): ManagerQueueItem {
    const priority = approval.subject.priority;
    const detail = approval.can_decide
        ? [
              priority && priority.value !== 'routine'
                  ? `${priority.label} job`
                  : null,
              `requested by ${approval.requester.name}`,
              formatStartLabel(approval.subject.scheduled_start, now),
          ]
              .filter(Boolean)
              .join(' · ')
        : (approval.decision_blocker ??
          'Another authorized manager must decide this request.');

    return {
        kind: 'approval',
        key: `approval-${approval.id}`,
        category: 'approvals',
        group: 'decision',
        approval,
        title: approvalTitle(approval),
        detail,
        subject: approval.subject.title ?? approval.subject.reference,
        subjectDetail: approval.subject.site ?? '',
        since: approval.created_at,
        sinceLabel: 'waiting',
    };
}

function formatLitres(value: string): string {
    const litres = Number.parseFloat(value);

    return Number.isFinite(litres)
        ? `${litres.toLocaleString(undefined, { maximumFractionDigits: 1 })} L`
        : `${value} L`;
}

export function fuelRequestItem(
    request: FuelRequestViewModel,
    nextStep: string,
    now: number,
): ManagerQueueItem {
    const urgency =
        request.urgency && request.urgency.value !== 'normal'
            ? request.urgency.label
            : null;
    const neededBy = request.needed_by
        ? `needed by ${
              isSameLocalDay(request.needed_by, now)
                  ? formatClockTime(request.needed_by)
                  : new Intl.DateTimeFormat(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                    }).format(new Date(request.needed_by))
          }`
        : null;
    const fuelLevel =
        typeof request.current_fuel_level_percent === 'number'
            ? `fuel level ${request.current_fuel_level_percent}%`
            : null;

    return {
        kind: 'fuel_request',
        key: `fuel-${request.id}`,
        category: 'fuel',
        group: 'decision',
        request,
        nextStep,
        title: `${formatLitres(request.quantity_litres)} ${humanize(request.fuel_type)} for ${request.asset?.code ?? 'unlinked equipment'}`,
        detail: [
            urgency,
            neededBy,
            fuelLevel,
            request.job ? `for ${request.job.reference}` : null,
            `requested by ${request.requester.name}`,
        ]
            .filter(Boolean)
            .join(' · '),
        subject: request.asset
            ? [request.asset.code, request.asset.name]
                  .filter(Boolean)
                  .join(' · ')
            : 'No equipment linked',
        subjectDetail: `Next step: ${nextStep}`,
        since: request.submitted_at ?? request.created_at ?? null,
        sinceLabel: 'waiting',
    };
}

const REASONS_IN_ONE_LINE = 2;

interface FlaggedRefuel {
    log: { anomaly_reason?: string | null };
    request: FuelRequestViewModel;
}

/** A reason belongs to one refuel: two units never share one figure. */
function flaggedReasons(
    refuels: FlaggedRefuel[],
    assetCodes: string[],
    count: number,
): { subject: string; detail: string } {
    const units =
        assetCodes.length > 0
            ? assetCodes.slice(0, 3).join(', ') +
              (assetCodes.length > 3 ? ` +${assetCodes.length - 3}` : '')
            : 'Fuel logs';

    if (count === 1 || refuels.length === 0) {
        return {
            subject: units,
            detail:
                refuels[0]?.log.anomaly_reason ??
                'Variance or burn rate outside the expected range needs review.',
        };
    }

    if (
        count > REASONS_IN_ONE_LINE ||
        refuels.length !== count ||
        refuels.some(({ log }) => !log.anomaly_reason)
    ) {
        return { subject: units, detail: '' };
    }

    const [subject, ...others] = refuels.map(
        ({ log, request }) =>
            `${request.asset?.code ?? request.reference}: ${log.anomaly_reason}`,
    );

    return { subject, detail: others.join(' · ') };
}

export function fuelAnomalyItem(
    fuelRequests: FuelRequestViewModel[],
    flaggedRefuels?: number,
): ManagerQueueItem | null {
    const anomalies = fuelRequests.flatMap((request) =>
        (request.logs ?? [])
            .filter(isUnreviewedAnomaly)
            .map((log) => ({ log, request })),
    );

    // Only the newest requests are loaded; the server counts every flagged one.
    const count = flaggedRefuels ?? anomalies.length;

    if (count === 0) {
        return null;
    }

    const newestFirst = [...anomalies].sort((left, right) =>
        compareNullableTimestamps(right.log.recorded_at, left.log.recorded_at),
    );
    const latest = newestFirst[0];
    const assetCodes = [
        ...new Set(
            anomalies
                .map(({ request }) => request.asset?.code)
                .filter((code): code is string => Boolean(code)),
        ),
    ];

    return {
        kind: 'fuel_anomalies',
        key: 'fuel-anomalies',
        category: 'fuel',
        group: 'decision',
        count,
        title: `${plural(count, 'flagged refuel', 'flagged refuels')} to review`,
        ...flaggedReasons(newestFirst, assetCodes, count),
        subjectDetail: 'Review fuel logs',
        since: latest?.log.recorded_at ?? null,
        sinceLabel: 'latest flagged',
    };
}

export const PRIORITY_RANK: Record<string, number> = {
    emergency: 0,
    priority: 1,
    routine: 2,
};

export const URGENCY_RANK: Record<string, number> = {
    critical: 0,
    urgent: 1,
    normal: 2,
};

export function countQueueCategories(
    items: ManagerQueueItem[],
): Record<QueueCategory, number> {
    const counts: Record<QueueCategory, number> = {
        emergency: 0,
        safety: 0,
        approvals: 0,
        fuel: 0,
    };

    for (const item of items) {
        counts[item.category] += 1;
    }

    return counts;
}

export const QUEUE_PREVIEW_LIMIT = 5;

/** Emergencies are never collapsed behind "Show all". */
export function visibleQueueItems(
    items: ManagerQueueItem[],
    filter: QueueFilter,
    expanded: boolean,
): { items: ManagerQueueItem[]; total: number } {
    const filtered =
        filter === 'all'
            ? items
            : items.filter((item) => item.category === filter);
    const emergencies = filtered.filter(
        (item) => item.category === 'emergency',
    ).length;
    const limit = expanded
        ? filtered.length
        : Math.max(QUEUE_PREVIEW_LIMIT, emergencies);

    return { items: filtered.slice(0, limit), total: filtered.length };
}

export function summarizeAuthorizations(
    items: ManagerQueueItem[],
): AuthorizationSummary {
    const decisions = items.filter(
        (item) =>
            (item.kind === 'approval' && item.approval.can_decide) ||
            item.kind === 'fuel_request',
    );
    const oldest = [...decisions].sort((left, right) =>
        compareNullableTimestamps(left.since, right.since),
    )[0];

    return {
        total: decisions.length,
        approvals: decisions.filter((item) => item.kind === 'approval').length,
        fuelRequests: decisions.filter((item) => item.kind === 'fuel_request')
            .length,
        oldestWaitingSince: oldest?.since ?? null,
    };
}

export function summarizeSafety(
    incidents: SosIncidentViewModel[],
    assets: AssetViewModel[],
    now: number,
): SafetySummary {
    const unresolved = incidents.filter(isUnresolvedSos);
    const blockedUnits = assets.filter(hasDispatchBlockingWork).length;
    const upcoming = unresolved
        .filter(
            (incident) =>
                incident.status.value === 'active' &&
                (timestampOf(incident.escalation_due_at) ?? 0) > now,
        )
        .map((incident) => incident.escalation_due_at)
        .sort(compareNullableTimestamps);

    return {
        total: unresolved.length + blockedUnits,
        openSos: unresolved.length,
        unacknowledged: unresolved.filter(isUnacknowledgedSos).length,
        blockedUnits,
        nextEscalationAt: upcoming[0] ?? null,
        escalatedCount: unresolved.filter(
            (incident) => incident.status.value === 'escalated',
        ).length,
    };
}

export const FLEET_BUCKET_ORDER: readonly FleetBucket[] = [
    'available',
    'on_job',
    'maintenance',
    'blocked',
    'not_cleared',
];

export const FLEET_BUCKET_LABELS: Record<FleetBucket, string> = {
    available: 'Available',
    on_job: 'On job',
    maintenance: 'In maintenance',
    blocked: 'Blocked',
    not_cleared: 'Not cleared',
};

const MAINTENANCE_STATUSES = [
    'under_inspection',
    'under_maintenance',
    'awaiting_parts',
    'maintenance',
];

/** Exclusive bucket; dispatch-blocking work always wins. */
export function fleetBucket(asset: AssetViewModel): FleetBucket {
    if (hasDispatchBlockingWork(asset)) {
        return 'blocked';
    }

    // Same rule as Fleet: a working unit with, say, an expired permit is a problem.
    if (isOnlyInUse(asset)) {
        return 'on_job';
    }

    if (MAINTENANCE_STATUSES.includes(asset.status.value)) {
        return 'maintenance';
    }

    return asset.is_dispatchable ? 'available' : 'not_cleared';
}

export const CATEGORY_ORDER = [
    'mobile_cranes',
    'tower_cranes',
    'heavy_equipment',
    'transport',
    'other',
];

export const CATEGORY_LABELS: Record<string, string> = {
    mobile_cranes: 'Mobile cranes',
    tower_cranes: 'Tower cranes',
    heavy_equipment: 'Heavy equipment',
    transport: 'Transport',
    other: 'Other assets',
};

export const HOS_WARNING_STATUSES = ['warning', 'critical', 'violation'];
