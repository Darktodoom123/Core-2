import type { ReactNode } from 'react';
import { formatCurrency } from '@/lib/formatters';
import type { WeeklyFuelSummary } from '@/types/workspace-fuel-weekly';
import { formatLitres } from '../fuel-helpers';
import { changeText } from './weekly-fuel-text';

function Figure({
    label,
    value,
    change,
    children,
}: {
    label: string;
    value: string;
    change: string | null;
    children?: ReactNode;
}) {
    return (
        <div className="min-w-0 space-y-0.5">
            <dt className="text-xs font-semibold text-ink-soft">{label}</dt>
            <dd className="text-2xl font-semibold text-ink tabular-nums">
                {value}
            </dd>
            {change && (
                <dd className="text-xs text-ink tabular-nums">{change}</dd>
            )}
            {children}
        </div>
    );
}

/** What the week cost and burned, each against the week before. */
export function WeeklyFuelFigures({ data }: { data: WeeklyFuelSummary }) {
    const { summary, previous_summary: before, week } = data;
    const hasPrevious = before.logs_count > 0;
    // Nothing priced is an unknown spend, not a free week.
    const spendUnknown =
        summary.priced_litres === 0 && summary.total_litres_consumed > 0;
    const change = (
        current: number,
        previous: number,
        format: (value: number) => string,
    ) => (hasPrevious ? changeText(current, previous, format) : null);
    const previousUnpriced =
        before.priced_litres < before.total_litres_consumed;

    return (
        <div
            data-testid="weekly-fuel-figures"
            className="space-y-3 border-b border-line px-4 py-4 sm:px-5"
        >
            <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-3">
                <Figure
                    label="Spent"
                    value={
                        spendUnknown
                            ? 'Not recorded'
                            : formatCurrency(summary.total_spend)
                    }
                    change={
                        summary.unpriced_litres > 0 || previousUnpriced
                            ? null
                            : change(
                                  summary.total_spend,
                                  before.total_spend,
                                  formatCurrency,
                              )
                    }
                >
                    {summary.unpriced_litres > 0 ? (
                        <dd
                            data-testid="weekly-unpriced-litres"
                            className="text-xs text-warning-strong"
                        >
                            {formatLitres(summary.unpriced_litres)} has no price
                            yet, so it is not in the spend.
                        </dd>
                    ) : hasPrevious && previousUnpriced ? (
                        <dd className="text-xs text-ink-soft">
                            Some fuel of the week before has no price yet, so
                            the spend is not compared.
                        </dd>
                    ) : null}
                </Figure>
                <Figure
                    label="Fuel used"
                    value={formatLitres(summary.total_litres_consumed)}
                    change={change(
                        summary.total_litres_consumed,
                        before.total_litres_consumed,
                        formatLitres,
                    )}
                />
                <Figure
                    label="Flagged refuels"
                    value={String(summary.anomalies_count)}
                    change={change(
                        summary.anomalies_count,
                        before.anomalies_count,
                        String,
                    )}
                >
                    {summary.anomalies_count > 0 && (
                        <dd className="text-xs text-ink-soft">
                            Also counts meter, station, price and receipt
                            warnings, so it can differ from the lists below.
                        </dd>
                    )}
                </Figure>
            </dl>
            {!hasPrevious ? (
                <p className="text-xs text-ink-soft">
                    No refuels the week before, so there is nothing to compare
                    with.
                </p>
            ) : week.is_current ? (
                <p className="text-xs text-ink-soft">
                    This week is still running and is compared with the full
                    week before.
                </p>
            ) : null}
        </div>
    );
}
