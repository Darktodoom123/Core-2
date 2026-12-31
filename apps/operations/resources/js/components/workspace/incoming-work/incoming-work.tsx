import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, EmptyState } from '@/components/ui';
import { useEscapeClose } from '@/hooks/use-escape-close';
import { useKeptDraft } from '@/hooks/use-kept-draft';
import { cn } from '@/lib/utils';
import type {
    AssetViewModel,
    ClientViewModel,
    RentalDispatchHandoffViewModel,
    ServiceRequestViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';
import { RentalOrderDetail, ServiceOrderDetail } from './incoming-work-detail';
import { requestedDay, UNFINISHED_ORDER_KEY } from './incoming-work-helpers';
import type { IncomingFilter, IncomingWorkItem } from './incoming-work-helpers';
import { IncomingWorkTable } from './incoming-work-table';
import type { IncomingRow } from './incoming-work-table';
import { useIncomingQueue } from './use-incoming-queue';

/**
 * v3 M03 Incoming: Core 1 job orders and delivery rentals in a priority-grouped
 * table, with the selected order read-only in the docked panel. The Dispatch
 * tabs and the shell header ("New dispatch") sit above it.
 */
export function IncomingWork({
    serviceRequests,
    rentalHandoffs,
    capabilities,
    initialRequestId,
    onIncomingTotalChange,
}: {
    clients: ClientViewModel[];
    assets?: AssetViewModel[];
    serviceRequests: ServiceRequestViewModel[];
    rentalHandoffs: RentalDispatchHandoffViewModel[];
    capabilities: WorkspaceCapabilities;
    initialRequestId?: number | null;
    onIncomingTotalChange?: (total: number) => void;
}) {
    // Workspace props reload after every create, which refreshes the queue.
    const refreshKey = useMemo(
        () => [serviceRequests, rentalHandoffs],
        [serviceRequests, rentalHandoffs],
    );
    const [filter, setFilter] = useState<IncomingFilter>('all');
    const [query, setQuery] = useState('');
    const [includeDispatched, setIncludeDispatched] = useState(false);
    // An order left with changed times opens again on return.
    const [unfinishedId, keepUnfinishedId] = useKeptDraft<number | null>(
        UNFINISHED_ORDER_KEY,
        null,
    );
    const [openFirstId] = useState(initialRequestId ?? unfinishedId);
    const queue = useIncomingQueue({
        refreshKey,
        focusServiceRequestId: initialRequestId ?? openFirstId,
        type: filter,
        search: query,
        includeDispatched,
        onTotalChange: onIncomingTotalChange,
    });
    const [selectedKey, setSelectedKey] = useState<string | null>(
        openFirstId ? `service-${openFirstId}` : null,
    );
    const detailRef = useRef<HTMLDivElement>(null);
    const lastTriggerRef = useRef<HTMLElement | null>(null);

    const serviceById = new Map(
        (queue.result?.service_requests ?? []).map((request) => [
            request.id,
            request,
        ]),
    );
    const rentalById = new Map(
        (queue.result?.rental_handoffs ?? []).map((handoff) => [
            handoff.id,
            handoff,
        ]),
    );
    const items = sortByUrgency(
        queue.result?.items ?? [],
        serviceById,
        rentalById,
    );
    const needle = query.trim().toLowerCase();
    const rows = items
        .filter((item) => filter === 'all' || item.mode === filter)
        .map((item) => toRow(item, serviceById, rentalById))
        .filter(
            (row) =>
                needle === '' ||
                [row.item.reference, row.item.client, row.title].some((value) =>
                    value.toLowerCase().includes(needle),
                ),
        );
    const selected = items.find((item) => item.key === selectedKey) ?? null;
    const showDetail = selected !== null;
    const hasItems = items.length > 0;

    useEffect(() => {
        if (showDetail) {
            detailRef.current?.focus({ preventScroll: true });

            if (window.innerWidth < 1280) {
                detailRef.current?.scrollIntoView?.({ block: 'start' });
            }
        }
    }, [showDetail, selectedKey]);

    const openItem = (key: string, trigger?: HTMLElement | null) => {
        lastTriggerRef.current =
            trigger ??
            (document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null);
        keepUnfinishedId(null);
        setSelectedKey(key);
    };

    const closeDetail = () => {
        setSelectedKey(null);
        keepUnfinishedId(null);
        const target = lastTriggerRef.current;
        lastTriggerRef.current = null;

        if (target?.isConnected) {
            window.requestAnimationFrame(() =>
                target.focus({ preventScroll: true }),
            );
        }
    };

    useEscapeClose(showDetail, closeDetail);

    const serverCounts = queue.result?.counts;
    const counts = serverCounts
        ? {
              all: serverCounts.total,
              service: serverCounts.service,
              rental: serverCounts.rental,
          }
        : {
              all: items.length,
              service: items.filter((item) => item.mode === 'service').length,
              rental: items.filter((item) => item.mode === 'rental').length,
          };

    return (
        <section
            id="incoming-work-panel"
            tabIndex={-1}
            className="min-w-0 outline-hidden"
            aria-labelledby="incoming-work-heading"
        >
            <h2 id="incoming-work-heading" className="sr-only">
                Incoming work
            </h2>
            <div
                className={cn(
                    'grid items-start gap-4',
                    hasItems && 'xl:grid-cols-[minmax(0,1fr)_25rem]',
                )}
            >
                <div className={cn('min-w-0', showDetail && 'hidden xl:block')}>
                    <IncomingWorkTable
                        rows={rows}
                        counts={counts}
                        filter={filter}
                        onFilter={setFilter}
                        query={query}
                        onQuery={setQuery}
                        includeDispatched={includeDispatched}
                        onIncludeDispatchedChange={setIncludeDispatched}
                        selectedKey={selectedKey}
                        onOpen={openItem}
                        pending={queue.pending}
                        error={queue.error}
                        onRetry={queue.retry}
                        total={queue.result?.total ?? 0}
                    />
                    {queue.result && queue.result.last_page > 1 && (
                        <nav
                            aria-label="Incoming work pages"
                            className="mt-3 flex items-center justify-between gap-2"
                        >
                            <Button
                                size="sm"
                                disabled={queue.pending || queue.page <= 1}
                                onClick={() => queue.setPage(queue.page - 1)}
                            >
                                Previous
                            </Button>
                            <span className="text-sm text-ink-soft">
                                Page {queue.result.current_page} of{' '}
                                {queue.result.last_page}
                            </span>
                            <Button
                                size="sm"
                                disabled={
                                    queue.pending ||
                                    queue.page >= queue.result.last_page
                                }
                                onClick={() => queue.setPage(queue.page + 1)}
                            >
                                Next
                            </Button>
                        </nav>
                    )}
                </div>

                {hasItems && (
                    <div
                        ref={detailRef}
                        tabIndex={-1}
                        className={cn(
                            'min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                            !showDetail && 'hidden xl:block',
                        )}
                    >
                        {selected ? (
                            <SelectedDetail
                                key={selected.key}
                                item={selected}
                                serviceById={serviceById}
                                rentalById={rentalById}
                                capabilities={capabilities}
                                onBack={closeDetail}
                                onUnfinished={keepUnfinishedId}
                            />
                        ) : (
                            <aside
                                aria-label="Incoming order details"
                                className="detail-panel-docked flex flex-col items-center justify-center rounded-xl border border-line bg-surface px-10 py-16 text-center"
                            >
                                <p className="text-base font-bold text-ink">
                                    Select an order
                                </p>
                                <p className="mt-2 text-[13px] text-ink-soft">
                                    Pick a job order or rental to check its Core
                                    1 details and create the dispatch.
                                </p>
                            </aside>
                        )}
                    </div>
                )}
            </div>
        </section>
    );
}

function toRow(
    item: IncomingWorkItem,
    serviceById: Map<number, ServiceRequestViewModel>,
    rentalById: Map<number, RentalDispatchHandoffViewModel>,
): IncomingRow {
    if (item.mode === 'service') {
        const request = serviceById.get(item.sourceId);
        const value = request?.priority.value ?? 'routine';

        return {
            item,
            title: request?.project_name ?? item.detail,
            priority: value,
            priorityLabel: request?.priority.label ?? 'Routine',
            requested: requestedDay(request?.scheduled_date ?? null),
        };
    }

    const handoff = rentalById.get(item.sourceId);

    return {
        item,
        title: handoff
            ? `Deliver rental equipment to ${handoff.client.company_name}`
            : item.detail,
        priority: 'routine',
        priorityLabel: 'Routine',
        requested: requestedDay(handoff?.start_date ?? null),
    };
}

function SelectedDetail({
    item,
    serviceById,
    rentalById,
    capabilities,
    onBack,
    onUnfinished,
}: {
    item: IncomingWorkItem;
    serviceById: Map<number, ServiceRequestViewModel>;
    rentalById: Map<number, RentalDispatchHandoffViewModel>;
    capabilities: WorkspaceCapabilities;
    onBack: () => void;
    onUnfinished: (requestId: number | null) => void;
}) {
    if (item.mode === 'service') {
        const request = serviceById.get(item.sourceId);

        return request ? (
            <ServiceOrderDetail
                request={request}
                canConvert={capabilities.convert_service_request}
                onBack={onBack}
                onUnfinished={onUnfinished}
            />
        ) : (
            <MissingOrder onBack={onBack} />
        );
    }

    const handoff = rentalById.get(item.sourceId);

    return handoff ? (
        <RentalOrderDetail
            handoff={handoff}
            canConvert={capabilities.create_rental_dispatch}
            onBack={onBack}
        />
    ) : (
        <MissingOrder onBack={onBack} />
    );
}

function MissingOrder({ onBack }: { onBack: () => void }) {
    return (
        <EmptyState
            title="This order is no longer waiting"
            message="It may already have a dispatch. Pick another order from the list."
            primaryAction={<Button onClick={onBack}>Back to list</Button>}
        />
    );
}

const PRIORITY_RANK: Record<string, number> = {
    emergency: 0,
    priority: 1,
    routine: 2,
};

/** Emergencies first, then the soonest requested date. */
function sortByUrgency(
    items: IncomingWorkItem[],
    serviceById: Map<number, ServiceRequestViewModel>,
    rentalById: Map<number, RentalDispatchHandoffViewModel>,
): IncomingWorkItem[] {
    const rankOf = (item: IncomingWorkItem) => {
        const service =
            item.mode === 'service'
                ? serviceById.get(item.sourceId)
                : undefined;
        const rental =
            item.mode === 'rental' ? rentalById.get(item.sourceId) : undefined;
        const date = service?.scheduled_date ?? rental?.start_date ?? null;

        return {
            priority: PRIORITY_RANK[service?.priority.value ?? 'routine'] ?? 2,
            time: date ? new Date(date).getTime() : Number.POSITIVE_INFINITY,
        };
    };

    return [...items].sort((left, right) => {
        const a = rankOf(left);
        const b = rankOf(right);

        return a.priority - b.priority || a.time - b.time;
    });
}
