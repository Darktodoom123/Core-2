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
    const items = (asset.permit_compliance?.items ?? []).filter(
        (item) => !item.blocks_dispatch,
    );

    if (asset.permit_compliance?.state === 'expiring') {
        const [soonest] = items
            .filter((item) => item.state === 'valid' && item.days_left !== null)
            .sort((a, b) => (a.days_left ?? 0) - (b.days_left ?? 0));

        if (soonest) {
            return {
                tone: 'warning',
                label: `${shortPermitLabel(soonest)} expires ${describeDaysLeft(soonest.days_left ?? 0)}`,
            };
        }
    }

    const [first, ...more] = items.filter((item) => item.state === 'missing');

    if (!first) {
        return null;
    }

    return {
        tone: 'neutral',
        label: `Reminder: ${shortPermitLabel(first)} not recorded${more.length > 0 ? `, +${more.length} more` : ''}`,
    };
}
