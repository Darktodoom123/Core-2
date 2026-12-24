import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import {
    Table,
    TableBody,
    TableCaption,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { formatCurrency, formatWhen } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import {
    burnRateVariancePercent,
    formatDisplayBurnRate,
    formatLitres,
    isUnreviewedAnomaly,
    meterReading,
    receiptState,
} from './fuel-helpers';
import type { FuelRecord, WeeklyFuelSummaryData } from './fuel-helpers';

const RECEIPT_TONES = {
    ok: 'text-success-strong',
    attention: 'font-medium text-warning-strong',
    muted: 'text-ink-soft',
} as const;

interface RecordTableProps {
    records: FuelRecord[];
    selectedId: number | null;
    onSelect: (requestId: number) => void;
}

/** The first cell of a log row: when, and the request it belongs to. */
function RecordButton({
    record,
    selected,
    onSelect,
}: {
    record: FuelRecord;
    selected: boolean;
    onSelect: (requestId: number) => void;
}) {
    return (
        <button
            type="button"
            id={`fuel-log-row-${record.log.id}`}
            aria-current={selected ? 'true' : undefined}
            onClick={(event) => {
                event.stopPropagation();
                onSelect(record.request.id);
            }}
            className="block min-h-11 rounded-sm text-left focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
        >
            <span className="block text-sm text-ink tabular-nums">
                {formatWhen(record.log.recorded_at)}
            </span>
            <span className="block font-mono text-xs text-ink-soft">
                {record.request.reference}
                {record.request.po_number && (
                    <>
                        <span aria-hidden="true">{' · '}</span>
                        <span className="font-semibold text-ink">
                            {record.request.po_number}
                        </span>
                    </>
                )}
            </span>
        </button>
    );
}

/** Logged fuel: when, unit, litres received, receipt evidence and recorder. */
export function FuelLogTable({
    records,
    selectedId,
    onSelect,
}: RecordTableProps) {
    const panelOpen = selectedId !== null;
    const attentionRecords = records.filter(
        ({ log }) => log.requires_receipt_review || isUnreviewedAnomaly(log),
    );
    const normalRecords = records.filter(
        ({ log }) => !log.requires_receipt_review && !isUnreviewedAnomaly(log),
    );
    const orderedRecords = [...attentionRecords, ...normalRecords];

    return (
        <Table
            density="compact"
            stickyHeader
            stack
            containerClassName="rounded-none border-0"
        >
            <TableHeader>
                <TableRow hoverable={false}>
                    <TableHead className="pl-4 sm:pl-5">Logged</TableHead>
                    <TableHead>Unit</TableHead>
                    <TableHead className="text-right">Received</TableHead>
                    <TableHead>Receipt</TableHead>
                    {!panelOpen && <TableHead>Recorded by</TableHead>}
                </TableRow>
            </TableHeader>
            <TableBody>
                {orderedRecords.map((record) => {
                    const receipt = receiptState(
                        record.log,
                        record.request.fuel_source?.value,
                    );
                    const selected = record.request.id === selectedId;
                    const unreviewedAnomaly = isUnreviewedAnomaly(record.log);
                    const needsAttention = Boolean(
                        record.log.requires_receipt_review || unreviewedAnomaly,
                    );

                    return (
                        <TableRow
                            key={record.log.id}
                            selected={selected}
                            className={cn(
                                'cursor-pointer align-top',
                                needsAttention &&
                                    !selected &&
                                    (unreviewedAnomaly
                                        ? 'bg-danger-soft/20'
                                        : 'bg-warning-soft/25'),
                            )}
                            onClick={() => onSelect(record.request.id)}
                        >
                            <TableCell label="Logged" className="pl-4 sm:pl-5">
                                <RecordButton
                                    record={record}
                                    selected={selected}
                                    onSelect={onSelect}
                                />
                            </TableCell>
                            <TableCell
                                label="Unit"
                                className="text-sm text-ink"
                            >
                                {record.request.asset?.code ?? 'No unit'}
                            </TableCell>
                            <TableCell
                                label="Received"
                                className="text-sm whitespace-nowrap text-ink tabular-nums lg:text-right"
                            >
                                {formatLitres(record.log.quantity_litres)}
                            </TableCell>
                            <TableCell
                                label="Receipt"
                                className={cn(
                                    'text-sm',
                                    RECEIPT_TONES[receipt.tone],
                                )}
                            >
                                {receipt.label}
                            </TableCell>
                            {!panelOpen && (
                                <TableCell
                                    label="Recorded by"
                                    className="text-sm text-ink"
                                >
                                    {record.log.recorded_by?.name ??
                                        'Not recorded'}
                                </TableCell>
                            )}
                        </TableRow>
                    );
                })}
            </TableBody>
        </Table>
    );
}

/** One line on burn-rate health, saying plainly when there is not enough data. */
export function ConsumptionSummary({ records }: { records: FuelRecord[] }) {
    const evaluated = records.filter(
        ({ log }) => formatDisplayBurnRate(log) !== null,
    ).length;
    const anomalies = records.filter(({ log }) =>
        isUnreviewedAnomaly(log),
    ).length;
    const unevaluated = records.length - evaluated;

    if (anomalies > 0) {
        return (
            <p className="flex items-center gap-2 border-b border-line px-4 py-2 text-sm font-medium text-danger sm:px-5">
                <AlertTriangle
                    className="h-4 w-4 shrink-0"
                    aria-hidden="true"
                />
                <span>{`${anomalies} flagged ${anomalies === 1 ? 'anomaly' : 'anomalies'}`}</span>
            </p>
        );
    }

    if (evaluated === 0) {
        return (
            <p className="flex items-start gap-2 border-b border-line px-4 py-2 text-sm text-ink-soft sm:px-5">
                <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                    <span className="font-medium text-ink">
                        Not enough data yet.
                    </span>{' '}
                    A burn rate needs the unit&apos;s baseline and an earlier
                    meter reading, so these logs can&apos;t be assessed yet.
                </span>
            </p>
        );
    }

    return (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line px-4 py-2 text-sm sm:px-5">
            <span className="inline-flex items-center gap-2 font-medium text-success-strong">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>All evaluated logs are within the baseline</span>
            </span>
            {unevaluated > 0 && (
                <span className="text-ink-soft">
                    {`${unevaluated} not evaluated yet (no baseline or earlier meter reading)`}
                </span>
            )}
        </p>
    );
}

/** Each log's meter, burn rate and quantity variance vs requested. */
export function FuelConsumptionTable({
    records,
    selectedId,
    onSelect,
}: RecordTableProps) {
    return (
        <Table
            density="compact"
            stickyHeader
            stack
            containerClassName="rounded-none border-0"
        >
            <TableHeader>
                <TableRow hoverable={false}>
                    <TableHead scope="col" className="pl-4 sm:pl-5">
                        Logged
                    </TableHead>
                    <TableHead scope="col">Unit</TableHead>
                    <TableHead scope="col" className="text-right">
                        Received
                    </TableHead>
                    <TableHead scope="col">Meter</TableHead>
                    <TableHead scope="col">Burn rate</TableHead>
                    <TableHead scope="col">Qty vs requested</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {records.map((record) => {
                    const { log } = record;
                    const selected = record.request.id === selectedId;
                    const burnRateLabel = formatDisplayBurnRate(log);
                    const variancePct =
                        log.variance_percentage !== null &&
                        log.variance_percentage !== undefined
                            ? Number.parseFloat(String(log.variance_percentage))
                            : null;

                    return (
                        <TableRow
                            key={log.id}
                            selected={selected}
                            className="cursor-pointer align-top"
                            onClick={() => onSelect(record.request.id)}
                        >
                            <TableCell label="Logged" className="pl-4 sm:pl-5">
                                <RecordButton
                                    record={record}
                                    selected={selected}
                                    onSelect={onSelect}
                                />
                            </TableCell>
                            <TableCell
                                label="Unit"
                                className="text-sm text-ink"
                            >
                                {record.request.asset?.code ?? 'No unit'}
                            </TableCell>
                            <TableCell
                                label="Received"
                                className="text-sm whitespace-nowrap text-ink tabular-nums lg:text-right"
                            >
                                {formatLitres(log.quantity_litres)}
                            </TableCell>
                            <TableCell
                                label="Meter"
                                className="text-sm text-ink tabular-nums"
                            >
                                {meterReading(log)}
                            </TableCell>
                            <TableCell
                                label="Burn rate"
                                className="text-sm text-ink tabular-nums"
                            >
                                {burnRateLabel ?? 'Not evaluated'}
                            </TableCell>
                            <TableCell
                                label="Qty vs requested"
                                className={cn(
                                    'text-sm tabular-nums',
                                    isUnreviewedAnomaly(log)
                                        ? 'font-medium text-danger'
                                        : 'text-ink',
                                )}
                            >
                                {variancePct !== null &&
                                Number.isFinite(variancePct)
                                    ? `${variancePct > 0 ? '+' : ''}${variancePct.toFixed(1)}% vs requested`
                                    : 'Not evaluated'}
                                {isUnreviewedAnomaly(log)
                                    ? ' · Flagged'
                                    : log.is_anomaly && log.anomaly_reviewed_at
                                      ? ' · Reviewed'
                                      : ''}
                            </TableCell>
                        </TableRow>
                    );
                })}
            </TableBody>
        </Table>
    );
}

/** Weekly aggregate KPIs and unit burn-rate vs baseline from the reporting summary API. */
export function WeeklyFuelSummaryPanel({
    summary,
    loading,
    error,
}: {
    summary: WeeklyFuelSummaryData | null;
    loading: boolean;
    error: string | null;
}) {
    if (loading) {
        return (
            <div
                role="progressbar"
                aria-label="Loading weekly fuel summary"
                className="space-y-3 border-b border-line px-4 py-4 sm:px-5"
            >
                <div className="h-4 w-44 animate-pulse rounded bg-surface-subtle" />
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {[0, 1, 2, 3].map((slot) => (
                        <div
                            key={slot}
                            className="h-16 animate-pulse rounded-lg border border-line bg-surface-subtle/60"
                        />
                    ))}
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div
                role="alert"
                className="flex items-center gap-2 border-b border-line bg-danger-soft/30 px-4 py-3 text-xs font-medium text-danger-strong sm:px-5"
            >
                <AlertTriangle
                    className="h-4 w-4 shrink-0"
                    aria-hidden="true"
                />
                <span>{error}</span>
            </div>
        );
    }

    if (!summary) {
        return null;
    }

    const petronCompliance = summary.summary.petron_compliance_percentage;
    const unpricedLitres = summary.summary.unpriced_litres ?? 0;
    const poHygiene =
        summary.po_hygiene ??
        (summary.summary.active_po_count !== undefined ||
        summary.summary.expired_po_count !== undefined ||
        summary.summary.superseded_po_count !== undefined ||
        summary.summary.cancelled_po_count !== undefined
            ? {
                  active_po_count: summary.summary.active_po_count ?? 0,
                  expired_po_count: summary.summary.expired_po_count ?? 0,
                  superseded_po_count: summary.summary.superseded_po_count ?? 0,
                  cancelled_po_count: summary.summary.cancelled_po_count ?? 0,
              }
            : null);

    const kpis = [
        {
            label: 'Litres logged',
            value: formatLitres(summary.summary.total_litres_consumed),
            tone: 'text-ink',
        },
        {
            label: 'Cost',
            value: formatCurrency(summary.summary.total_spend),
            tone: 'text-ink',
        },
        {
            label: 'Units fuelled',
            value: String(summary.by_asset.length),
            tone: 'text-ink',
        },
        {
            label: 'Anomalies',
            value: String(summary.summary.anomalies_count),
            tone:
                summary.summary.anomalies_count > 0
                    ? 'text-danger'
                    : 'text-ink',
        },
    ];

    return (
        <div
            data-testid="weekly-fuel-summary"
            className="space-y-4 border-b border-line px-4 py-4 sm:px-5"
        >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-ink">
                    Weekly summary
                </h3>
                <p className="text-xs text-ink-soft tabular-nums">
                    {summary.week_starting} – {summary.week_ending}
                </p>
            </div>

            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {kpis.map((kpi) => (
                    <div
                        key={kpi.label}
                        className="rounded-lg border border-line bg-surface-subtle/40 px-3 py-2.5"
                    >
                        <dt className="text-xs text-ink-soft">{kpi.label}</dt>
                        <dd
                            className={cn(
                                'mt-0.5 text-base font-semibold tabular-nums',
                                kpi.tone,
                            )}
                        >
                            {kpi.value}
                        </dd>
                    </div>
                ))}
            </dl>

            {(petronCompliance !== null && petronCompliance !== undefined) ||
            unpricedLitres > 0 ||
            poHygiene ? (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border border-line bg-surface-subtle/30 px-3 py-2 text-xs text-ink-soft tabular-nums">
                    {petronCompliance !== null &&
                        petronCompliance !== undefined && (
                            <span data-testid="weekly-petron-compliance">
                                Petron compliance:{' '}
                                <span className="font-semibold text-ink">
                                    {petronCompliance}%
                                </span>
                            </span>
                        )}
                    {unpricedLitres > 0 && (
                        <span
                            data-testid="weekly-unpriced-litres"
                            className="text-warning-strong"
                        >
                            {formatLitres(unpricedLitres)} unpriced (awaiting
                            SOA)
                        </span>
                    )}
                    {poHygiene && (
                        <span
                            data-testid="weekly-po-hygiene"
                            className="flex flex-wrap items-center gap-x-3 gap-y-1"
                        >
                            <span>
                                Active POs:{' '}
                                <span className="font-semibold text-ink">
                                    {poHygiene.active_po_count}
                                </span>
                            </span>
                            <span>
                                Expired POs:{' '}
                                <span
                                    className={cn(
                                        'font-semibold',
                                        poHygiene.expired_po_count > 0
                                            ? 'text-warning-strong'
                                            : 'text-ink',
                                    )}
                                >
                                    {poHygiene.expired_po_count}
                                </span>
                            </span>
                            <span>
                                Superseded:{' '}
                                <span className="font-semibold text-ink">
                                    {poHygiene.superseded_po_count}
                                </span>
                            </span>
                            <span>
                                Cancelled:{' '}
                                <span className="font-semibold text-ink">
                                    {poHygiene.cancelled_po_count}
                                </span>
                            </span>
                        </span>
                    )}
                </div>
            ) : null}

            {summary.by_asset.length > 0 ? (
                <Table density="compact" stack>
                    <TableCaption className="sr-only">
                        Weekly burn rate by unit
                    </TableCaption>
                    <TableHeader>
                        <TableRow hoverable={false}>
                            <TableHead scope="col">Unit</TableHead>
                            <TableHead scope="col" className="text-right">
                                Litres
                            </TableHead>
                            <TableHead scope="col" className="text-right">
                                Cost
                            </TableHead>
                            <TableHead scope="col">Burn rate</TableHead>
                            <TableHead scope="col">Baseline</TableHead>
                            <TableHead scope="col">Variance</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {summary.by_asset.map((asset) => {
                            const variance = burnRateVariancePercent(
                                asset.average_burn_rate,
                                asset.baseline_burn_rate,
                                asset.burn_rate_unit,
                            );
                            const unitSuffix = asset.burn_rate_unit
                                ? ` ${asset.burn_rate_unit}`
                                : '';

                            return (
                                <TableRow
                                    key={
                                        asset.asset_id ??
                                        `unassigned-${asset.asset_code}`
                                    }
                                    hoverable={false}
                                >
                                    <TableCell
                                        label="Unit"
                                        className="text-sm font-medium text-ink"
                                    >
                                        <span className="block">
                                            {asset.asset_code}
                                        </span>
                                        {asset.asset_name &&
                                            asset.asset_name !==
                                                asset.asset_code && (
                                                <span className="block text-xs font-normal text-ink-soft">
                                                    {asset.asset_name}
                                                </span>
                                            )}
                                    </TableCell>
                                    <TableCell
                                        label="Litres"
                                        className="text-sm whitespace-nowrap text-ink tabular-nums lg:text-right"
                                    >
                                        {formatLitres(asset.total_litres)}
                                    </TableCell>
                                    <TableCell
                                        label="Cost"
                                        className="text-sm whitespace-nowrap text-ink tabular-nums lg:text-right"
                                    >
                                        {formatCurrency(asset.total_cost)}
                                    </TableCell>
                                    <TableCell
                                        label="Burn rate"
                                        className="text-sm whitespace-nowrap text-ink tabular-nums"
                                    >
                                        {asset.average_burn_rate !== null
                                            ? `${asset.average_burn_rate}${unitSuffix}`
                                            : 'Not evaluated'}
                                    </TableCell>
                                    <TableCell
                                        label="Baseline"
                                        className="text-sm whitespace-nowrap text-ink-soft tabular-nums"
                                    >
                                        {asset.baseline_burn_rate !== null
                                            ? `${asset.baseline_burn_rate}${unitSuffix}`
                                            : 'Not set'}
                                    </TableCell>
                                    <TableCell
                                        label="Variance"
                                        className={cn(
                                            'text-sm whitespace-nowrap tabular-nums',
                                            asset.anomaly_count > 0
                                                ? 'font-medium text-danger'
                                                : 'text-ink',
                                        )}
                                    >
                                        {variance !== null
                                            ? `${variance > 0 ? '+' : ''}${variance}%`
                                            : 'Not evaluated'}
                                        {asset.anomaly_count > 0 &&
                                            ` · ${asset.anomaly_count} flagged`}
                                    </TableCell>
                                </TableRow>
                            );
                        })}
                    </TableBody>
                </Table>
            ) : (
                <p className="text-xs text-ink-soft">
                    No fuel logged for this week yet.
                </p>
            )}
        </div>
    );
}
