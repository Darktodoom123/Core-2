import { Building2, FlaskConical, Inbox, Plus, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, EmptyState, Modal, SegmentedTabs } from '@/components/ui';
import {
    ClientIntakeForm,
    ServiceRequestIntakeForm,
} from '@/components/workspace/live-dispatch-intake';
import { useEscapeClose } from '@/hooks/use-escape-close';
import { formatDate } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    AssetViewModel,
    ClientViewModel,
    RentalDispatchHandoffViewModel,
    ServiceRequestViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';
import { RentalOrderDetail, ServiceOrderDetail } from './incoming-work-detail';
import type { IncomingFilter, IncomingWorkItem } from './incoming-work-helpers';
import { useIncomingQueue } from './use-incoming-queue';

const FILTERS: { value: IncomingFilter; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'service', label: 'Job orders' },
    { value: 'rental', label: 'Rentals' },
];

export function IncomingWork({
    clients,
    assets = [],
    serviceRequests,
    rentalHandoffs,
    capabilities,
    initialRequestId,
    onIncomingTotalChange,
    onCreateDirect,
}: {
    clients: ClientViewModel[];
    assets?: AssetViewModel[];
    serviceRequests: ServiceRequestViewModel[];
    rentalHandoffs: RentalDispatchHandoffViewModel[];
    capabilities: WorkspaceCapabilities;
    initialRequestId?: number | null;
    onIncomingTotalChange?: (total: number) => void;
    onCreateDirect?: () => void;
}) {
    // Workspace props reload after every create, which refreshes the queue.
    const refreshKey = useMemo(
        () => [serviceRequests, rentalHandoffs],
        [serviceRequests, rentalHandoffs],
    );
    const queue = useIncomingQueue({
        refreshKey,
        focusServiceRequestId: initialRequestId,
        onTotalChange: onIncomingTotalChange,
    });
    const [filter, setFilter] = useState<IncomingFilter>('all');
    const [selectedKey, setSelectedKey] = useState<string | null>(
        initialRequestId ? `service-${initialRequestId}` : null,
    );
    const [simulating, setSimulating] = useState(false);
    const [newClientOpen, setNewClientOpen] = useState(false);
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
    const visibleItems = items.filter(
        (item) => filter === 'all' || item.mode === filter,
    );
    const selected = items.find((item) => item.key === selectedKey) ?? null;
    const showDetail = selected !== null;

    useEffect(() => {
        if (showDetail) {
            detailRef.current?.focus({ preventScroll: true });

            if (window.innerWidth < 1024) {
                detailRef.current?.scrollIntoView({ block: 'start' });
            }
        }
    }, [showDetail, selectedKey]);

    const openItem = (key: string, trigger?: HTMLElement | null) => {
        lastTriggerRef.current =
            trigger ??
            (document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null);
        setSimulating(false);
        setSelectedKey(key);
    };

    const closeDetail = () => {
        setSimulating(false);
        setSelectedKey(null);
        const target = lastTriggerRef.current;
        lastTriggerRef.current = null;

        if (target?.isConnected) {
            window.requestAnimationFrame(() =>
                target.focus({ preventScroll: true }),
            );
        }
    };

    useEscapeClose(showDetail, closeDetail);

    const counts = {
        all: items.length,
        service: items.filter((item) => item.mode === 'service').length,
        rental: items.filter((item) => item.mode === 'rental').length,
    };

    return (
        <section
            id="incoming-work-panel"
            className="bg-canvas p-4 lg:p-6"
            aria-labelledby="incoming-work-heading"
        >
            <div className="mx-auto max-w-7xl">
                <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                    <div>
                        <h2
                            id="incoming-work-heading"
                            className="text-xl font-semibold tracking-tight text-ink"
                        >
                            Incoming work
                        </h2>
                        <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-soft">
                            Job orders and rentals sent from Core 1. Open one,
                            check it, then create its dispatch.
                        </p>
                        <p className="mt-1 max-w-2xl text-xs text-ink-soft">
                            Core 2 does not check whether an order repeats a
                            dispatch already on the schedule. Check before you
                            create one.
                        </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {capabilities.create_client && (
                            <Button
                                variant="secondary"
                                onClick={() => setNewClientOpen(true)}
                            >
                                <Building2
                                    className="h-4 w-4"
                                    aria-hidden="true"
                                />
                                New client
                            </Button>
                        )}
                        {capabilities.create_service_request && (
                            <Button
                                variant="secondary"
                                onClick={(event) => {
                                    lastTriggerRef.current =
                                        event.currentTarget;
                                    setSimulating(true);
                                }}
                            >
                                <FlaskConical
                                    className="h-4 w-4"
                                    aria-hidden="true"
                                />
                                Simulate Core 1 order
                            </Button>
                        )}
                        {capabilities.create_dispatch && onCreateDirect && (
                            <Button
                                id="create-direct-dispatch-trigger"
                                variant="secondary"
                                onClick={onCreateDirect}
                            >
                                <Plus className="h-4 w-4" aria-hidden="true" />
                                Create direct dispatch
                            </Button>
                        )}
                    </div>
                </header>

                <div
                    className={cn(
                        'mt-4 grid items-start gap-4',
                        showDetail && 'lg:grid-cols-[minmax(0,1fr)_25rem]',
                    )}
                >
                    <div
                        className={cn(
                            'min-w-0',
                            showDetail && 'hidden lg:block',
                        )}
                    >
                        <QueueList
                            items={visibleItems}
                            counts={counts}
                            filter={filter}
                            onFilter={setFilter}
                            selectedKey={selectedKey}
                            onOpen={openItem}
                            serviceById={serviceById}
                            rentalById={rentalById}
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
                                    onClick={() =>
                                        queue.setPage(queue.page - 1)
                                    }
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
                                    onClick={() =>
                                        queue.setPage(queue.page + 1)
                                    }
                                >
                                    Next
                                </Button>
                            </nav>
                        )}
                    </div>

                    <div
                        ref={detailRef}
                        tabIndex={-1}
                        className={cn(
                            'min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                            !showDetail && 'hidden',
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
                            />
                        ) : (
                            <EmptyState
                                icon={Inbox}
                                title="Select an order"
                                message="Pick a job order or rental on the left to see its details and create the dispatch."
                            />
                        )}
                    </div>
                </div>
            </div>

            {/* F10 · New client modal (520px) */}
            <Modal
                open={newClientOpen && capabilities.create_client}
                onClose={() => setNewClientOpen(false)}
                title="New client"
                description="Manual client record · reconciled when linked to Core 1"
                size="sm"
                closeOnBackdrop={false}
            >
                <ClientIntakeForm
                    inModal
                    onClose={() => setNewClientOpen(false)}
                />
            </Modal>

            {/* F11 · New service request / Simulate Core 1 order modal (520px) */}
            <Modal
                open={simulating && capabilities.create_service_request}
                onClose={() => setSimulating(false)}
                title="Simulate a Core 1 job order"
                description="Manual service request · reconciled when linked to Core 1"
                size="sm"
                closeOnBackdrop={false}
            >
                <div className="space-y-3">
                    <div className="flex items-center gap-2">
                        <span className="rounded-full bg-info-soft px-2.5 py-0.5 text-xs font-semibold text-info-strong">
                            Demo only
                        </span>
                        <span className="text-xs text-ink-soft">
                            A dispatch made from it copies the client, site,
                            notes and priority.
                        </span>
                    </div>
                    <ServiceRequestIntakeForm
                        clients={clients}
                        onClose={() => setSimulating(false)}
                        defaultReference={nextDemoReference()}
                        submitLabel="Send to Incoming work"
                        compact
                        equipment={assets.filter(isFleetEquipment)}
                    />
                </div>
            </Modal>
        </section>
    );
}

