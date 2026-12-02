import { AlertTriangle, Clock, Fuel, ReceiptText, SearchX } from 'lucide-react';
import { Button, EmptyState, Skeleton } from '@/components/ui';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { formatWhen } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type { FuelRequestViewModel } from '@/types/workspace';
import {
    formatLitres,
    fuelSourceSummaryLine,
    isOpenRequest,
} from './fuel-helpers';

/** Urgency, deadline, source, expired PO and evidence problems, shown under the status. */
function RowFlags({ request }: { request: FuelRequestViewModel }) {
    const urgency = request.urgency?.value ?? 'normal';
    const open = isOpenRequest(request);
    const anomaly = request.logs?.some((log) => log.is_anomaly);
    const receipt = request.logs?.some((log) => log.requires_receipt_review);
    const expiredPo =
        request.status.value === 'verified' && Boolean(request.is_po_expired);
    const sourceLine = fuelSourceSummaryLine(request);

    if (
        !sourceLine &&
        !expiredPo &&
        !(open && urgency !== 'normal') &&
        !(open && request.needed_by) &&
        !anomaly &&
        !receipt
    ) {
        return null;
    }

    return (
        <span className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-xs">
            {sourceLine && (
                <span className="max-w-[14rem] truncate text-ink-soft">
                    {sourceLine}
                </span>
            )}
            {expiredPo && (
                <span className="inline-flex items-center gap-1 font-semibold whitespace-nowrap text-warning-strong">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    Expired PO
                </span>
            )}
            {open && urgency !== 'normal' && (
                <span
                    className={cn(
                        'font-semibold whitespace-nowrap',
                        urgency === 'critical'
                            ? 'text-danger'
                            : 'text-warning-strong',
                    )}
                >
                    {request.urgency?.label}
                </span>
            )}
            {open && request.needed_by && (
                <span className="whitespace-nowrap text-ink-soft tabular-nums">
                    Needed by {formatWhen(request.needed_by)}
                </span>
            )}
            {anomaly && (
                <span className="inline-flex items-center gap-1 font-medium whitespace-nowrap text-danger">
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    Burn-rate anomaly
                </span>
            )}
            {receipt && (
                <span className="inline-flex items-center gap-1 font-medium whitespace-nowrap text-warning-strong">
                    <ReceiptText className="h-3 w-3" aria-hidden="true" />
                    Receipt review
                </span>
            )}
        </span>
    );
}

export interface FuelRequestTableProps {
    requests: FuelRequestViewModel[];
    selectedId: number | null;
    onSelect: (id: number) => void;
}

/** Request, unit, litres, requester and status; requester hides beside the detail. */
export function FuelRequestTable({
    requests,
    selectedId,
    onSelect,
}: FuelRequestTableProps) {
    const panelOpen = selectedId !== null;

    return (
        <Table
            density="compact"
            stickyHeader
            stack
            containerClassName="rounded-none border-0"
        >
            <TableHeader>
                <TableRow hoverable={false}>
                    <TableHead className="pl-4 sm:pl-5">Request</TableHead>
                    <TableHead>Unit</TableHead>
                    <TableHead className="text-right">Litres</TableHead>
                    {!panelOpen && <TableHead>Requested by</TableHead>}
                    <TableHead>Status</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {requests.map((request) => {
                    const selected = request.id === selectedId;

                    return (
                        <TableRow
                            key={request.id}
                            selected={selected}
                            className="cursor-pointer align-top"
                            onClick={() => onSelect(request.id)}
                        >
                            <TableCell label="Request" className="pl-4 sm:pl-5">
                                <button
                                    type="button"
                                    id={`fuel-row-${request.id}`}
                                    aria-current={selected ? 'true' : undefined}
                                    onClick={(event) => {
                                        event.stopPropagation();
                                        onSelect(request.id);
                                    }}
                                    className="block min-h-11 rounded-sm text-left focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                >
                                    {/* Purpose leads; the generated reference is metadata. */}
                                    <span className="line-clamp-1 block text-sm font-medium text-ink">
                                        {request.purpose ?? request.reference}
                                    </span>
                                    <span className="mt-0.5 block text-xs text-ink-soft tabular-nums">
                                        {request.purpose && (
                                            <>
                                                <span className="font-mono">
                                                    {request.reference}
                                                </span>
                                                <span aria-hidden="true">
                                                    {' · '}
                                                </span>
                                            </>
                                        )}
                                        {formatWhen(
                                            request.created_at ??
                                                request.submitted_at,
                                        )}
                                    </span>
                                </button>
                            </TableCell>
                            <TableCell label="Unit" className="min-w-0">
                                <span className="block truncate text-sm font-semibold text-ink">
                                    {request.asset?.code ?? 'No unit'}
                                </span>
                                {request.job && (
                                    <span className="block truncate text-xs text-ink-soft">
                                        {request.job.reference}
                                    </span>
                                )}
                            </TableCell>
                            <TableCell
                                label="Litres"
                                className="text-sm whitespace-nowrap text-ink tabular-nums lg:text-right"
                            >
                                {formatLitres(request.quantity_litres)}
                            </TableCell>
                            {!panelOpen && (
                                <TableCell
                                    label="Requested by"
                                    className="text-sm text-ink"
                                >
                                    {request.requester.name}
                                </TableCell>
                            )}
                            <TableCell label="Status">
                                <CanonicalStatusBadge
                                    status={request.status}
                                    size="sm"
                                />
                                <RowFlags request={request} />
                            </TableCell>
                        </TableRow>
                    );
                })}
            </TableBody>
        </Table>
    );
}

export type FuelEmptyCause = 'none' | 'filters' | 'no-logs';

/** One empty state per cause, each with the action that moves the user on. */
export function FuelEmptyState({
    cause,
    readyToRefuel,
    onClearFilters,
    onReadyToRefuel,
}: {
    cause: FuelEmptyCause;
    readyToRefuel: number;
    onClearFilters: () => void;
    onReadyToRefuel: () => void;
}) {
    if (cause === 'filters') {
        return (
            <EmptyState
                compact
                announce
                icon={SearchX}
                title="No requests match these filters"
                message="Try another search, or clear the filters to see every request."
                primaryAction={
                    <Button variant="secondary" onClick={onClearFilters}>
                        Clear filters
                    </Button>
                }
            />
        );
    }

    if (cause === 'no-logs') {
        return (
            <EmptyState
                compact
                announce
                icon={Fuel}
                title="No fuel logs yet"
                message="A log appears once an operator records the fuel received against a verified request."
                primaryAction={
                    readyToRefuel > 0 ? (
                        <Button variant="secondary" onClick={onReadyToRefuel}>
                            {`View requests ready to refuel (${readyToRefuel})`}
                        </Button>
                    ) : undefined
                }
            />
        );
    }

    return (
        <EmptyState
            compact
            announce
            icon={Fuel}
            title="No fuel requests yet"
            message="Operators request fuel from the field app. Requests appear here for review."
        />
    );
}

export function FuelListSkeleton() {
    return (
        <div aria-busy="true">
            <span className="sr-only" role="status">
                Loading fuel requests
            </span>
            {[1, 2, 3, 4].map((item) => (
                <div
                    key={item}
                    className="flex items-start gap-4 border-b border-line px-4 py-3 sm:px-5"
                >
                    <div className="space-y-2">
                        <Skeleton className="h-4 w-24" />
                        <Skeleton className="h-3 w-20" />
                    </div>
                    <Skeleton className="h-4 w-16" />
                    <Skeleton className="ml-auto h-4 w-20" />
                </div>
            ))}
        </div>
    );
}
