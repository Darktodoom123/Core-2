import { clockTime, formatWhen } from '@/lib/formatters';
import type {
    SosIncidentStatusValue,
    SosIncidentViewModel,
} from '@/types/workspace';

export function humanizeSosValue(value: string): string {
    return value
        .replaceAll('_', ' ')
        .replace(/\b\w/g, (character) => character.toUpperCase());
}

export function formatSosTimestamp(value: string | null): string {
    if (!value) {
        return 'Not recorded';
    }

    const date = new Date(value);

    return Number.isNaN(date.getTime())
        ? 'Not recorded'
        : date.toLocaleString([], {
              dateStyle: 'medium',
              timeStyle: 'short',
          });
}

export function formatSosAge(value: string, now = Date.now()): string {
    // new Date(null) is the epoch, so a missing time must not reach Date.
    const timestamp = value ? new Date(value).getTime() : Number.NaN;

    if (Number.isNaN(timestamp)) {
        return 'age unavailable';
    }

    const seconds = Math.max(0, Math.floor((now - timestamp) / 1000));

    if (seconds < 60) {
        return `${seconds}s old`;
    }

    const minutes = Math.floor(seconds / 60);

    if (minutes < 60) {
        return `${minutes}m old`;
    }

    return `${Math.floor(minutes / 60)}h ${minutes % 60}m old`;
}