function QueueList({
    items,
    counts,
    filter,
    onFilter,
    selectedKey,
    onOpen,
    serviceById,
    rentalById,
    pending,
    error,
    onRetry,
    total,
}: {
    items: IncomingWorkItem[];
    counts: Record<IncomingFilter, number>;
    filter: IncomingFilter;
    onFilter: (filter: IncomingFilter) => void;
    selectedKey: string | null;
    onOpen: (key: string, trigger?: HTMLElement | null) => void;
    serviceById: Map<number, ServiceRequestViewModel>;
    rentalById: Map<number, RentalDispatchHandoffViewModel>;
    pending: boolean;
    error: string | null;
    onRetry: () => void;
    total: number;
}) {
    return (
        <div className="overflow-clip rounded-xl border border-line bg-surface shadow-(--shadow-card)">
            <div className="flex items-center justify-between gap-2 border-b border-line bg-surface px-4 py-3">
                <SegmentedTabs
                    label="Filter incoming work"
                    role="group"
                    size="sm"
                    value={filter}
                    onChange={onFilter}
                    items={FILTERS.map(({ value, label }) => ({
                        id: value,
                        label,
                        count: counts[value],
                    }))}
                />
                {pending && (
                    <span
                        className="inline-flex items-center gap-1 text-sm text-ink-soft"
                        role="status"
                    >
                        <RefreshCw
                            className="h-4 w-4 animate-spin"
                            aria-hidden="true"
                        />
                        <span className="sr-only">Loading orders</span>
                    </span>
                )}
            </div>

            {error && (
                <div
                    className="flex flex-wrap items-center justify-between gap-2 bg-warning-soft px-3 py-2 text-sm text-ink"
                    role="alert"
                >
                    {error}
                    <Button size="sm" onClick={onRetry}>
                        Try again
                    </Button>
                </div>
            )}

            {items.length === 0 ? (
                pending ? (
                    <div className="space-y-3 p-4" aria-hidden="true">
                        <div className="h-4 w-2/3 animate-pulse rounded bg-surface-subtle" />
                        <div className="h-4 w-1/2 animate-pulse rounded bg-surface-subtle" />
                    </div>
                ) : (
                    <EmptyState
                        compact
                        icon={Inbox}
                        title={total === 0 ? 'Nothing waiting' : 'None here'}
                        message={
                            total === 0
                                ? 'New job orders and rentals from Core 1 will appear here.'
                                : 'No orders match this filter.'
                        }
                    />
                )
            ) : (
                <ul
                    aria-label="Incoming work queue"
                    className="divide-y divide-line"
                >
                    {items.map((item) => {
                        const service =
                            item.mode === 'service'
                                ? serviceById.get(item.sourceId)
                                : undefined;
                        const rental =
                            item.mode === 'rental'
                                ? rentalById.get(item.sourceId)
                                : undefined;
                        const date =
                            service?.scheduled_date ??
                            rental?.start_date ??
                            null;
                        const priority = service?.priority.value;
                        const isSelected = selectedKey === item.key;

                        return (
                            <li key={item.key}>
                                <button
                                    type="button"
                                    aria-current={
                                        isSelected ? 'true' : undefined
                                    }
                                    onClick={(event) =>
                                        onOpen(item.key, event.currentTarget)
                                    }
                                    className={cn(
                                        'w-full border-l-[3px] px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus-ring',
                                        isSelected
                                            ? 'border-l-brand bg-brand-soft'
                                            : 'border-transparent hover:bg-canvas',
                                    )}
                                >
                                    <span className="flex items-center justify-between gap-2">
                                        <span className="font-mono text-sm font-semibold text-ink">
                                            {item.reference}
                                        </span>
                                        <span className="text-sm text-ink-soft">
                                            {formatDate(date, 'No date')}
                                        </span>
                                    </span>
                                    <span className="mt-1 block truncate text-sm font-medium text-ink">
                                        {item.client}
                                    </span>
                                    <span className="mt-0.5 block truncate text-sm text-ink-soft">
                                        {item.detail}
                                    </span>
                                    <span className="mt-2 flex flex-wrap gap-1.5">
                                        <span className="rounded-md bg-surface-subtle px-2 py-0.5 text-xs font-medium text-ink">
                                            {item.mode === 'service'
                                                ? 'Job order'
                                                : 'Rental'}
                                        </span>
                                        {priority && priority !== 'routine' && (
                                            <span
                                                className={cn(
                                                    'rounded-md px-2 py-0.5 text-xs font-semibold',
                                                    priority === 'emergency'
                                                        ? 'bg-danger-soft text-danger-strong'
                                                        : 'bg-warning-soft text-warning-strong',
                                                )}
                                            >
                                                {service?.priority.label}
                                            </span>
                                        )}
                                    </span>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}

function SelectedDetail({
    item,
    serviceById,
    rentalById,
    capabilities,
    onBack,
}: {
    item: IncomingWorkItem;
    serviceById: Map<number, ServiceRequestViewModel>;
    rentalById: Map<number, RentalDispatchHandoffViewModel>;
    capabilities: WorkspaceCapabilities;
    onBack: () => void;
}) {
    if (item.mode === 'service') {
        const request = serviceById.get(item.sourceId);

        return request ? (
            <ServiceOrderDetail
                request={request}
                canConvert={capabilities.convert_service_request}
                onBack={onBack}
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

/** Tower and mobile cranes, heavy equipment and trucks: all go out with an operator. */
const OPERATED_KINDS = [
    'tower_crane',
    'crane',
    'mobile_crane',
    'equipment',
    'truck',
    'vehicle',
];

function isFleetEquipment(asset: AssetViewModel): boolean {
    return OPERATED_KINDS.includes(asset.kind);
}

function nextDemoReference(): string {
    const year = new Date().getFullYear();
    const serial = String(Date.now() % 10_000).padStart(4, '0');

    return `JO-${year}-D${serial}`;
}
