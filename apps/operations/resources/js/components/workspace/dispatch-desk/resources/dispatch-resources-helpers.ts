import { humanize } from '@/lib/formatters';
import type {
    DispatchJobViewModel,
    DispatchResourceCredentialSummaryViewModel,
    DispatchResourceHosSummaryViewModel,
    DispatchResourceUserViewModel,
} from '@/types/workspace';
import { HISTORY_STATUSES, jobOverlapsDate } from '../dispatch-desk-helpers';
import type { ResourceRow } from './dispatch-resources-types';

export function capitalize(value: string): string {
    return value.charAt(0).toUpperCase() + value.slice(1);
}

export function formatExpiryDate(dateString: string | null): string {
    if (!dateString) {
        return 'No expiry';
    }

    const parsed = new Date(dateString);

    if (Number.isNaN(parsed.getTime())) {
        return dateString;
    }

    return new Intl.DateTimeFormat('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    }).format(parsed);
}

export function credentialTone(
    status: DispatchResourceCredentialSummaryViewModel['validity_status'],
): string {
    switch (status) {
        case 'expired':
        case 'revoked':
            return 'bg-danger-soft text-danger-strong';
        case 'expiring_soon':
            return 'bg-warning-soft text-warning-strong';
        case 'valid':
        case 'no_expiration':
            return 'border border-line bg-surface-subtle text-ink';
        default:
            return 'bg-pill-neutral text-ink-soft';
    }
}

export function credentialStatusLabel(
    status: DispatchResourceCredentialSummaryViewModel['validity_status'],
): string {
    switch (status) {
        case 'valid':
            return 'Valid';
        case 'expiring_soon':
            return 'Expiring soon';
        case 'expired':
            return 'Expired';
        case 'revoked':
            return 'Revoked';
        case 'no_expiration':
            return 'Active';
        default:
            return humanize(status);
    }
}

export function isStaleHosShift(
    hos: DispatchResourceHosSummaryViewModel | null | undefined,
): boolean {
    return Boolean(hos && (hos.is_stale || hos.hours_elapsed >= 24));
}

export function hosTone(hos: DispatchResourceHosSummaryViewModel): {
    pill: string;
    bar: string;
    label: string;
} {
    if (isStaleHosShift(hos)) {
        return {
            pill: 'bg-danger-soft text-danger-strong',
            bar: 'bg-danger',
            label: 'Unclosed shift (>24 h)',
        };
    }

    if (hos.dole_limit_reached || hos.fatigue_status === 'violation') {
        return {
            pill: 'bg-danger-soft text-danger-strong',
            bar: 'bg-danger',
            label: '10h limit reached',
        };
    }

    if (hos.dole_warning || hos.fatigue_status === 'warning') {
        return {
            pill: 'bg-warning-soft text-warning-strong',
            bar: 'bg-warning',
            label: 'Past 9h warning',
        };
    }

    return {
        pill: 'text-ink',
        bar: 'bg-info',
        label: 'Within limit',
    };
}

function isOnLeaveStatus(status: string | null | undefined): boolean {
    return (
        status !== null &&
        status !== undefined &&
        ['on_leave', 'vacation', 'sick_leave', 'unavailable'].includes(status)
    );
}

export function operatorGroupOf(
    row: ResourceRow,
): 'blocked' | 'ready' | 'leave' {
    if (row.hasOverlap) {
        return 'blocked';
    }

    const user = row.user;

    if (!user) {
        return row.warning ? 'blocked' : 'ready';
    }

    const creds = user.credential_summaries ?? [];
    const hasExpiredOrRevoked = creds.some(
        (c) =>
            c.validity_status === 'expired' || c.validity_status === 'revoked',
    );
    const inactive = !user.is_active || Boolean(user.suspended_at);

    if (inactive || hasExpiredOrRevoked) {
        return 'blocked';
    }

    if (isOnLeaveStatus(user.availability_status)) {
        return 'leave';
    }

    return 'ready';
}

export function operatorBlockerLabel(row: ResourceRow): string {
    if (row.hasOverlap) {
        return 'Overlap';
    }

    const user = row.user;

    if (!user) {
        return 'Needs attention';
    }

    if (!user.is_active || user.suspended_at) {
        return 'Account unavailable';
    }

    const creds = user.credential_summaries ?? [];

    if (
        creds.some(
            (c) =>
                c.validity_status === 'expired' ||
                c.validity_status === 'revoked',
        )
    ) {
        return 'Expired cert';
    }

    if (isOnLeaveStatus(user.availability_status)) {
        return row.status;
    }

    return 'Needs attention';
}

export function formatQualificationLine(user?: DispatchResourceUserViewModel): {
    text: string;
    tone: 'danger' | 'warning' | 'default';
} {
    if (!user) {
        return { text: 'None recorded', tone: 'default' };
    }

    const creds = user.credential_summaries ?? [];

    if (creds.length === 0) {
        return {
            text: user.has_credentials
                ? 'Credentials on file'
                : 'None recorded',
            tone: 'default',
        };
    }

    const expired = creds.find(
        (c) =>
            c.validity_status === 'expired' || c.validity_status === 'revoked',
    );

    if (expired) {
        return {
            text: `${expired.label} · ${credentialStatusLabel(expired.validity_status)}${expired.expires_at ? ` ${formatExpiryDate(expired.expires_at)}` : ''}`,
            tone: 'danger',
        };
    }

    const expiring = creds.find((c) => c.validity_status === 'expiring_soon');

    if (expiring) {
        return {
            text: `${expiring.label} · Expires ${formatExpiryDate(expiring.expires_at)}`,
            tone: 'warning',
        };
    }

    const first = creds[0];
    const extra =
        creds.length > 1
            ? ` · +${creds.length - 1} HR ${creds.length === 2 ? 'qual' : 'quals'}`
            : first.expires_at
              ? ` · Valid ${formatExpiryDate(first.expires_at)}`
              : '';

    return { text: `${first.label}${extra}`, tone: 'default' };
}

export function resourceCommitments(
    jobs: DispatchJobViewModel[],
    kind: 'people' | 'assets',
    id: number,
    date: string,
) {
    return jobs.filter(
        (job) =>
            !HISTORY_STATUSES.some((status) => status === job.status.value) &&
            (!job.scheduled_start ||
                !job.scheduled_end ||
                jobOverlapsDate(job, date)) &&
            (kind === 'people'
                ? job.personnel_assignments.some(
                      (assignment) => assignment.user_id === id,
                  )
                : job.asset_assignments.some(
                      (assignment) => assignment.operational_asset_id === id,
                  )),
    );
}

export function hasResourceOverlap(jobs: DispatchJobViewModel[]) {
    return jobs.some((first, index) =>
        jobs.slice(index + 1).some((second) => {
            if (
                !first.scheduled_start ||
                !first.scheduled_end ||
                !second.scheduled_start ||
                !second.scheduled_end
            ) {
                return false;
            }

            return (
                new Date(first.scheduled_start).getTime() <
                    new Date(second.scheduled_end).getTime() &&
                new Date(second.scheduled_start).getTime() <
                    new Date(first.scheduled_end).getTime()
            );
        }),
    );
}
