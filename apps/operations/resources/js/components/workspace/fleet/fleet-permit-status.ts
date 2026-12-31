import type {
    AssetPermitItemViewModel,
    AssetViewModel,
} from '@/types/workspace';

export type FleetPermitIssue = 'expired' | 'expiring' | 'missing';

export interface FleetPermitReminder {
    tone: 'warning' | 'neutral';
    label: string;
}

const SHORT_LABELS: Record<string, string> = {
    registrations: 'LTO registration',
    insurance: 'Insurance',
    emission_certs: 'Emission clearance',
    load_test_certs: 'Load test cert',
    road_permits: 'Road permit',
};

export function shortPermitLabel(item: AssetPermitItemViewModel): string {
    return SHORT_LABELS[item.category] ?? item.label;
}

/** The same window the server warns in (`fleet.permit_warning_days`). */
const WARNING_DAYS = 30;

/** Permits still valid but close to expiry, soonest first, whatever the others say. */
export function expiringPermits(
    asset: AssetViewModel,
): AssetPermitItemViewModel[] {
    return (asset.permit_compliance?.items ?? [])
        .filter(
            (item) =>
                item.state === 'valid' &&
                item.days_left !== null &&
                item.days_left <= WARNING_DAYS,
        )
        .sort((a, b) => (a.days_left ?? 0) - (b.days_left ?? 0));
}

export function hasExpiringPermit(asset: AssetViewModel): boolean {
    return (
        asset.permit_compliance?.state === 'expiring' ||
        expiringPermits(asset).length > 0
    );
}

export function describeExpiry(item: AssetPermitItemViewModel): string {
    return `${shortPermitLabel(item)} expires ${describeDaysLeft(item.days_left ?? 0)}`;
}

/** The single most urgent permit issue for an asset, if any. */
export function getFleetPermitIssue(
    asset: AssetViewModel,
): FleetPermitIssue | null {
    const state = asset.permit_compliance?.state;

    return state === 'expired' || state === 'expiring' || state === 'missing'
        ? state
        : null;
}

export function describeDaysLeft(daysLeft: number): string {
    if (daysLeft <= 0) {
        return 'today';
    }

    return daysLeft === 1 ? 'tomorrow' : `in ${daysLeft} days`;
}

/**
 * A permit note that does not stop dispatch: one expiring soon, or records not
 * on file. Permits that block belong to the readiness answer instead.
 */
export function getFleetPermitReminder(
    asset: AssetViewModel,
): FleetPermitReminder | null {
    const [first, ...more] = (asset.permit_compliance?.items ?? []).filter(
        (item) => item.state === 'missing' && !item.blocks_dispatch,
    );
    const missing = first
        ? `${shortPermitLabel(first)} not recorded${more.length > 0 ? `, +${more.length} more` : ''}`
        : null;
    const soonest = expiringPermits(asset).find(
        (item) => !item.blocks_dispatch,
    );

    if (soonest) {
        const expiry = describeExpiry(soonest);

        return {
            tone: 'warning',
            label: missing ? `${expiry} · ${missing}` : expiry,
        };
    }

    return missing ? { tone: 'neutral', label: `Reminder: ${missing}` } : null;
}
