import { Package, Plus, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui';
import { DirectDispatchView } from '@/components/workspace/direct-dispatch/direct-dispatch-view';
import { isIncomingQueuePage } from '@/components/workspace/incoming-work/incoming-work-helpers';
import type {
    IncomingQueuePage,
    IncomingWorkItem,
} from '@/components/workspace/incoming-work/incoming-work-helpers';
import type {
    ClientViewModel,
    RentalDispatchHandoffViewModel,
    ServiceRequestViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';
import {
    IncomingWorkRow,
    ServiceIntakeSection,
} from './live-dispatch-intake.parts';
import type { IntakeMode } from './live-dispatch-intake.parts';
import { RentalIntakeSection } from './live-dispatch-intake.rental';
export type { IntakeMode } from './live-dispatch-intake.parts';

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
    waitingCount,
    onShowWaiting,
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
    /** Core 1 requests waiting in Incoming, named on the booking form. */
    waitingCount?: number;
    onShowWaiting?: () => void;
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
                        waitingCount={waitingCount}
                        onShowWaiting={onShowWaiting}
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
                                // The booking form can also be opened from
                                // the header, which has no trigger below it.
                                (
                                    (reason === 'back' &&
                                        document.getElementById(
                                            'create-direct-dispatch-trigger',
                                        )) ||
                                    document.getElementById(
                                        'new-dispatch-trigger',
                                    )
                                )?.focus();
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
