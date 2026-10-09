import { AlertTriangle, Fuel, ReceiptText, SearchX } from 'lucide-react';
import type { ReactNode } from 'react';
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
import { cn } from '@/lib/utils';
import type { FuelRequestViewModel, PaginationMeta } from '@/types/workspace';
import { formatFuelTime, formatLitres, isOpenRequest } from './fuel-helpers';

/** Urgency, deadline and evidence problems, shown under the status. */
function RowFlags({ request }: { request: FuelRequestViewModel }) {
    const urgency = request.urgency?.value ?? 'normal';
    const open = isOpenRequest(request);
    const anomaly = request.logs?.some((log) => log.is_anomaly);
    const receipt = request.logs?.some((log) => log.requires_receipt_review);

    if (
        urgency === 'normal' &&
        !(open && request.needed_by) &&
        !anomaly &&
        !receipt
    ) {
        return null;
    }

    return (
        <span className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-xs">
            {open && urgency !== 'normal' && (
                <span
                    className={cn(
                        'font-semibold',
                        urgency === 'critical'
                            ? 'text-danger'
                            : 'text-warning-strong',
                    )}
                >
                    {request.urgency?.label}
                </span>
            )}
            {open && request.needed_by && (
                <span className="text-ink-soft tabular-nums">
                    Needed by {formatFuelTime(request.needed_by)}
                </span>
            )}
            {anomaly && (
                <span className="inline-flex items-center gap-1 font-medium text-danger">
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    Burn-rate anomaly
                </span>
            )}
            {receipt && (
                <span className="inline-flex items-center gap-1 font-medium text-warning-strong">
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
            stack
            containerClassName="rounded-none border-0"
        >
            <TableHeader>
                <TableRow hoverable={false}>
                    <TableHead className="pl-4 sm:pl-5 lg:pl-7">
                        Request
                    </TableHead>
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
                            <TableCell
                                label="Request"
                                className="pl-4 sm:pl-5 lg:pl-7"
                            >
                                <button
                                    type="button"
                                    id={`fuel-row-${request.id}`}
                                    aria-current={selected ? 'true' : undefined}
                                    onClick={(event) => {
                                        event.stopPropagation();
                                        onSelect(request.id);
                                    }}
                                    className="block min-h-11 rounded-sm text-left focus-visible:ring-2 focus-visible:ring-brand-strong focus-visible:outline-hidden"
                                >
                                    <span className="block font-mono text-sm font-semibold text-ink">
                                        {request.reference}
                                    </span>
                                    <span className="block text-xs text-ink-soft tabular-nums">
                                        {formatFuelTime(
                                            request.created_at ??
                                                request.submitted_at,
                                        )}
                                    </span>
                                </button>
                            </TableCell>
                            <TableCell label="Unit" className="min-w-0">
                                <span className="block truncate text-sm text-ink">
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
                    className="flex items-start gap-4 border-b border-line px-4 py-3 sm:px-5 lg:px-7"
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

/** "1–25 of 102 requests" with previous and next, or "5 requests" on one page. */
export function FuelPager({
    page,
    shown,
    pending,
    onPage,
    children,
}: {
    page: PaginationMeta | undefined;
    shown: number;
    pending: boolean;
    onPage: (page: number) => void;
    children?: ReactNode;
}) {
    const plural = (count: number) =>
        `${count} request${count === 1 ? '' : 's'}`;
    const summary = page
        ? page.last_page > 1
            ? `${(page.current_page - 1) * page.per_page + 1}–${Math.min(page.current_page * page.per_page, page.total)} of ${page.total} requests`
            : plural(page.total)
        : plural(shown);

    return (
        <div className="flex min-h-row flex-wrap items-center justify-between gap-2 border-t border-line bg-surface px-4 py-2 text-xs text-ink-soft sm:px-5 lg:px-7">
            <span role="status" aria-live="polite">
                {summary}
                {children}
            </span>
            {page && page.last_page > 1 && (
                <nav
                    aria-label="Fuel request pages"
                    className="flex items-center gap-2"
                >
                    <Button
                        size="sm"
                        variant="secondary"
                        disabled={pending || page.current_page <= 1}
                        onClick={() => onPage(page.current_page - 1)}
                    >
                        Previous page
                    </Button>
                    <span className="tabular-nums">
                        Page {page.current_page} of {page.last_page}
                    </span>
                    <Button
                        size="sm"
                        variant="secondary"
                        disabled={
                            pending || page.current_page >= page.last_page
                        }
                        onClick={() => onPage(page.current_page + 1)}
                    >
                        Next page
                    </Button>
                </nav>
            )}
        </div>
    );
}
