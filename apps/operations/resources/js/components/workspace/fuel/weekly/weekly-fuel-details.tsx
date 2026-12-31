import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { formatCurrency } from '@/lib/formatters';
import type { WeeklyFuelSummary } from '@/types/workspace-fuel-weekly';
import { formatLitres } from '../fuel-helpers';
import { overText, signedLitres } from './weekly-fuel-text';

function Fact({
    label,
    testId,
    children,
}: {
    label: string;
    testId?: string;
    children: ReactNode;
}) {
    return (
        <div data-testid={testId} className="min-w-0">
            <dt className="text-xs text-ink-soft">{label}</dt>
            <dd className="text-sm break-words text-ink tabular-nums">
                {children}
            </dd>
        </div>
    );
}

interface FuelShare {
    key: string;
    label: string;
    total_litres: number;
    unpriced_litres: number;
    total_cost: number;
}

function ShareList({ title, rows }: { title: string; rows: FuelShare[] }) {
    return (
        <div className="min-w-0 space-y-1">
            <h3 className="text-xs font-semibold text-ink">{title}</h3>
            <ul className="divide-y divide-line">
                {rows.map((row) => (
                    <li
                        key={row.key}
                        className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-1.5 text-sm text-ink tabular-nums"
                    >
                        <span className="min-w-0 break-words">{row.label}</span>
                        <span>
                            {formatLitres(row.total_litres)}
                            {' · '}
                            {row.total_cost > 0
                                ? formatCurrency(row.total_cost)
                                : 'No price yet'}
                            {row.total_cost > 0 &&
                                row.unpriced_litres > 0 &&
                                ` (${formatLitres(row.unpriced_litres)} not priced)`}
                        </span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

/** Supporting figures that explain a difference; closed until asked for. */
export function WeeklyFuelDetails({ data }: { data: WeeklyFuelSummary }) {
    const { summary, previous_summary: before, po_hygiene: orders } = data;
    const average = summary.average_price_per_litre;

    return (
        <details className="group px-4 py-2 sm:px-5">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-sm text-sm font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring [&::-webkit-details-marker]:hidden">
                <ChevronRight
                    className="h-4 w-4 shrink-0 text-ink-soft group-open:rotate-90"
                    aria-hidden="true"
                />
                <span>Prices, sources and stations</span>
            </summary>
            <div className="space-y-4 pt-2 pb-3">
                <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
                    <Fact label="Requested">
                        {formatLitres(summary.total_litres_requested)}
                    </Fact>
                    <Fact label="Received">
                        {formatLitres(summary.total_litres_consumed)}
                        {summary.net_variance_litres !== 0 &&
                            ` (${signedLitres(summary.net_variance_litres)}, ${overText(summary.net_variance_percentage)})`}
                    </Fact>
                    <Fact label="Average price per litre">
                        {average === null
                            ? 'No price yet'
                            : formatCurrency(average)}
                        {before.average_price_per_litre !== null &&
                            ` (${formatCurrency(before.average_price_per_litre)} the week before)`}
                    </Fact>
                    {summary.petron_compliance_percentage !== null && (
                        <Fact
                            label="Station fuel bought at Petron"
                            testId="weekly-petron-compliance"
                        >
                            {summary.petron_compliance_percentage}%
                        </Fact>
                    )}
                    <Fact
                        label="Petron purchase orders"
                        testId="weekly-po-hygiene"
                    >
                        {`${orders.active_po_count} open, ${orders.expired_po_count} expired, ${orders.superseded_po_count} replaced, ${orders.cancelled_po_count} cancelled`}
                    </Fact>
                    <Fact label="Refuels recorded by the office">
                        {`${summary.proxy_logged_count} of ${summary.logs_count}`}
                    </Fact>
                </dl>
                <div className="grid gap-x-6 gap-y-4 lg:grid-cols-2">
                    <ShareList
                        title="By source"
                        rows={data.by_fuel_source.map((source) => ({
                            ...source,
                            key: source.fuel_source,
                            label: source.short_label,
                        }))}
                    />
                    <ShareList
                        title="By station"
                        rows={data.by_station.map((station) => ({
                            ...station,
                            key: station.station,
                            label:
                                station.station === 'Unspecified'
                                    ? 'Station not recorded'
                                    : station.station,
                        }))}
                    />
                </div>
            </div>
        </details>
    );
}
