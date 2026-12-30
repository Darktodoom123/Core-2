import type { WeeklyFuelNotEvaluated } from '@/types/workspace-fuel-weekly';
import { formatLitres } from '../fuel-helpers';

const NOT_RECORDED = 'Not recorded';

/** "+45 L, up from 500 L the week before": sign and words, never colour alone. */
export function changeText(
    current: number,
    previous: number,
    format: (value: number) => string,
): string {
    const difference = Math.round((current - previous) * 100) / 100;

    if (difference === 0) {
        return `Same as the week before (${format(previous)})`;
    }

    return difference > 0
        ? `+${format(difference)}, up from ${format(previous)} the week before`
        : `−${format(-difference)}, down from ${format(previous)} the week before`;
}

/** "50% over", "20% under" or "As expected". */
export function overText(percent: number): string {
    if (percent === 0) {
        return 'As expected';
    }

    return `${Math.abs(percent).toLocaleString()}% ${percent > 0 ? 'over' : 'under'}`;
}

export function rateText(value: number | null, unit: string | null): string {
    return value === null
        ? NOT_RECORDED
        : `${value.toLocaleString()} ${unit ?? ''}`.trim();
}

export function signedLitres(litres: number): string {
    return litres < 0
        ? `−${formatLitres(-litres)}`
        : `+${formatLitres(litres)}`;
}

export function unitName(code: string, name: string | null): string | null {
    return name && name !== code ? name : null;
}

export const NOT_EVALUATED_REASONS: Record<
    WeeklyFuelNotEvaluated['reason'],
    string
> = {
    no_baseline: 'no expected rate recorded',
    no_meter_reading: 'no meter reading to work out a rate',
};

/** The other warnings on a refuel; the rate itself is already shown beside it. */
export function otherWarnings(reason: string | null): string[] {
    return (reason ?? '')
        .split(' | ')
        .map((part) => part.trim())
        .filter((part) => part !== '' && !/^effective burn rate/i.test(part));
}
