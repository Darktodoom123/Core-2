import {
    formatUsageMinutes,
    formatUtilizationPercent,
} from '@/components/workspace/fleet/asset-utilization';
import {
    describeDaysLeft,
    describeExpiry,
    expiringPermits,
    hasExpiringPermit,
    shortPermitLabel,
} from '@/components/workspace/fleet/fleet-permit-status';
import { formatDate } from '@/lib/formatters';
import type { AssetViewModel } from '@/types/workspace';
import type { AssetSnapshotViewModel } from '@/types/workspace-assets';

export type FactTone = 'default' | 'warning' | 'danger';

export interface AssetFact {
    value: string;
    notes: string[];
    tone: FactTone;
}

const DAY_MS = 86_400_000;

function fact(
    value: string,
    notes: Array<string | null | false> = [],
    tone: FactTone = 'default',
): AssetFact {
    return {
        value,
        notes: notes.filter((note): note is string => Boolean(note)),
        tone,
    };
}

export const NOT_VISIBLE_FACT = fact('Not visible to your role');

/** Calendar days from now to a date, both in local time. */
function daysUntil(value: string, now: Date): number {
    const due = new Date(value);
    const midnight = (date: Date) =>
        Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());

    return Math.round((midnight(due) - midnight(now)) / DAY_MS);
}

/** The server decides the state; this only words it. */
export function maintenanceFact(
    asset: Pick<AssetViewModel, 'next_pm_due_at' | 'next_pm_state'>,
    now: Date = new Date(),
): AssetFact {
    const dueAt = asset.next_pm_due_at;
    const state = asset.next_pm_state ?? 'not_recorded';

    if (!dueAt || state === 'not_recorded') {
        return fact('Not recorded', ['No maintenance date is on record.']);
    }

    if (state === 'overdue') {
        return fact('Overdue', [`Was due ${formatDate(dueAt)}`], 'danger');
    }

    return state === 'due_soon'
        ? fact(
              formatDate(dueAt),
              [`Due ${describeDaysLeft(daysUntil(dueAt, now))}`],
              'warning',
          )
        : fact(formatDate(dueAt));
}

/** What a list row says of maintenance that falls due soon. */
export function maintenanceDueLine(
    asset: Pick<AssetViewModel, 'next_pm_due_at' | 'next_pm_state'>,
    now: Date = new Date(),
): string | null {
    const dueAt = asset.next_pm_due_at;

    return dueAt && asset.next_pm_state === 'due_soon'
        ? `Maintenance due ${describeDaysLeft(daysUntil(dueAt, now))} · ${formatDate(dueAt)}`
        : null;
}

export function permitsFact(asset: AssetViewModel): AssetFact {
    const compliance = asset.permit_compliance;

    if (!compliance) {
        return fact('Not evaluated');
    }

    if (compliance.state === 'not_required') {
        return fact('None required');
    }

    const expiring = expiringPermits(asset);

    // The strip above names the permit that blocks; this lists only the rest.
    if (compliance.blocks_dispatch) {
        const others = compliance.items.filter(
            (item) => !item.blocks_dispatch && item.state === 'missing',
        );

        return fact(
            'Stops dispatch, see above',
            [
                ...expiring
                    .filter((item) => !item.blocks_dispatch)
                    .map(describeExpiry),
                ...others.map(
                    (item) => `${shortPermitLabel(item)} not recorded`,
                ),
            ],
            'danger',
        );
    }

    const problems = compliance.items.filter((item) => item.state !== 'valid');

    if (problems.length > 0) {
        const [first, ...more] = problems;

        return fact(
            `${shortPermitLabel(first)} ${first.state === 'missing' ? 'not recorded' : first.state}`,
            [
                more.length > 0 && `+${more.length} more`,
                ...expiring.map(describeExpiry),
            ],
            expiring.length > 0 ? 'warning' : 'default',
        );
    }

    const [soonest] = compliance.items
        .filter((item) => item.expires_at !== null && item.days_left !== null)
        .sort((a, b) => (a.days_left ?? 0) - (b.days_left ?? 0));

    if (hasExpiringPermit(asset)) {
        return fact(
            expiring[0] ? describeExpiry(expiring[0]) : 'A permit expires soon',
            [soonest?.expires_at && formatDate(soonest.expires_at)],
            'warning',
        );
    }

    return fact('All valid', [
        soonest?.expires_at &&
            `${shortPermitLabel(soonest)} until ${formatDate(soonest.expires_at)}`,
    ]);
}

function burnRateNote(
    fuel: NonNullable<AssetSnapshotViewModel['fuel']>,
): string {
    const unit = fuel.burn_rate_unit ? ` ${fuel.burn_rate_unit}` : '';

    if (fuel.burn_rate === null) {
        return 'Burn rate not evaluated: no usable meter reading';
    }

    const measured = `Burn rate ${fuel.burn_rate}${unit}`;

    if (fuel.baseline_burn_rate === null) {
        return `${measured}, expected rate not recorded`;
    }

    const over = fuel.variance_percent;
    const compared =
        over === null
            ? ''
            : over === 0
              ? ': as expected'
              : `: ${Math.abs(over)}% ${over > 0 ? 'more' : 'less'} fuel than expected`;

    return `${measured}, expected ${fuel.baseline_burn_rate}${unit}${compared}`;
}

export function fuelFact(snapshot: AssetSnapshotViewModel): AssetFact {
    if (snapshot.restricted.includes('fuel')) {
        return NOT_VISIBLE_FACT;
    }

    const { fuel } = snapshot;

    if (fuel === null) {
        return fact('Not recorded');
    }

    if (fuel.logs_count === 0) {
        return fact('No fuel recorded', ['No fill has been logged this week.']);
    }

    const flagged = fuel.anomalies_count;

    return fact(
        `${fuel.litres.toLocaleString('en-PH')} L`,
        [
            `${fuel.logs_count} ${fuel.logs_count === 1 ? 'fill' : 'fills'}`,
            burnRateNote(fuel),
            flagged > 0 &&
                `${flagged} ${flagged === 1 ? 'fill' : 'fills'} flagged for review`,
        ],
        flagged > 0 ? 'warning' : 'default',
    );
}

/**
 * Operating plus driving time against assigned time. The server counts a duty
 * period still running up to now, and `running` says so. More time recorded
 * than assigned has no honest percentage.
 */
export function utilizationFact(
    snapshot: AssetSnapshotViewModel,
    running = false,
): AssetFact {
    if (snapshot.restricted.includes('utilization')) {
        return NOT_VISIBLE_FACT;
    }

    const use = snapshot.utilization;

    if (use === null) {
        return fact('Not evaluated');
    }

    if (use.utilization_percent === null) {
        return fact(formatUtilizationPercent(null), [
            'This asset has no assigned time in the week so far.',
        ]);
    }

    const used = `${formatUsageMinutes(use.utilized_minutes)} operating + driving`;
    const assigned = formatUsageMinutes(use.scheduled_minutes);
    const stillRunning = running && 'Includes the duty period still running.';

    if (use.utilization_capped) {
        return fact('Over assigned time', [
            `${used}, ${assigned} assigned`,
            'No percentage: more time is recorded than was assigned.',
            stillRunning,
        ]);
    }

    return fact(formatUtilizationPercent(use.utilization_percent), [
        `${used} of ${assigned} assigned`,
        stillRunning,
    ]);
}
