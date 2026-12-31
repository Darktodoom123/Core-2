import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { formatWhen } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import {
    flagHeadlines,
    formatDisplayBurnRate,
    formatLitres,
    isUnreviewedAnomaly,
    meterReading,
    pumpTimeSource,
    receiptState,
} from './fuel-helpers';
import type { FuelRecord } from './fuel-helpers';

const RECEIPT_TONES = {
    ok: 'text-success-strong',
    attention: 'font-medium text-warning-strong',
    muted: 'text-ink-soft',
} as const;

/** The parts of a log and its request the consumption columns read. */
export interface ConsumptionRecord {
    request: Pick<FuelRecord['request'], 'id' | 'reference' | 'po_number'> & {
        asset: { code: string } | null;
    };
    log: FuelRecord['log'];
}

interface RecordTableProps<TRecord extends ConsumptionRecord> {
    records: TRecord[];
    selectedId: number | null;
    onSelect: (requestId: number) => void;
}

/** The first cell of a log row: when, and the request it belongs to. */
function RecordButton({
    record,
    selected,
    onSelect,
}: {
    record: ConsumptionRecord;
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
            {record.log.pumped_at && (
                <span className="block text-xs text-ink-soft tabular-nums">
                    {`Pumped ${formatWhen(record.log.pumped_at)} (${pumpTimeSource(record.log.is_proxy_recorded)})`}
                </span>
            )}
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
}: RecordTableProps<FuelRecord>) {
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
            aria-label="Fuel log"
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

/** Meter, burn rate, and what flagged a refuel or else its difference from the request. */
export function FuelConsumptionTable({
    records,
    selectedId,
    onSelect,
}: RecordTableProps<ConsumptionRecord>) {
    return (
        <Table
            aria-label="Fuel consumption"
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
                    <TableHead scope="col">Flag or difference</TableHead>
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
                                label="Flag or difference"
                                className={cn(
                                    'text-sm tabular-nums',
                                    isUnreviewedAnomaly(log)
                                        ? 'font-medium text-danger'
                                        : 'text-ink',
                                )}
                            >
                                {log.is_anomaly && log.anomaly_reason
                                    ? flagHeadlines(log).join(' · ')
                                    : variancePct !== null &&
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
