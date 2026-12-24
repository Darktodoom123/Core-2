import { useForm, router } from '@inertiajs/react';
import { CalendarDays, CheckCircle2, Package, Plus, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
    Button,
    DataPair,
    DateTimePicker,
    EmptyState,
    Modal,
    Panel,
} from '@/components/ui';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { DirectDispatchView } from '@/components/workspace/direct-dispatch/direct-dispatch-view';
import {
    addHours,
    isIncomingQueuePage,
    toLocalDateTime,
} from '@/components/workspace/incoming-work/incoming-work-helpers';
import type {
    IncomingQueuePage,
    IncomingWorkItem,
} from '@/components/workspace/incoming-work/incoming-work-helpers';
import { localDateTimeToIso } from '@/lib/date-utils';
import { humanize } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    ClientViewModel,
    RentalDispatchHandoffViewModel,
    ServiceRequestViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

export type IntakeMode = 'manual' | 'service' | 'rental' | null;

export function LiveDispatchIntake({
    clients,
    serviceRequests,
    rentalHandoffs = [],
    capabilities,
    initialRequestId,
    initialMode = null,
    showQueueWhenEmpty = false,
    incomingTotal,
    onIncomingTotalChange,
    onClose,
    onBackToQueue,
    onDirtyChange,
}: {
    clients: ClientViewModel[];
    serviceRequests: ServiceRequestViewModel[];
    rentalHandoffs?: RentalDispatchHandoffViewModel[];
    capabilities: WorkspaceCapabilities;
    initialRequestId?: number | null;
    initialMode?: IntakeMode;
    showQueueWhenEmpty?: boolean;
    incomingTotal?: number;
    onIncomingTotalChange?: (total: number) => void;
    onClose?: () => void;
    onBackToQueue?: () => void;
    onDirtyChange?: (isDirty: boolean) => void;
}) {
    const canCreateManual = capabilities.create_dispatch;
    const canReviewService = capabilities.convert_service_request;
    const canReviewRental = capabilities.create_rental_dispatch;

    const [queuePage, setQueuePage] = useState(1);
    const [queueRetry, setQueueRetry] = useState(0);
    const [queueResult, setQueueResult] = useState<IncomingQueuePage | null>(
        null,
    );
    const [queuePending, setQueuePending] = useState(false);
    const [queueError, setQueueError] = useState<string | null>(null);
    const lastLoadedQueuePage = useRef<number | null>(null);

    useEffect(() => {
        if (!showQueueWhenEmpty) {
            return;
        }

        const controller = new AbortController();
        const loadIncomingPage = async () => {
            setQueuePending(true);
            setQueueError(null);

            try {
                const params = new URLSearchParams({
                    page: String(queuePage),
                });

                if (initialRequestId) {
                    params.set(
                        'focus_service_request_id',
                        String(initialRequestId),
                    );
                }

                const response = await fetch(
                    `/operations/dispatch-desk/incoming?${params}`,
                    {
                        credentials: 'same-origin',
                        headers: { Accept: 'application/json' },
                        signal: controller.signal,
                    },
                );

                if (!response.ok) {
                    throw new Error('Incoming queue failed');
                }

                const page: unknown = await response.json();

                if (!isIncomingQueuePage(page)) {
                    throw new Error('Incoming queue response was invalid');
                }

                if (!controller.signal.aborted) {
                    lastLoadedQueuePage.current = page.current_page;
                    setQueueResult(page);
                    onIncomingTotalChange?.(page.total);

                    if (page.current_page !== queuePage) {
                        setQueuePage(page.current_page);
                    }
                }
            } catch {
                if (!controller.signal.aborted) {
                    setQueueError(
                        lastLoadedQueuePage.current === queuePage
                            ? "Couldn't refresh the list. You're seeing the last loaded page, which may be out of date."
                            : "This page couldn't load. Try again, or go back to the last page.",
                    );
                }
            } finally {
                if (!controller.signal.aborted) {
                    setQueuePending(false);
                }
            }
        };

        void loadIncomingPage();

        return () => controller.abort();
    }, [
        incomingTotal,
        initialRequestId,
        onIncomingTotalChange,
        queuePage,
        queueRetry,
        rentalHandoffs,
        serviceRequests,
        showQueueWhenEmpty,
    ]);

    const currentQueuePage =
        queueResult?.current_page === queuePage ? queueResult : null;
    const sourceDataPending =
        showQueueWhenEmpty && queueResult !== null && !currentQueuePage;
    const queueLastPage =
        queueResult?.last_page ??
        Math.max(1, Math.ceil((incomingTotal ?? 0) / 25));
    const visibleServiceRequests = currentQueuePage
        ? currentQueuePage.service_requests
        : sourceDataPending
          ? []
          : serviceRequests;
    const visibleRentalHandoffs = currentQueuePage
        ? currentQueuePage.rental_handoffs
        : sourceDataPending
          ? []
          : rentalHandoffs;

    const fallbackIncomingItems = useMemo<IncomingWorkItem[]>(() => {
        const services = canReviewService
            ? serviceRequests
                  .filter((request) => request.dispatch_jobs_count === 0)
                  .map((request) => ({
                      key: `service-${request.id}`,
                      mode: 'service' as const,
                      sourceLabel: 'Service request',
                      reference: request.reference,
                      client: request.client.company_name,
                      detail:
                          request.project_name ||
                          request.service_type ||
                          request.location ||
                          'Service demand awaiting dispatch',
                      status: request.status.label,
                      sourceId: request.id,
                  }))
            : [];
        const rentals = canReviewRental
            ? rentalHandoffs
                  .filter((handoff) => !handoff.dispatch_job_id)
                  .map((handoff) => ({
                      key: `rental-${handoff.id}`,
                      mode: 'rental' as const,
                      sourceLabel: 'Rental delivery',
                      reference: handoff.reference,
                      client: handoff.client.company_name,
                      detail:
                          handoff.location || 'Delivery location needs review',
                      status: handoff.status.label,
                      sourceId: handoff.id,
                      hasEvidence: handoff.has_evidence,
                      evidenceSignee: handoff.evidence_signee,
                  }))
            : [];

        return [...services, ...rentals];
    }, [canReviewRental, canReviewService, rentalHandoffs, serviceRequests]);

    const incomingItems = currentQueuePage
        ? currentQueuePage.items
        : sourceDataPending
          ? []
          : fallbackIncomingItems;
    const incomingTotalCount =
        queueResult?.total ?? incomingTotal ?? fallbackIncomingItems.length;

    const [mode, setMode] = useState<IntakeMode>(() => {
        if (initialRequestId) {
            return 'service';
        }

        if (initialMode) {
            return initialMode;
        }

        return incomingItems.length > 0 || showQueueWhenEmpty ? null : 'manual';
    });
    const [selectedItemKey, setSelectedItemKey] = useState<string | null>(
        initialRequestId ? `service-${initialRequestId}` : null,
    );

    const selectedServiceRequestId = useMemo(() => {
        if (selectedItemKey?.startsWith('service-')) {
            const parsed = Number(selectedItemKey.slice(8));

            return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
        }

        return initialRequestId ?? null;
    }, [initialRequestId, selectedItemKey]);

    const changeQueuePage = (page: number) => {
        setSelectedItemKey(null);
        setQueuePage(Math.max(1, Math.min(queueLastPage, page)));
    };

    const closeWorkflow = () => {
        setMode(null);
        setSelectedItemKey(null);
    };

    if (mode === 'manual' && canCreateManual) {
        return (
            <section
                className="direct-dispatch-view"
                aria-labelledby="direct-dispatch-title"
            >
                <div className="min-w-0">
                    <DirectDispatchView
                        clients={clients}
                        onBack={() => {
                            onDirtyChange?.(false);

                            if (onBackToQueue) {
                                onBackToQueue();
                            } else if (
                                incomingItems.length > 0 ||
                                showQueueWhenEmpty
                            ) {
                                setMode(null);
                            } else {
                                onClose?.();
                            }
                        }}
                        onClose={() => {
                            onDirtyChange?.(false);
                            onClose?.();
                        }}
                        onDirtyChange={onDirtyChange}
                        onExitFocus={(reason) => {
                            window.requestAnimationFrame(() => {
                                document
                                    .getElementById(
                                        reason === 'back' &&
                                            (onBackToQueue !== undefined ||
                                                incomingItems.length > 0 ||
                                                showQueueWhenEmpty)
                                            ? 'create-direct-dispatch-trigger'
                                            : 'new-dispatch-trigger',
                                    )
                                    ?.focus();
                            });
                        }}
                    />
                </div>
            </section>
        );
    }

    return (
        <section
            className="border-b border-line bg-surface px-4 py-5 md:px-6"
            aria-labelledby="dispatch-intake-title"
        >
            <div className="workspace-width-contained mx-auto max-w-7xl">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                        <h2
                            id="dispatch-intake-title"
                            className="text-lg font-semibold tracking-tight text-ink"
                        >
                            New dispatch
                        </h2>
                        <p className="mt-1 max-w-3xl text-sm leading-6 text-ink-soft">
                            Turn a customer order from Core 1 into a dispatch,
                            or create one directly for other work.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {onClose && (
                            <Button
                                size="md"
                                variant="quiet"
                                onClick={onClose}
                                aria-label="Close intake"
                            >
                                <X className="h-4 w-4" aria-hidden="true" />
                            </Button>
                        )}
                    </div>
                </div>

                <div
                    className="mt-5 rounded-xl border border-line bg-surface-subtle p-4"
                    aria-live="polite"
                >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                            <p className="text-xs font-semibold tracking-wide text-ink-soft uppercase">
                                From Core 1
                            </p>
                            <h3 className="mt-1 text-base font-semibold text-ink">
                                Incoming work queue
                            </h3>
                            <p className="mt-1 max-w-2xl text-sm text-ink-soft">
                                Open an order to check the site details, then
                                assign a crane and crew.
                            </p>
                        </div>
                        <span className="inline-flex w-fit items-center rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-ink">
                            {incomingTotalCount > 0
                                ? `${incomingTotalCount} waiting`
                                : 'Nothing waiting'}
                        </span>
                    </div>

                    {queuePending && (
                        <p
                            className="mt-2 text-xs text-info-strong"
                            role="status"
                        >
                            Loading orders…
                        </p>
                    )}
                    {queueError && (
                        <div
                            className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm text-ink"
                            role="alert"
                        >
                            <span>{queueError}</span>
                            <Button
                                size="sm"
                                variant="secondary"
                                onClick={() =>
                                    setQueueRetry((value) => value + 1)
                                }
                            >
                                Try again
                            </Button>
                            {sourceDataPending && queueResult && (
                                <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() =>
                                        setQueuePage(queueResult.current_page)
                                    }
                                >
                                    Back to page {queueResult.current_page}
                                </Button>
                            )}
                        </div>
                    )}

                    <div
                        className="mt-4 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface"
                        role={incomingItems.length > 0 ? 'list' : 'region'}
                        aria-label="Incoming work queue"
                    >
                        {incomingItems.length > 0 ? (
                            incomingItems.map((item) => (
                                <IncomingWorkRow
                                    key={item.key}
                                    item={item}
                                    selected={selectedItemKey === item.key}
                                    onClick={() => {
                                        setSelectedItemKey(item.key);
                                        setMode(item.mode);
                                    }}
                                />
                            ))
                        ) : queuePending || sourceDataPending ? (
                            <div className="space-y-3 p-5" role="status">
                                <div className="h-4 w-2/3 animate-pulse rounded bg-surface-subtle" />
                                <div className="h-4 w-1/2 animate-pulse rounded bg-surface-subtle" />
                                <p className="text-xs text-ink-soft">
                                    Loading page {queuePage} of {queueLastPage}…
                                </p>
                            </div>
                        ) : incomingTotalCount === 0 ? (
                            <div className="p-6 text-center">
                                <Package className="mx-auto h-8 w-8 text-ink-soft" />
                                <h4 className="mt-2 text-sm font-semibold text-ink">
                                    No orders waiting
                                </h4>
                                <p className="mt-1 text-xs text-ink-soft">
                                    New customer orders from Core 1 appear here.
                                    For other work, use Create direct dispatch
                                    below.
                                </p>
                            </div>
                        ) : queueError ? (
                            <div className="p-6 text-center text-sm text-ink-soft">
                                This page is unavailable until the list
                                refreshes.
                            </div>
                        ) : (
                            <div className="p-6 text-center text-sm text-ink-soft">
                                Nothing came back for this page. Try again.
                            </div>
                        )}
                    </div>
                    {currentQueuePage && (
                        <p className="mt-2 text-xs text-ink-soft">
                            {queueError
                                ? 'Showing the last loaded page. It may be out of date.'
                                : `Showing ${incomingItems.length} of ${currentQueuePage.total} orders`}
                        </p>
                    )}
                    {currentQueuePage && currentQueuePage.last_page > 1 && (
                        <nav
                            className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3"
                            aria-label="Incoming handoff pages"
                        >
                            <Button
                                size="sm"
                                variant="secondary"
                                disabled={queuePending || queuePage <= 1}
                                onClick={() => changeQueuePage(queuePage - 1)}
                            >
                                Previous page
                            </Button>
                            <span className="text-xs text-ink-soft">
                                Page {currentQueuePage.current_page} of{' '}
                                {currentQueuePage.last_page} ·{' '}
                                {currentQueuePage.total} orders
                            </span>
                            <Button
                                size="sm"
                                variant="secondary"
                                disabled={
                                    queuePending ||
                                    queuePage >= currentQueuePage.last_page
                                }
                                onClick={() => changeQueuePage(queuePage + 1)}
                            >
                                Next page
                            </Button>
                        </nav>
                    )}
                </div>

                <div className="mt-4 flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <p className="text-xs font-semibold tracking-wide text-ink-soft uppercase">
                            Other work
                        </p>
                        <p className="mt-1 text-sm text-ink-soft">
                            For jobs that did not come through Core 1, such as
                            phone-in or internal work.
                        </p>
                    </div>
                    {canCreateManual && (
                        <Button
                            id="create-direct-dispatch-trigger"
                            variant={
                                incomingTotalCount > 0 ? 'secondary' : 'primary'
                            }
                            onClick={() => {
                                setSelectedItemKey(null);
                                setMode('manual');
                            }}
                        >
                            <Plus className="mr-2 h-4 w-4" />
                            Create direct dispatch
                        </Button>
                    )}
                </div>

                {mode === 'service' && canReviewService && (
                    <ServiceIntakeSection
                        serviceRequests={visibleServiceRequests}
                        initialRequestId={selectedServiceRequestId}
                        onClose={closeWorkflow}
                    />
                )}

                {mode === 'rental' && canReviewRental && (
                    <RentalIntakeSection
                        rentalHandoffs={visibleRentalHandoffs}
                        capabilities={capabilities}
                        focusedHandoffId={
                            selectedItemKey?.startsWith('rental-')
                                ? Number(selectedItemKey.slice(7))
                                : null
                        }
                        onShowAll={() => setSelectedItemKey(null)}
                        onClose={closeWorkflow}
                    />
                )}
            </div>
        </section>
    );
}

