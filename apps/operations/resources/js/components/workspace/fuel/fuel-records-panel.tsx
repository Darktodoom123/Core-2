import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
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
import { formatLitres, meterReading, receiptState } from './fuel-helpers';
import type { FuelRecord } from './fuel-helpers';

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
            className="block min-h-11 rounded-sm text-left focus-visible:ring-2 focus-visible:ring-brand-strong focus-visible:outline-hidden"
        >
            <span className="block text-sm text-ink tabular-nums">
                {formatWhen(record.log.recorded_at)}
            </span>
            <span className="block font-mono text-xs text-ink-soft">
                {record.request.reference}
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

    return (
        <Table
            density="compact"
            stack
            containerClassName="rounded-none border-0"
        >
            <TableHeader>
                <TableRow hoverable={false}>
                    <TableHead className="pl-4 sm:pl-5 lg:pl-7">
                        Logged
                    </TableHead>
                    <TableHead>Unit</TableHead>
                    <TableHead className="text-right">Received</TableHead>
                    <TableHead>Receipt</TableHead>
                    {!panelOpen && <TableHead>Recorded by</TableHead>}
                </TableRow>
            </TableHeader>
            <TableBody>
                {records.map((record) => {
                    const receipt = receiptState(record.log);
                    const selected = record.request.id === selectedId;

                    return (
                        <TableRow
                            key={record.log.id}
                            selected={selected}
                            className="cursor-pointer align-top"
                            onClick={() => onSelect(record.request.id)}
                        >
                            <TableCell
                                label="Logged"
                                className="pl-4 sm:pl-5 lg:pl-7"
                            >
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
        ({ log }) =>
            log.effective_burn_rate !== null &&
            log.effective_burn_rate !== undefined,
    ).length;
    const anomalies = records.filter(({ log }) => log.is_anomaly).length;
    const unevaluated = records.length - evaluated;

    if (anomalies > 0) {
        return (
            <p className="flex items-center gap-2 border-b border-line px-4 py-2 text-sm font-medium text-danger sm:px-5 lg:px-7">
                <AlertTriangle
                    className="h-4 w-4 shrink-0"
                    aria-hidden="true"
                />
                <span>{`${anomalies} burn-rate ${anomalies === 1 ? 'anomaly' : 'anomalies'}`}</span>
            </p>
        );
    }

    if (evaluated === 0) {
        return (
            <p className="flex items-start gap-2 border-b border-line px-4 py-2 text-sm text-ink-soft sm:px-5 lg:px-7">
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
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line px-4 py-2 text-sm sm:px-5 lg:px-7">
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

/** Each log's meter, burn rate and variance against the unit's baseline. */
export function FuelConsumptionTable({
    records,
    selectedId,
    onSelect,
}: RecordTableProps) {
    return (
        <Table
            density="compact"
            stack
            containerClassName="rounded-none border-0"
        >
            <TableHeader>
                <TableRow hoverable={false}>
                    <TableHead className="pl-4 sm:pl-5 lg:pl-7">
                        Logged
                    </TableHead>
                    <TableHead>Unit</TableHead>
                    <TableHead className="text-right">Received</TableHead>
                    <TableHead>Meter</TableHead>
                    <TableHead>Burn rate</TableHead>
                    <TableHead>Variance</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {records.map((record) => {
                    const { log } = record;
                    const selected = record.request.id === selectedId;

                    return (
                        <TableRow
                            key={log.id}
                            selected={selected}
                            className="cursor-pointer align-top"
                            onClick={() => onSelect(record.request.id)}
                        >
                            <TableCell
                                label="Logged"
                                className="pl-4 sm:pl-5 lg:pl-7"
                            >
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
                                {log.effective_burn_rate != null
                                    ? `${log.effective_burn_rate} ${log.burn_rate_unit ?? ''}`.trim()
                                    : 'Not evaluated'}
                            </TableCell>
                            <TableCell
                                label="Variance"
                                className={cn(
                                    'text-sm tabular-nums',
                                    log.is_anomaly
                                        ? 'font-medium text-danger'
                                        : 'text-ink',
                                )}
                            >
                                {log.variance_percentage != null
                                    ? `${log.variance_percentage}%`
                                    : 'Not evaluated'}
                                {log.is_anomaly && ' · Flagged'}
                            </TableCell>
                        </TableRow>
                    );
                })}
            </TableBody>
        </Table>
    );
}