/** Age for the SOS strip: "just now", "8 min" or "1 h 5 min". */
export function formatSosMinutes(value: string, now = Date.now()): string {
    const timestamp = value ? new Date(value).getTime() : Number.NaN;

    if (Number.isNaN(timestamp)) {
        return 'age unknown';
    }

    const minutes = Math.max(0, Math.floor((now - timestamp) / 60_000));

    if (minutes < 1) {
        return 'just now';
    }

    if (minutes < 60) {
        return `${minutes} min`;
    }

    return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/** "16:40" today, otherwise with its day: "yesterday, 09:05" or "Thu 8 Oct, 12:40". */
export function formatSosPressTime(value: string, now = Date.now()): string {
    const when = formatWhen(value, new Date(now));

    if (when.startsWith('Today')) {
        return clockTime(new Date(value));
    }

    return when.startsWith('Yesterday') ? when.replace('Y', 'y') : when;
}

/** "Pressed again 16:40", or null when SOS was pressed once. */
export function describeSosRepeat(
    incident: Pick<SosIncidentViewModel, 'last_repeat_at'>,
    now = Date.now(),
): string | null {
    return incident.last_repeat_at
        ? `Pressed again ${formatSosPressTime(incident.last_repeat_at, now)}`
        : null;
}

/** "pressed again 16:40" for the newest repeat on another open incident than the one the strip names. */
export function describeOtherSosRepeat(
    incidents: ReadonlyArray<SosIncidentViewModel>,
    leadId: string,
    now = Date.now(),
): string | null {
    const newest = incidents
        .filter(
            (incident) =>
                incident.id !== leadId &&
                incident.last_repeat_at &&
                incident.status.value !== 'acknowledged',
        )
        .sort(
            (left, right) =>
                Date.parse(right.last_repeat_at!) -
                Date.parse(left.last_repeat_at!),
        )[0];

    return newest
        ? (describeSosRepeat(newest, now)?.replace('P', 'p') ?? null)
        : null;
}

const SOS_URGENCY: Record<SosIncidentStatusValue, number> = {
    escalated: 0,
    active: 1,
    acknowledged: 2,
    resolved: 3,
    cancelled: 3,
};

function sosState(incident: SosIncidentViewModel): string {
    switch (incident.status.value) {
        case 'escalated':
            return 'escalated, not acknowledged';
        case 'acknowledged':
            return 'acknowledged, not resolved';
        default:
            return 'not acknowledged';
    }
}

export interface SosStripText {
    what: string;
    detail: string;
    status: string;
    more: number;
}

/**
 * One line for the SOS strip: the most urgent incident (escalated first, then
 * the oldest), who raised it, where, how long ago and its state.
 */
/** The unit the phone named, else the units out on the same job, said as such. */
export function describeUnit(incident: SosIncidentViewModel): string {
    if (incident.asset) {
        return `${incident.asset.code} · ${incident.asset.name}`;
    }

    const units = incident.dispatch?.units ?? [];

    return units.length > 0
        ? `${units.map((unit) => `${unit.code} · ${unit.name}`).join('; ')} (on the same job; the phone named no unit)`
        : 'Not recorded';
}

/** The unit the phone named, else the job with the units out on it. */
export function sosSubject(incident: SosIncidentViewModel): string | null {
    if (incident.asset) {
        return incident.asset.code;
    }

    const units = (incident.dispatch?.units ?? []).map((unit) => unit.code);

    return (
        [incident.dispatch?.reference, units.join(', ')]
            .filter(Boolean)
            .join(' · ') || null
    );
}

/** The reported position when known; otherwise the job site, named as such. */
export function sosWhere(incident: SosIncidentViewModel): string | null {
    const reported =
        incident.location?.place?.primary ?? incident.location?.context;

    if (reported) {
        return reported;
    }

    return incident.dispatch?.site
        ? `Job site: ${incident.dispatch.site}`
        : null;
}

export function describeSosStrip(
    incidents: SosIncidentViewModel[],
    now = Date.now(),
): SosStripText {
    const lead = [...incidents].sort(
        (left, right) =>
            SOS_URGENCY[left.status.value] - SOS_URGENCY[right.status.value] ||
            new Date(left.received_at).getTime() -
                new Date(right.received_at).getTime(),
    )[0];
    const where = sosWhere(lead);

    return {
        what: `SOS: ${lead.category.label}`,
        detail: [lead.worker.name, where].filter(Boolean).join(' · '),
        status: [
            formatSosMinutes(lead.received_at, now),
            lead.status.value === 'acknowledged'
                ? null
                : describeSosRepeat(lead, now)?.replace('P', 'p'),
            sosState(lead),
        ]
            .filter(Boolean)
            .join(', '),
        more: incidents.length - 1,
    };
}

// Six decimal places is about 0.1 m: finer than any phone GPS fix, so the
// displayed value never rounds away real precision.
const COORDINATE_DECIMALS = 6;

export function formatSosCoordinates(
    latitude: number,
    longitude: number,
): string {
    return `${Number(latitude).toFixed(COORDINATE_DECIMALS)}, ${Number(longitude).toFixed(COORDINATE_DECIMALS)}`;
}

function toDms(value: number, positive: string, negative: string): string {
    const absolute = Math.abs(Number(value));
    let degrees = Math.floor(absolute);
    let minutes = Math.floor((absolute - degrees) * 60);
    let seconds = Number(
        ((absolute - degrees - minutes / 60) * 3600).toFixed(2),
    );

    if (seconds >= 60) {
        seconds = 0;
        minutes += 1;
    }

    if (minutes >= 60) {
        minutes = 0;
        degrees += 1;
    }

    return `${degrees}°${String(minutes).padStart(2, '0')}'${seconds.toFixed(2).padStart(5, '0')}"${value < 0 ? negative : positive}`;
}

export function formatSosCoordinatesDms(
    latitude: number,
    longitude: number,
): string {
    return `${toDms(latitude, 'N', 'S')} ${toDms(longitude, 'E', 'W')}`;
}

export function describeSosAccuracy(accuracyMetres: number | null): {
    label: string;
    quality: string;
    tone: 'success' | 'warning' | 'danger' | 'default';
} {
    if (accuracyMetres === null || Number.isNaN(Number(accuracyMetres))) {
        return {
            label: 'Not reported',
            quality: 'Unknown precision',
            tone: 'default',
        };
    }

    const metres = Math.max(1, Math.round(Number(accuracyMetres)));
    const label = `±${metres} m`;

    if (metres <= 15) {
        return { label, quality: 'Precise GPS', tone: 'success' };
    }

    if (metres <= 50) {
        return { label, quality: 'Approximate', tone: 'warning' };
    }

    return { label, quality: 'Imprecise', tone: 'danger' };
}

export const SOS_ESCALATED_COPY =
    'Escalation recorded. Delivery to contacts is not active; contact them yourself.';

export const SOS_ESCALATED_STRIP_SHORT = 'Call contacts manually';

export type SosEscalationPhase =
    'arrival' | 'escalating' | 'final-30s' | 'escalated' | 'acknowledged';

export interface SosEscalationState {
    phase: SosEscalationPhase;
    remainingSeconds: number | null;
    countdownLabel: string | null;
    escalatedCopy: string | null;
}

const DEFAULT_SOS_ESCALATION_MS = 180_000;

export function formatSosReference(
    incident: Pick<SosIncidentViewModel, 'id' | 'reference'>,
): string {
    return incident.reference && incident.reference.trim() !== ''
        ? incident.reference
        : incident.id.slice(0, 8);
}

export function formatSosClock(totalSeconds: number): string {
    const safeSeconds = Math.max(0, Math.floor(totalSeconds));
    const hours = Math.floor(safeSeconds / 3600);
    const minutes = Math.floor((safeSeconds % 3600) / 60);
    const seconds = safeSeconds % 60;

    if (hours > 0) {
        return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    }

    return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Signed seconds until escalation deadline using Math.ceil so SosTopStrip
 * and AcknowledgementCountdown tick in exact parity without 1-second skew.
 */
export function escalationSecondsUntilDue(
    dueAtMs: number,
    now = Date.now(),
): number {
    return Math.ceil((dueAtMs - now) / 1000);
}

export function describeSosEscalation(
    incidents: ReadonlyArray<SosIncidentViewModel>,
    now = Date.now(),
): SosEscalationState {
    if (
        incidents.length > 0 &&
        incidents.every((incident) => incident.status.value === 'acknowledged')
    ) {
        return {
            phase: 'acknowledged',
            remainingSeconds: null,
            countdownLabel: null,
            escalatedCopy: null,
        };
    }

    const lead = [...incidents].sort(
        (left, right) =>
            SOS_URGENCY[left.status.value] - SOS_URGENCY[right.status.value] ||
            new Date(left.received_at).getTime() -
                new Date(right.received_at).getTime(),
    )[0];

    if (!lead || lead.status.value === 'escalated') {
        return {
            phase: 'escalated',
            remainingSeconds: 0,
            countdownLabel: null,
            escalatedCopy: SOS_ESCALATED_COPY,
        };
    }

    const receivedMs = lead.received_at
        ? Date.parse(lead.received_at)
        : Number.NaN;
    const dueParsed = lead.escalation_due_at
        ? Date.parse(lead.escalation_due_at)
        : Number.NaN;
    const dueMs = !Number.isNaN(dueParsed)
        ? dueParsed
        : !Number.isNaN(receivedMs)
          ? receivedMs + DEFAULT_SOS_ESCALATION_MS
          : Number.NaN;

    if (Number.isNaN(dueMs)) {
        return {
            phase: 'arrival',
            remainingSeconds: null,
            countdownLabel: null,
            escalatedCopy: null,
        };
    }

    const remainingSeconds = Math.max(0, escalationSecondsUntilDue(dueMs, now));

    if (remainingSeconds === 0) {
        return {
            phase: 'escalated',
            remainingSeconds: 0,
            countdownLabel: null,
            escalatedCopy: SOS_ESCALATED_COPY,
        };
    }

    const elapsedSeconds = Number.isNaN(receivedMs)
        ? 0
        : Math.max(0, Math.floor((now - receivedMs) / 1000));
    const countdown = formatSosClock(remainingSeconds);

    if (remainingSeconds <= 30) {
        return {
            phase: 'final-30s',
            remainingSeconds,
            countdownLabel: `escalates in ${countdown}`,
            escalatedCopy: null,
        };
    }

    if (elapsedSeconds >= 60) {
        return {
            phase: 'escalating',
            remainingSeconds,
            countdownLabel: `escalates in ${countdown}`,
            escalatedCopy: null,
        };
    }

    return {
        phase: 'arrival',
        remainingSeconds,
        countdownLabel: `escalates in ${countdown}`,
        escalatedCopy: null,
    };
}

export interface MappedSosHistoryIncident {
    incident: SosIncidentViewModel;
    latitude: number;
    longitude: number;
}

/**
 * Closed SOS incidents whose trigger-time GPS coordinates are finite and still
 * retained (not pruned after 30 days under BR-SOS-008).
 */
export function getMappedSosHistoryIncidents(
    incidents: ReadonlyArray<SosIncidentViewModel>,
): MappedSosHistoryIncident[] {
    const mapped: MappedSosHistoryIncident[] = [];

    for (const incident of incidents) {
        const rawLatitude = incident.location?.latitude;
        const rawLongitude = incident.location?.longitude;

        if (rawLatitude === null || rawLatitude === undefined) {
            continue;
        }

        if (rawLongitude === null || rawLongitude === undefined) {
            continue;
        }

        const latitude = Number(rawLatitude);
        const longitude = Number(rawLongitude);

        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
            continue;
        }

        mapped.push({ incident, latitude, longitude });
    }

    return mapped;
}

export function getSosHistoryCoordinateStatus(
    incident: SosIncidentViewModel,
): 'pinned' | 'pruned' | 'unavailable' {
    if (getMappedSosHistoryIncidents([incident]).length > 0) {
        return 'pinned';
    }

    return incident.location_pruned_at ? 'pruned' : 'unavailable';
}