function IncomingWorkRow({
    item,
    selected,
    onClick,
}: {
    item: IncomingWorkItem;
    selected: boolean;
    onClick: () => void;
}) {
    return (
        <div role="listitem">
            <button
                type="button"
                aria-pressed={selected}
                aria-label={`Review ${item.sourceLabel}: ${item.reference}`}
                onClick={onClick}
                className={cn(
                    'flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:outline-hidden',
                    selected
                        ? 'bg-brand-soft/60'
                        : 'bg-surface hover:bg-surface-subtle',
                )}
            >
                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                        <span className="text-xs font-semibold tracking-wide text-ink-soft uppercase">
                            {item.sourceLabel}
                        </span>
                        <span className="font-mono text-xs font-semibold text-brand-strong">
                            {item.reference}
                        </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-ink-soft">
                        <span className="font-medium text-ink">
                            {item.client}
                        </span>{' '}
                        · {item.detail}
                    </p>
                </div>
                <div className="flex shrink-0 items-center gap-2.5">
                    {item.hasEvidence && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-subtle px-2 py-0.5 text-[10px] font-semibold text-success-strong">
                            <CheckCircle2
                                className="size-3"
                                aria-hidden="true"
                            />
                            Evidence recorded
                        </span>
                    )}
                    <span className="rounded-md border border-line bg-surface-subtle px-2 py-0.5 text-xs font-medium text-ink-soft">
                        {item.status}
                    </span>
                    <span className="text-xs font-semibold text-brand-strong">
                        {selected ? 'Opened' : 'Review'}
                    </span>
                </div>
            </button>
        </div>
    );
}

