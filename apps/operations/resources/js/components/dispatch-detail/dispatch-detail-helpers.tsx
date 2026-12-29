import {
    AlertTriangle,
    Check,
    Clock3,
    HardHat,
    ShieldCheck,
    Wrench,
} from 'lucide-react';
import React from 'react';
import { formatDate, formatDateTime, humanize } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    DispatchDetailPageProps,
    PersonnelCandidateViewModel,
    WorkspaceFlash,
} from '@/types/workspace';

export function ResourceIcon({ icon }: { icon: 'personnel' | 'asset' }) {
    const Icon = icon === 'personnel' ? HardHat : Wrench;

    return (
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-subtle text-ink-soft">
            <Icon className="h-4 w-4" aria-hidden="true" />
        </div>
    );
}

export function credentialSummary(candidate: PersonnelCandidateViewModel) {
    if (
        !candidate.credential.kind ||
        candidate.credential.status === 'not_required'
    ) {
        return 'Standard operational qualification checked';
    }

    const { credential } = candidate;
    const name = credential.name ?? credential.kind_label ?? credential.label;
    const expiredSinceStart = (candidate.warnings ?? []).some(
        ({ code }) => code === 'credential_expired_since_start',
    );

    if (expiredSinceStart) {
        return `Credential: ${name} (valid at the scheduled start)`;
    }

    const expiry = credential.expires_at
        ? ` · Expires ${formatDate(credential.expires_at)}`
        : '';

    return `Credential: ${name} (${humanize(credential.status)})${expiry}`;
}

/** The certificate of someone already saved on the job, judged at its start. */
export function savedCredentialText(
    credential: NonNullable<
        DispatchDetailPageProps['job']['personnel_assignments'][number]['credential']
    >,
): string {
    const name = credential.name ?? credential.label;

    if (credential.expires_at === null) {
        return `${name}: ${humanize(credential.status)}`;
    }

    const isPast =
        new Date(`${credential.expires_at}T23:59:59+08:00`).getTime() <
        Date.now();
    const status =
        isPast && credential.status === 'valid'
            ? 'valid at the scheduled start'
            : humanize(credential.status);

    return `${name}: ${status} · ${isPast ? 'Expired' : 'Expires'} ${formatDate(credential.expires_at)}`;
}

export function formatResourceCounts(
    personnelCount: number,
    assetCount: number,
) {
    return `${personnelCount} ${personnelCount === 1 ? 'person' : 'people'}, ${assetCount} asset${assetCount === 1 ? '' : 's'}`;
}

export function isAssignmentSuccessFlash(flash: WorkspaceFlash | null) {
    if (!flash || flash.tone !== 'success') {
        return false;
    }

    return (
        flash.message.includes('Resources were assigned') ||
        flash.message.includes('Assignments were updated')
    );
}

export function getSafeReturnTo(
    fallback?: string | null,
    currentUrl?: string | null,
) {
    const search =
        currentUrl ??
        (typeof window !== 'undefined' ? window.location.search : '');
    const query = search.includes('?')
        ? search.slice(search.indexOf('?') + 1).split('#')[0]
        : search.startsWith('?')
          ? search.slice(1)
          : search;
    const params = new URLSearchParams(query);
    const candidates = [params.get('return_to'), fallback];

    for (const returnTo of candidates) {
        if (
            returnTo &&
            returnTo.startsWith('/') &&
            !returnTo.startsWith('//') &&
            !returnTo.includes('\\')
        ) {
            return returnTo;
        }
    }

    return '/';
}

export function EligibilityBadge({ eligible }: { eligible: boolean }) {
    return (
        <span
            className={cn(
                'inline-flex min-h-6 items-center gap-1.5 text-xs font-semibold',
                eligible
                    ? 'text-success-strong'
                    : 'rounded-full bg-danger-soft px-2.5 py-0.5 text-danger',
            )}
        >
            {eligible ? (
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {eligible ? 'Eligible' : 'Blocked'}
        </span>
    );
}

export function ConflictDetails({
    reasons,
    conflicts,
}: {
    reasons: string[];
    conflicts: PersonnelCandidateViewModel['schedule_conflicts'];
}) {
    if (reasons.length === 0) {
        return (
            <p className="mt-1 inline-flex items-center gap-1.5 font-medium text-success-strong">
                <ShieldCheck
                    className="h-3.5 w-3.5 shrink-0 text-success-strong"
                    aria-hidden="true"
                />
                No blocking conflict at this schedule.
            </p>
        );
    }

    return (
        <div className="mt-1.5 space-y-1 rounded-md border border-danger/20 bg-danger-soft/60 p-2 text-xs text-danger">
            <ul className="space-y-1">
                {reasons.map((reason) => (
                    <li
                        key={reason}
                        className="flex items-start gap-1.5 font-medium"
                    >
                        <AlertTriangle
                            className="mt-0.5 h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                        />
                        <span>{reason}</span>
                    </li>
                ))}
            </ul>
            {conflicts.length > 0 && (
                <p className="flex items-start gap-1.5 border-t border-danger/20 pt-1 text-danger">
                    <Clock3
                        className="mt-0.5 h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                    />
                    <span>
                        {conflicts
                            .map(
                                (conflict) =>
                                    `${conflict.reference} (${formatDateTime(conflict.scheduled_start)} – ${formatDateTime(conflict.scheduled_end)})`,
                            )
                            .join('; ')}
                    </span>
                </p>
            )}
        </div>
    );
}

/** The first readable message from an Inertia error bag value. */
export function firstErrorMessage(...values: unknown[]): string | null {
    for (const value of values) {
        const message = errorMessage(value);

        if (message) {
            return message;
        }
    }

    return null;
}

function errorMessage(value: unknown): string | null {
    if (typeof value === 'string') {
        return value;
    }

    if (Array.isArray(value)) {
        const messages = value
            .map((item) => errorMessage(item))
            .filter((item): item is string => Boolean(item));

        return messages.length ? messages.join(' ') : null;
    }

    if (value && typeof value === 'object') {
        return firstErrorMessage(...Object.values(value));
    }

    return null;
}