function ServiceIntakeSection({
    serviceRequests,
    initialRequestId,
    onClose,
}: {
    serviceRequests: ServiceRequestViewModel[];
    initialRequestId?: number | null;
    onClose: () => void;
}) {
    return (
        <Panel className="mt-4 p-4 md:p-6">
            <div className="flex flex-col gap-3 border-b border-line pb-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand-strong">
                            Service request
                        </span>
                    </div>
                    <h3 className="mt-2 text-lg font-semibold text-ink">
                        Create dispatch ({serviceRequests.length})
                    </h3>
                    <p className="mt-1 max-w-3xl text-sm leading-6 text-ink-soft">
                        Turn a Core 1 service request into a draft dispatch.
                        Work done in stages can have more than one dispatch from
                        the same request.
                    </p>
                </div>
                <Button
                    size="icon"
                    variant="quiet"
                    onClick={onClose}
                    aria-label="Close service intake"
                >
                    <X className="h-4 w-4" aria-hidden="true" />
                </Button>
            </div>

            <DispatchConversion
                serviceRequests={serviceRequests}
                initialRequestId={initialRequestId}
            />
        </Panel>
    );
}

function DispatchConversion({
    serviceRequests,
    initialRequestId,
}: {
    serviceRequests: ServiceRequestViewModel[];
    initialRequestId?: number | null;
}) {
    const form = useForm({
        service_request_id: '',
        scheduled_start: '',
        scheduled_end: '',
    });
    const { setData } = form;

    const chooseRequest = (id: string) => {
        const request = serviceRequests.find(
            (candidate) => String(candidate.id) === id,
        );
        const start = toLocalDateTime(request?.scheduled_date ?? null);

        setData((prev) => ({
            ...prev,
            service_request_id: id,
            scheduled_start: start,
            scheduled_end: addHours(start, 4),
        }));
    };

    useEffect(() => {
        if (
            initialRequestId &&
            serviceRequests.some((r) => r.id === initialRequestId)
        ) {
            const request = serviceRequests.find(
                (candidate) => candidate.id === initialRequestId,
            );

            if (request) {
                const start = toLocalDateTime(request.scheduled_date ?? null);
                setData((prev) => ({
                    ...prev,
                    service_request_id: String(initialRequestId),
                    scheduled_start: start,
                    scheduled_end: addHours(start, 4),
                }));
            }
        }
    }, [initialRequestId, serviceRequests, setData]);

    const selectedRequest =
        serviceRequests.find(
            (r) => String(r.id) === form.data.service_request_id,
        ) ?? null;

    const complete = [
        form.data.service_request_id,
        form.data.scheduled_start,
        form.data.scheduled_end,
    ].every((value) => value.trim() !== '');

    const submit = (event: FormEvent) => {
        event.preventDefault();
        form.transform((data) => ({
            ...data,
            scheduled_start: localDateTimeToIso(data.scheduled_start),
            scheduled_end: localDateTimeToIso(data.scheduled_end),
        }));
        form.post('/operations/dispatch-jobs', {
            preserveScroll: true,
        });
    };

    return (
        <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(22rem,0.9fr)]">
            <div className="rounded-lg border border-line bg-surface p-4">
                <div>
                    <h4 className="font-semibold text-ink">
                        Create a draft dispatch
                    </h4>
                    <p className="mt-1 text-sm text-ink-soft">
                        The request details are copied into the draft. Next,
                        assign the crane and crew on the dispatch page.
                    </p>
                </div>

                {selectedRequest ? (
                    <div className="mt-4 rounded-lg border border-line bg-surface-subtle p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-bold text-ink">
                                {selectedRequest.project_name}
                            </span>
                            <div className="flex gap-1.5">
                                <CanonicalStatusBadge
                                    status={selectedRequest.priority}
                                />
                                <CanonicalStatusBadge
                                    status={selectedRequest.status}
                                />
                            </div>
                        </div>
                        <dl className="mt-3 divide-y divide-line text-xs">
                            <DataPair
                                label="Client"
                                value={selectedRequest.client.company_name}
                            />
                            <DataPair
                                label="Service type"
                                value={selectedRequest.service_type}
                            />
                            <DataPair
                                label="Site location"
                                value={selectedRequest.location}
                            />
                            <DataPair
                                label="Dispatches already created"
                                value={String(
                                    selectedRequest.dispatch_jobs_count,
                                )}
                            />
                        </dl>
                        {selectedRequest.requirements.length > 0 && (
                            <div className="mt-3 border-t border-line pt-2">
                                <p className="text-[11px] font-semibold text-ink-soft uppercase">
                                    Requirements
                                </p>
                                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-ink-soft">
                                    {selectedRequest.requirements.map(
                                        (r, i) => (
                                            <li key={i}>{r}</li>
                                        ),
                                    )}
                                </ul>
                            </div>
                        )}
                    </div>
                ) : (
                    <p className="mt-4 rounded-lg bg-surface-subtle p-3 text-xs text-ink-soft">
                        Choose a service request to see its details here.
                    </p>
                )}
            </div>

            {serviceRequests.length === 0 ? (
                <EmptyState
                    compact
                    icon={CalendarDays}
                    title="No requests waiting"
                    message="Save a service request first, then create its dispatch here."
                />
            ) : (
                <form
                    className="grid gap-4 rounded-lg border border-line bg-surface p-4 sm:grid-cols-2"
                    onSubmit={submit}
                    noValidate
                >
                    <SelectField
                        id="conversion-request"
                        label="Service request"
                        value={form.data.service_request_id}
                        error={form.errors.service_request_id}
                        onChange={chooseRequest}
                        className="sm:col-span-2"
                        required
                    >
                        <option value="">Select a service request</option>
                        {serviceRequests.map((request) => (
                            <option key={request.id} value={request.id}>
                                {request.reference} ·{' '}
                                {request.client.company_name} ·{' '}
                                {request.project_name}
                            </option>
                        ))}
                    </SelectField>
                    <DateTimePicker
                        id="conversion-start"
                        label="Dispatch start"
                        value={form.data.scheduled_start}
                        error={form.errors.scheduled_start}
                        onChange={(value) =>
                            form.setData('scheduled_start', value)
                        }
                        required
                    />
                    <DateTimePicker
                        id="conversion-end"
                        label="Dispatch end"
                        value={form.data.scheduled_end}
                        error={form.errors.scheduled_end}
                        onChange={(value) =>
                            form.setData('scheduled_end', value)
                        }
                        required
                    />
                    <div className="flex justify-end border-t border-line pt-4 sm:col-span-2">
                        <Button
                            type="submit"
                            variant="primary"
                            disabled={!complete || form.processing}
                        >
                            {form.processing
                                ? 'Creating draft…'
                                : 'Create draft dispatch'}
                        </Button>
                    </div>
                </form>
            )}
        </div>
    );
}

function RentalIntakeSection({
    rentalHandoffs,
    capabilities,
    focusedHandoffId,
    onShowAll,
    onClose,
}: {
    rentalHandoffs: RentalDispatchHandoffViewModel[];
    capabilities: WorkspaceCapabilities;
    focusedHandoffId: number | null;
    onShowAll: () => void;
    onClose: () => void;
}) {
    const focusedHandoff = rentalHandoffs.find(
        (handoff) => handoff.id === focusedHandoffId,
    );
    const visibleHandoffs =
        focusedHandoffId === null
            ? rentalHandoffs
            : focusedHandoff
              ? [focusedHandoff]
              : [];
    const [pendingHandoffId, setPendingHandoffId] = useState<number | null>(
        null,
    );
    const [cancelTarget, setCancelTarget] =
        useState<RentalDispatchHandoffViewModel | null>(null);
    const [cancelReason, setCancelReason] = useState('');
    const [cancelError, setCancelError] = useState<string | null>(null);
    const [cancelling, setCancelling] = useState(false);
    const cancelReasonId = useId();
    const cancelErrorId = useId();
    const cancelTextareaRef = useRef<HTMLTextAreaElement | null>(null);

    const convertRental = (reservationId: number) => {
        setPendingHandoffId(reservationId);
        router.post(
            `/operations/rental-reservations/${reservationId}/dispatch`,
            {},
            {
                preserveScroll: true,
                onFinish: () => setPendingHandoffId(null),
            },
        );
    };

    const submitCancelRental = (event: FormEvent) => {
        event.preventDefault();

        if (!cancelTarget || cancelling) {
            return;
        }

        const trimmed = cancelReason.trim();

        if (trimmed === '') {
            setCancelError('Enter a reason before cancelling this rental.');
            cancelTextareaRef.current?.focus();

            return;
        }

        setCancelling(true);
        setCancelError(null);
        router.post(
            `/operations/rental-reservations/${cancelTarget.id}/cancel`,
            { reason: trimmed },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setCancelTarget(null);
                    setCancelReason('');
                    setCancelError(null);
                },
                onError: (errors) => {
                    const first =
                        errors.reason ??
                        errors.status ??
                        Object.values(errors).find(Boolean);
                    setCancelError(
                        typeof first === 'string' && first.trim() !== ''
                            ? first
                            : 'Could not cancel this rental reservation.',
                    );
                    cancelTextareaRef.current?.focus();
                },
                onFinish: () => setCancelling(false),
            },
        );
    };

    return (
        <Panel className="mt-4 p-4 md:p-6">
            <div className="flex flex-col gap-3 border-b border-line pb-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-semibold text-warning-strong">
                            Rental
                        </span>
                    </div>
                    <h3 className="mt-2 text-lg font-semibold text-ink">
                        Rentals waiting for delivery
                    </h3>
                    <p className="mt-1 max-w-3xl text-sm leading-6 text-ink-soft">
                        Reserved equipment that needs to be delivered. Creating
                        a dispatch copies the rental dates, equipment and
                        operator needs.
                    </p>
                </div>
                <Button
                    size="icon"
                    variant="quiet"
                    onClick={onClose}
                    aria-label="Close rental intake"
                >
                    <X className="h-4 w-4" aria-hidden="true" />
                </Button>
            </div>

            {focusedHandoffId !== null && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-info-strong/30 bg-info-soft p-3 text-sm text-ink">
                    <span>
                        {focusedHandoff
                            ? `Showing rental ${focusedHandoff.reference}`
                            : 'This rental is no longer in the list. Refresh the page first.'}
                    </span>
                    <Button size="sm" variant="secondary" onClick={onShowAll}>
                        Show all rentals
                    </Button>
                </div>
            )}

            {visibleHandoffs.length === 0 ? (
                <EmptyState
                    compact
                    icon={CalendarDays}
                    title={
                        focusedHandoffId === null
                            ? 'No rentals waiting for delivery'
                            : 'This rental is unavailable'
                    }
                    message={
                        focusedHandoffId === null
                            ? 'Every rental that needs delivery already has a dispatch.'
                            : 'Refresh the page or show all rentals.'
                    }
                />
            ) : (
                <div className="mt-4 grid gap-4 lg:grid-cols-2">
                    {visibleHandoffs.map((handoff) => {
                        const isPending = pendingHandoffId === handoff.id;

                        return (
                            <div
                                key={handoff.id}
                                className="rounded-lg border border-line bg-surface p-4 transition-all hover:border-warning-strong/50"
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <span className="text-sm font-bold text-ink">
                                                {handoff.reference}
                                            </span>
                                            <span className="rounded-full bg-warning-soft px-2 py-0.5 text-[10px] font-semibold text-warning-strong">
                                                Rental delivery
                                            </span>
                                        </div>
                                        <p className="mt-0.5 text-xs text-ink-soft">
                                            {handoff.client.company_name}
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        {handoff.has_evidence && (
                                            <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-subtle px-2 py-0.5 text-[10px] font-semibold text-success-strong">
                                                <CheckCircle2
                                                    className="size-3"
                                                    aria-hidden="true"
                                                />
                                                Evidence recorded
                                            </span>
                                        )}
                                        <span className="inline-flex items-center rounded-full bg-surface-subtle px-2 py-0.5 text-xs font-medium text-ink-soft">
                                            {handoff.status.label}
                                        </span>
                                    </div>
                                </div>

                                <dl className="mt-3 divide-y divide-line text-xs">
                                    <DataPair
                                        label="Rental period"
                                        value={`${handoff.start_date || 'TBD'} → ${handoff.end_date || 'TBD'}`}
                                    />
                                    <DataPair
                                        label="Delivery location"
                                        value={
                                            handoff.location ||
                                            'Site address pending'
                                        }
                                    />
                                    <DataPair
                                        label="Delivery type"
                                        value={humanize(
                                            handoff.fulfillment_mode,
                                        )}
                                    />
                                </dl>

                                <div className="mt-3 rounded-lg border border-line bg-surface-subtle p-2.5 text-xs">
                                    <p className="text-[10px] font-semibold text-ink-soft uppercase">
                                        Before release
                                    </p>
                                    <ul className="mt-1 list-disc space-y-1 pl-4 text-ink-soft">
                                        <li>Pre-operation inspection passed</li>
                                        <li>
                                            Needs a dedicated crane operator
                                        </li>
                                    </ul>
                                </div>

                                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                                    <span className="text-xs text-ink-soft">
                                        {handoff.ready
                                            ? 'Ready for dispatch'
                                            : 'Reservation confirmed'}
                                    </span>
                                    <div className="flex flex-wrap items-center gap-2">
                                        {handoff.can_cancel && (
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="danger"
                                                aria-label={`Cancel rental ${handoff.reference}`}
                                                disabled={
                                                    isPending || cancelling
                                                }
                                                onClick={() => {
                                                    setCancelReason('');
                                                    setCancelError(null);
                                                    setCancelTarget(handoff);
                                                }}
                                            >
                                                Cancel rental…
                                            </Button>
                                        )}
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="primary"
                                            onClick={() =>
                                                convertRental(handoff.id)
                                            }
                                            disabled={
                                                isPending ||
                                                !capabilities.create_rental_dispatch
                                            }
                                        >
                                            {isPending
                                                ? 'Converting…'
                                                : 'Create rental dispatch'}
                                        </Button>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {cancelTarget && (
                <Modal
                    open
                    onClose={() => {
                        if (!cancelling) {
                            setCancelTarget(null);
                        }
                    }}
                    title={`Cancel rental ${cancelTarget.reference}?`}
                    description="Cancels this rental reservation and records your reason in the audit trail."
                    size="sm"
                    closeOnBackdrop={!cancelling}
                    closeOnEscape={!cancelling}
                    footer={
                        <div className="flex w-full justify-end gap-2">
                            <Button
                                type="button"
                                variant="secondary"
                                disabled={cancelling}
                                onClick={() => setCancelTarget(null)}
                            >
                                Keep rental
                            </Button>
                            <Button
                                type="submit"
                                form={`intake-cancel-rental-${cancelTarget.id}`}
                                variant="danger"
                                disabled={cancelling}
                            >
                                {cancelling ? 'Cancelling…' : 'Cancel rental'}
                            </Button>
                        </div>
                    }
                >
                    <form
                        id={`intake-cancel-rental-${cancelTarget.id}`}
                        onSubmit={submitCancelRental}
                        noValidate
                        className="space-y-2"
                    >
                        <label
                            htmlFor={cancelReasonId}
                            className="block text-xs font-semibold text-ink"
                        >
                            Cancellation reason (required)
                        </label>
                        <textarea
                            ref={cancelTextareaRef}
                            id={cancelReasonId}
                            name="reason"
                            rows={3}
                            required
                            maxLength={2000}
                            value={cancelReason}
                            aria-invalid={cancelError ? 'true' : undefined}
                            aria-describedby={
                                cancelError ? cancelErrorId : undefined
                            }
                            onChange={(e) => {
                                setCancelReason(e.target.value);

                                if (cancelError) {
                                    setCancelError(null);
                                }
                            }}
                            placeholder="State why this rental reservation is being cancelled…"
                            className="w-full rounded-lg border border-border-control bg-surface p-2.5 text-sm text-ink placeholder:text-ink-soft focus-visible:border-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        />
                        {cancelError && (
                            <p
                                id={cancelErrorId}
                                role="alert"
                                className="text-xs font-medium text-danger"
                            >
                                {cancelError}
                            </p>
                        )}
                    </form>
                </Modal>
            )}
        </Panel>
    );
}

function SelectField({
    id,
    label,
    value,
    error,
    onChange,
    children,
    className,
    required,
}: {
    id: string;
    label: string;
    value: string;
    error?: string;
    onChange: (value: string) => void;
    children: ReactNode;
    className?: string;
    required?: boolean;
}) {
    const errorId = `${id}-error`;

    return (
        <label className={cn('text-sm font-medium text-ink', className)}>
            {label}
            {required && <span className="ml-1 text-danger">*</span>}
            <select
                id={id}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                aria-invalid={error ? 'true' : undefined}
                aria-describedby={error ? errorId : undefined}
                className={cn(
                    'mt-1 h-11 w-full rounded-lg border bg-surface px-3 text-sm transition-colors focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden',
                    error
                        ? 'border-danger'
                        : 'border-line-strong hover:border-ink-soft',
                )}
                required={required}
            >
                {children}
            </select>
            <FieldError id={errorId} error={error} />
        </label>
    );
}

function FieldError({ id, error }: { id: string; error?: string }) {
    if (!error) {
        return null;
    }

    return (
        <span
            id={id}
            role="alert"
            aria-live="assertive"
            aria-atomic="true"
            className="mt-1 block text-xs text-danger"
        >
            {error}
        </span>
    );
}
