import type { RequestPayload } from '@inertiajs/core';
import { router } from '@inertiajs/react';
import { ChevronLeft, Download, RefreshCw, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui';
import { FilterBar, SegmentedTabs } from '@/components/ui/surface';
import { ListPager } from '@/components/workspace/list-pager';
import { useEscapeClose } from '@/hooks/use-escape-close';
import { formatDateTime } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    FuelConfigViewModel,
    FuelRequestStatsViewModel,
    FuelRequestViewModel,
    PaginationMeta,
    ReportExportViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';
import type {
    FuelApprovePayload,
    FuelExtendPoPayload,
    FuelProxyLogPayload,
    FuelReissuePayload,
} from './fuel-authorization-dialogs';
import { FuelExportModal } from './fuel-export-modal';
import {
    FILTER_LABELS,
    FUEL_SOURCE_LABELS,
    fuelCounts,
    fuelRecords,
    TAB_FILTERS,
} from './fuel-helpers';
import type {
    FuelSourceFilter,
    FuelTab,
    WeeklyFuelSummaryData,
} from './fuel-helpers';
import {
    ConsumptionSummary,
    FuelConsumptionTable,
    FuelLogTable,
    WeeklyFuelSummaryPanel,
} from './fuel-records-panel';
import { FuelRequestDetail } from './fuel-request-detail';
import type { FuelReviewDecision } from './fuel-request-detail';
import {
    FuelEmptyState,
    FuelListSkeleton,
    FuelRequestTable,
} from './fuel-request-table';
import type { FuelEmptyCause } from './fuel-request-table';
import { useFuelQuery } from './use-fuel-query';

const TABS: Array<{ value: FuelTab; label: string; region: string }> = [
    { value: 'requests', label: 'Requests', region: 'Fuel requests' },
    { value: 'logs', label: 'Fuel logs', region: 'Fuel logs' },
    {
        value: 'consumption',
        label: 'Weekly summary',
        region: 'Fuel consumption',
    },
];

const SOURCE_OPTIONS: readonly FuelSourceFilter[] = [
    'all',
    'petron_partner',
    'on_site_bowser',
    'other_retail',
];

interface FuelSurfaceProps {
    requests: FuelRequestViewModel[];
    exports?: ReportExportViewModel[];
    capabilities: WorkspaceCapabilities;
    currentUserId?: number | null;
    total?: number;
    stats?: FuelRequestStatsViewModel;
    pagination?: PaginationMeta;
    fuelConfig?: FuelConfigViewModel;
    hasReportsNav?: boolean;
}

/**
 * Fuel requests, their logs and consumption: one toolbar, one list, and the
 * selected request beside it. Stage, source, search and page are applied by the
 * server, so the counts and the range cover every request.
 */
export function FuelSurface({
    requests,
    exports = [],
    capabilities,
    currentUserId,
    stats,
    pagination,
    fuelConfig,
    hasReportsNav = true,
}: FuelSurfaceProps) {
    const query = useFuelQuery();
    const { state } = query;
    const [pendingActionId, setPendingActionId] = useState<string | null>(null);
    const [actionRevision, setActionRevision] = useState(0);
    const [serverErrors, setServerErrors] = useState<Record<string, string>>(
        {},
    );
    const [mobileDetail, setMobileDetail] = useState(state.selectedId !== null);
    const [exportOpen, setExportOpen] = useState(false);
    const [exportSession, setExportSession] = useState(0);
    const [exportNotice, setExportNotice] = useState<string | null>(null);
    const [weeklySummary, setWeeklySummary] =
        useState<WeeklyFuelSummaryData | null>(null);
    const [summaryLoading, setSummaryLoading] = useState(false);
    const [summaryError, setSummaryError] = useState<string | null>(null);
    const detailRef = useRef<HTMLDivElement>(null);

    // Shell header "Export fuel" button opens the fuel export modal (Penpot F31).
    useEffect(() => {
        if (!capabilities.export_reports) {
            return;
        }

        const handleOpenExport = () => {
            setExportNotice(null);
            setExportSession((session) => session + 1);
            setExportOpen(true);
        };

        window.addEventListener('core2:fuel-export', handleOpenExport);

        return () =>
            window.removeEventListener('core2:fuel-export', handleOpenExport);
    }, [capabilities.export_reports]);

    const canViewSummary = capabilities.view_fuel_summary !== false;

    useEffect(() => {
        if (state.tab !== 'consumption' || !canViewSummary) {
            return;
        }

        const controller = new AbortController();

        const load = async () => {
            await Promise.resolve();

            if (controller.signal.aborted) {
                return;
            }

            setSummaryLoading(true);
            setSummaryError(null);

            try {
                const params = new URLSearchParams();

                if (state.fuelSource !== 'all') {
                    params.set('fuel_source', state.fuelSource);
                }

                const qs = params.toString();
                const summaryUrl = qs
                    ? `/operations/reports/weekly-fuel-summary?${qs}`
                    : '/operations/reports/weekly-fuel-summary';

                const response = await fetch(summaryUrl, {
                    signal: controller.signal,
                    credentials: 'same-origin',
                    headers: { Accept: 'application/json' },
                });

                if (!response.ok) {
                    throw new Error('Could not load weekly fuel summary.');
                }

                const payload = (await response.json()) as {
                    data?: WeeklyFuelSummaryData;
                };

                if (!controller.signal.aborted && payload.data) {
                    setWeeklySummary(payload.data);
                }
            } catch (error: unknown) {
                if (!controller.signal.aborted) {
                    setSummaryError(
                        error instanceof Error
                            ? error.message
                            : 'Could not load weekly fuel summary.',
                    );
                }
            } finally {
                if (!controller.signal.aborted) {
                    setSummaryLoading(false);
                }
            }
        };

        void load();

        return () => controller.abort();
    }, [state.tab, state.fuelSource, canViewSummary]);

    const counts = fuelCounts(stats, requests);
    const records = fuelRecords(requests);
    const selected =
        requests.find((request) => request.id === state.selectedId) ?? null;
    const availableTabs = canViewSummary
        ? TABS
        : TABS.filter((item) => item.value !== 'consumption');
    const tab =
        availableTabs.find((item) => item.value === state.tab) ??
        availableTabs[0];
    const filtered = query.hasFilters;
    const rows = state.tab === 'requests' ? requests.length : records.length;

    const visibleFilters = TAB_FILTERS[state.tab].filter((filter) => {
        if (filter === 'approved') {
            return counts.approved > 0 || state.status === 'approved';
        }

        if (filter === 'active_po') {
            return counts.active_po > 0 || state.status === 'active_po';
        }

        if (filter === 'expired_po') {
            return counts.expired_po > 0 || state.status === 'expired_po';
        }

        return true;
    });

    const post = (url: string, data: RequestPayload, id: string) => {
        router.post(url, data, {
            preserveScroll: true,
            onStart: () => {
                setServerErrors({});
                setPendingActionId(id);
            },
            onSuccess: () => {
                setServerErrors({});
                setActionRevision((rev) => rev + 1);
            },
            onError: (errors) =>
                setServerErrors(errors as Record<string, string>),
            onFinish: () => setPendingActionId(null),
        });
    };

    const patch = (url: string, data: RequestPayload, id: string) => {
        router.patch(url, data, {
            preserveScroll: true,
            onStart: () => {
                setServerErrors({});
                setPendingActionId(id);
            },
            onSuccess: () => {
                setServerErrors({});
                setActionRevision((rev) => rev + 1);
            },
            onError: (errors) =>
                setServerErrors(errors as Record<string, string>),
            onFinish: () => setPendingActionId(null),
        });
    };

    const select = (id: number) => {
        setServerErrors({});
        query.selectRequest(id);
        setMobileDetail(true);

        // On phones the detail replaces the list, so move focus to it. On
        // desktop it sits beside the list and focus stays on the row.
        if (!window.matchMedia?.('(min-width: 1024px)').matches) {
            window.requestAnimationFrame(() => detailRef.current?.focus());
        }
    };

    // Return focus to the row that opened the detail.
    const focusSelectedRow = () => {
        const rowId =
            state.tab === 'requests'
                ? `fuel-row-${selected?.id}`
                : `fuel-log-row-${selected?.logs?.[0]?.id}`;

        window.requestAnimationFrame(() =>
            document.getElementById(rowId)?.focus(),
        );
    };

    const closeDetail = () => {
        focusSelectedRow();
        query.selectRequest(null);
        setMobileDetail(false);
    };
    useEscapeClose(selected !== null && !exportOpen, closeDetail);

    const backToResults = () => {
        focusSelectedRow();
        setMobileDetail(false);
    };

    const emptyCause: FuelEmptyCause = filtered
        ? 'filters'
        : state.tab === 'requests'
          ? 'none'
          : 'no-logs';

    const exportFilterSummary =
        state.fuelSource !== 'all'
            ? FUEL_SOURCE_LABELS[state.fuelSource]
            : null;
    const hasUnexportedListFilters =
        state.status !== 'all' || state.search.trim() !== '';

    const loggedLitresTotal = records.reduce(
        (sum, item) => sum + (Number(item.log.quantity_litres) || 0),
        0,
    );
    const globalAnomalyCount = counts.anomalies;
    const isMultiPage = Boolean(pagination && pagination.last_page > 1);
    const awaitingReviewCount = counts.pending ?? 0;

    const list =
        rows === 0 ? (
            query.pending ? (
                <FuelListSkeleton />
            ) : (
                <>
                    {state.tab === 'consumption' && canViewSummary && (
                        <WeeklyFuelSummaryPanel
                            summary={weeklySummary}
                            loading={summaryLoading}
                            error={summaryError}
                        />
                    )}
                    <FuelEmptyState
                        cause={emptyCause}
                        readyToRefuel={counts.verified}
                        onClearFilters={query.clearFilters}
                        onReadyToRefuel={() =>
                            query.setTab('requests', 'verified')
                        }
                    />
                </>
            )
        ) : state.tab === 'requests' ? (
            <FuelRequestTable
                requests={requests}
                selectedId={selected?.id ?? null}
                onSelect={select}
            />
        ) : state.tab === 'logs' ? (
            <FuelLogTable
                records={records}
                selectedId={selected?.id ?? null}
                onSelect={select}
            />
        ) : (
            <>
                {canViewSummary && (
                    <WeeklyFuelSummaryPanel
                        summary={weeklySummary}
                        loading={summaryLoading}
                        error={summaryError}
                    />
                )}
                <ConsumptionSummary records={records} />
                <FuelConsumptionTable
                    records={records}
                    selectedId={selected?.id ?? null}
                    onSelect={select}
                />
            </>
        );

    const showMobileDetail = selected !== null && mobileDetail;

    return (
        <div className="space-y-4 p-4 md:px-6 md:pt-4 md:pb-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <SegmentedTabs<FuelTab>
                    label="Fuel views"
                    value={state.tab}
                    onChange={(nextTab) => {
                        setMobileDetail(false);
                        query.setTab(nextTab);
                    }}
                    options={[
                        {
                            value: 'requests',
                            label: 'Requests',
                            count: counts.all,
                        },
                        {
                            value: 'logs',
                            label: 'Fuel logs',
                            count: counts.logged,
                        },
                        ...(canViewSummary
                            ? [
                                  {
                                      value: 'consumption' as const,
                                      label: 'Weekly summary',
                                  },
                              ]
                            : []),
                    ]}
                />

                {/* Quiet inline Penpot M07 weekly summary ribbon */}
                {state.tab === 'requests' && (
                    <p className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink-soft tabular-nums">
                        <span className="font-semibold text-ink">
                            {loggedLitresTotal.toLocaleString()} L
                        </span>{' '}
                        logged{isMultiPage ? ' (this page)' : ''} ·{' '}
                        <span
                            className={cn(
                                'font-semibold',
                                globalAnomalyCount > 0
                                    ? 'text-danger-strong'
                                    : 'text-ink',
                            )}
                        >
                            {globalAnomalyCount} variance{' '}
                            {globalAnomalyCount === 1 ? 'flag' : 'flags'}
                        </span>{' '}
                        ·{' '}
                        <span className="font-semibold text-ink">
                            {awaitingReviewCount}
                        </span>{' '}
                        awaiting review
                    </p>
                )}
            </div>

            {/* Left filter+table sheet and right 400px DetailPanel sheet separated by 16px canvas gap (Penpot M07). */}
            <div
                className={cn(
                    'grid min-w-0 items-start gap-4',
                    selected && 'lg:grid-cols-[minmax(0,1fr)_25rem]',
                )}
            >
                <div
                    data-surface-card=""
                    data-elevation="1"
                    className={cn(
                        'elevation-1 min-w-0 overflow-clip rounded-xl border border-line bg-surface',
                        showMobileDetail && 'hidden lg:block',
                    )}
                >
                    <FilterBar label="Fuel filters" className="px-4 sm:px-5">
                        <label className="relative w-full sm:w-64">
                            <span className="sr-only">
                                Search fuel requests
                            </span>
                            <Search
                                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-soft"
                                aria-hidden="true"
                            />
                            <input
                                type="search"
                                value={query.searchDraft}
                                autoCorrect="off"
                                autoCapitalize="none"
                                spellCheck={false}
                                onChange={(event) => {
                                    setMobileDetail(false);
                                    query.changeSearch(event.target.value);
                                }}
                                placeholder="Reference, PO #, unit, station, job"
                                className="h-11 w-full rounded-lg border border-border-control bg-surface pr-3 pl-9 text-sm text-ink placeholder:text-ink-soft focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-focus-ring/20 focus-visible:outline-hidden lg:h-9"
                            />
                        </label>
                        <select
                            aria-label="Fuel source"
                            value={state.fuelSource}
                            onChange={(event) => {
                                setMobileDetail(false);
                                query.setFuelSource(
                                    event.target.value as FuelSourceFilter,
                                );
                            }}
                            className="h-11 rounded-lg border border-border-control bg-surface px-2.5 text-xs font-medium text-ink focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-focus-ring/20 focus-visible:outline-hidden lg:h-9"
                        >
                            {SOURCE_OPTIONS.map((source) => (
                                <option key={source} value={source}>
                                    {FUEL_SOURCE_LABELS[source]}
                                </option>
                            ))}
                        </select>
                        {visibleFilters.map((filter) => (
                            <Button
                                key={filter}
                                size="sm"
                                variant="secondary"
                                aria-pressed={state.status === filter}
                                className={cn(
                                    'text-xs font-medium',
                                    state.status === filter &&
                                        'border-ink bg-surface-subtle font-semibold text-ink',
                                )}
                                onClick={() => {
                                    setMobileDetail(false);
                                    query.setStatus(filter);
                                }}
                            >
                                {`${filter === 'logged' && state.tab !== 'requests' ? 'All logs' : FILTER_LABELS[filter]} (${counts[filter]})`}
                            </Button>
                        ))}
                        {query.pending && (
                            <span
                                role="status"
                                className="text-xs text-ink-soft"
                            >
                                Refreshing…
                            </span>
                        )}
                        {capabilities.export_reports && (
                            <Button
                                size="sm"
                                variant="secondary"
                                className="ml-auto text-xs font-medium"
                                onClick={() => {
                                    setExportNotice(null);
                                    setExportSession((session) => session + 1);
                                    setExportOpen(true);
                                }}
                            >
                                <Download
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                />
                                Export
                            </Button>
                        )}
                    </FilterBar>

                    {exportNotice && (
                        <p
                            role="status"
                            className="border-b border-line bg-surface-subtle px-4 py-2 text-xs font-medium text-success-strong sm:px-5 lg:px-7"
                        >
                            {exportNotice}
                        </p>
                    )}

                    <section
                        aria-label={tab.region}
                        aria-busy={query.pending || undefined}
                        className={cn(
                            'min-w-0 bg-surface',
                            showMobileDetail && 'hidden lg:block',
                        )}
                    >
                        {list}
                        {rows > 0 && (
                            <ListPager
                                noun={['request', 'requests']}
                                label="Fuel request pages"
                                page={pagination}
                                shown={requests.length}
                                pending={query.pending}
                                onPage={(page) => {
                                    setMobileDetail(false);
                                    query.setPage(page);
                                }}
                            />
                        )}
                    </section>
                </div>

                {selected && (
                    <div
                        ref={detailRef}
                        tabIndex={-1}
                        className={cn(
                            'min-w-0 outline-none lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto',
                            !showMobileDetail && 'hidden lg:block',
                        )}
                    >
                        <Button
                            variant="secondary"
                            className="mb-3 lg:hidden"
                            onClick={backToResults}
                        >
                            <ChevronLeft
                                className="h-4 w-4"
                                aria-hidden="true"
                            />
                            Back to results
                        </Button>
                        <FuelRequestDetail
                            key={selected.id}
                            request={selected}
                            capabilities={capabilities}
                            fuelConfig={fuelConfig}
                            currentUserId={currentUserId}
                            pendingActionId={pendingActionId}
                            actionRevision={actionRevision}
                            serverErrors={serverErrors}
                            onClearServerErrors={() => setServerErrors({})}
                            onSelectRequest={(id, searchHint) => {
                                if (requests.some((req) => req.id === id)) {
                                    select(id);
                                } else {
                                    setServerErrors({});
                                    setMobileDetail(true);
                                    query.jumpToRequest(id, searchHint);
                                }
                            }}
                            onClose={closeDetail}
                            onTransition={(id, status, reason) =>
                                post(
                                    `/operations/fuel-requests/${id}/status`,
                                    { status, reason },
                                    `${id}:${status}`,
                                )
                            }
                            onReview={(
                                id: number,
                                decision: FuelReviewDecision,
                                reason?: string,
                                authorization?: FuelApprovePayload,
                            ) =>
                                post(
                                    `/operations/fuel-requests/${id}/review`,
                                    {
                                        decision,
                                        ...(authorization ?? {}),
                                        ...(reason !== undefined
                                            ? { reason }
                                            : {}),
                                    },
                                    `${id}:${decision}`,
                                )
                            }
                            onCancel={(id, reason) =>
                                post(
                                    `/operations/fuel-requests/${id}/cancel`,
                                    { reason },
                                    `${id}:cancelled`,
                                )
                            }
                            onExtendPo={(
                                id: number,
                                payload: FuelExtendPoPayload,
                            ) =>
                                patch(
                                    `/operations/fuel-requests/${id}/po-expiry`,
                                    { ...payload },
                                    `${id}:po-expiry`,
                                )
                            }
                            onReissue={(
                                id: number,
                                payload: FuelReissuePayload,
                            ) =>
                                post(
                                    `/operations/fuel-requests/${id}/reissue`,
                                    { ...payload },
                                    `${id}:reissue`,
                                )
                            }
                            onProxyLog={(
                                id: number,
                                payload: FuelProxyLogPayload,
                            ) => {
                                const formPayload: Record<
                                    string,
                                    string | File
                                > = {
                                    proxy_reason: payload.proxy_reason,
                                    quantity_litres: payload.quantity_litres,
                                };

                                if (payload.odometer_km) {
                                    formPayload.odometer_km =
                                        payload.odometer_km;
                                }

                                if (payload.hour_meter) {
                                    formPayload.hour_meter = payload.hour_meter;
                                }

                                if (payload.total_cost) {
                                    formPayload.total_cost = payload.total_cost;
                                }

                                if (payload.fuel_station) {
                                    formPayload.fuel_station =
                                        payload.fuel_station;
                                }

                                if (payload.dispensed_at) {
                                    formPayload.dispensed_at =
                                        payload.dispensed_at;
                                }

                                if (payload.receipt_number) {
                                    formPayload.receipt_number =
                                        payload.receipt_number;
                                }

                                if (payload.receipt) {
                                    formPayload.receipt = payload.receipt;
                                } else if (payload.no_receipt_reason) {
                                    formPayload.no_receipt_reason =
                                        payload.no_receipt_reason;

                                    if (payload.no_receipt_note) {
                                        formPayload.no_receipt_note =
                                            payload.no_receipt_note;
                                    }
                                }

                                if (payload.remarks) {
                                    formPayload.remarks = payload.remarks;
                                }

                                router.post(
                                    `/operations/fuel-requests/${id}/proxy-log`,
                                    formPayload,
                                    {
                                        forceFormData: true,
                                        preserveScroll: true,
                                        onStart: () => {
                                            setServerErrors({});
                                            setPendingActionId(
                                                `${id}:proxy-log`,
                                            );
                                        },
                                        onSuccess: () => {
                                            setServerErrors({});
                                            setActionRevision((rev) => rev + 1);
                                        },
                                        onError: (errors) =>
                                            setServerErrors(
                                                errors as Record<
                                                    string,
                                                    string
                                                >,
                                            ),
                                        onFinish: () =>
                                            setPendingActionId(null),
                                    },
                                );
                            }}
                            onReviewReceipt={(logId) =>
                                post(
                                    `/operations/fuel-logs/${logId}/receipt-review`,
                                    { note: undefined },
                                    `log:${logId}:receipt-review`,
                                )
                            }
                            onReviewAnomaly={(logId, note) =>
                                post(
                                    `/operations/fuel-logs/${logId}/anomaly-review`,
                                    { note: note?.trim() || undefined },
                                    `log:${logId}:anomaly-review`,
                                )
                            }
                        />
                    </div>
                )}
            </div>

            {capabilities.export_reports && (
                <RecentFuelExportsPanel exports={exports} />
            )}

            {capabilities.export_reports && (
                <FuelExportModal
                    key={`${exportSession}:${state.fuelSource}`}
                    open={exportOpen}
                    initialDataset={
                        state.tab === 'consumption'
                            ? 'weekly_fuel_consumption'
                            : 'fuel_logs'
                    }
                    fuelSource={
                        state.fuelSource === 'all' ? null : state.fuelSource
                    }
                    activeFilterSummary={exportFilterSummary}
                    hasUnexportedListFilters={hasUnexportedListFilters}
                    onClose={() => setExportOpen(false)}
                    onQueued={(dataset, format) =>
                        setExportNotice(
                            `${dataset === 'weekly_fuel_consumption' ? 'Weekly fuel summary' : 'Fuel logs'} ${format.toUpperCase()} export queued. ${hasReportsNav ? 'Download it from Recent fuel exports below or Reports → Exports when ready.' : 'Download it from Recent fuel exports below when ready.'}`,
                        )
                    }
                />
            )}
        </div>
    );
}

const FUEL_EXPORT_TYPES = new Set(['fuel_logs', 'weekly_fuel_consumption']);

const FUEL_EXPORT_STATUS_TONE: Record<string, string> = {
    completed: 'border border-line bg-surface-subtle text-success-strong',
    failed: 'bg-danger-soft text-danger-strong',
    expired: 'bg-surface-subtle text-ink-soft',
    queued: 'bg-warning-soft text-warning-strong',
    processing: 'bg-warning-soft text-warning-strong',
};

function RecentFuelExportsPanel({
    exports,
}: {
    exports: ReportExportViewModel[];
}) {
    const [refreshing, setRefreshing] = useState(false);
    const [retryingId, setRetryingId] = useState<string | null>(null);
    const [retryError, setRetryError] = useState<string | null>(null);
    const fuelExports = exports.filter((item) =>
        FUEL_EXPORT_TYPES.has(item.export_type.value),
    );
    const hasPending = fuelExports.some((item) =>
        ['queued', 'processing'].includes(item.status.value),
    );

    useEffect(() => {
        if (!hasPending) {
            return;
        }

        const interval = window.setInterval(() => {
            router.reload({ only: ['reportExports'] });
        }, 4000);

        return () => window.clearInterval(interval);
    }, [hasPending]);

    const handleRefresh = () => {
        setRefreshing(true);
        router.reload({
            only: ['reportExports'],
            onFinish: () => setRefreshing(false),
        });
    };

    const handleRetry = (item: ReportExportViewModel) => {
        if (!item.can_retry || !item.retry_url) {
            return;
        }

        setRetryingId(item.id);
        setRetryError(null);
        router.post(
            item.retry_url,
            {},
            {
                preserveScroll: true,
                onError: (errors) => {
                    const first = Object.values(errors).find(Boolean);
                    setRetryError(
                        typeof first === 'string'
                            ? first
                            : 'Could not retry this fuel export.',
                    );
                },
                onFinish: () => setRetryingId(null),
            },
        );
    };

    return (
        <section
            aria-labelledby="recent-fuel-exports-heading"
            data-surface-card="true"
            className="elevation-1 overflow-clip rounded-xl border border-line bg-surface"
        >
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
                <h2
                    id="recent-fuel-exports-heading"
                    className="text-sm font-semibold text-ink"
                >
                    Recent fuel exports
                </h2>
                <Button
                    type="button"
                    variant="quiet"
                    size="sm"
                    className="gap-1.5"
                    onClick={handleRefresh}
                    disabled={refreshing}
                >
                    <RefreshCw
                        className={cn(
                            'size-3.5',
                            refreshing &&
                                'animate-spin motion-reduce:animate-none',
                        )}
                        aria-hidden="true"
                    />
                    Check status
                </Button>
            </div>

            {retryError && (
                <p
                    role="alert"
                    className="border-b border-danger/30 bg-danger-soft px-4 py-2 text-xs font-medium text-danger-strong"
                >
                    {retryError}
                </p>
            )}

            {fuelExports.length === 0 ? (
                <p className="px-4 py-3 text-xs text-ink-soft">
                    Fuel logs and weekly consumption exports you queue appear
                    here when ready to download.
                </p>
            ) : (
                <ul className="divide-y divide-line">
                    {fuelExports.map((item) => {
                        const canRetry = Boolean(
                            item.can_retry && item.retry_url,
                        );
                        const isRetrying = retryingId === item.id;
                        const label = `${item.export_type.label} ${item.format}`;

                        return (
                            <li
                                key={item.id}
                                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
                            >
                                <div className="min-w-0">
                                    <p className="font-medium text-ink">
                                        {item.export_type.label} · {item.format}{' '}
                                        <span
                                            className={cn(
                                                'ml-1 rounded px-1.5 py-0.5 align-middle text-xs font-semibold',
                                                FUEL_EXPORT_STATUS_TONE[
                                                    item.status.value
                                                ] ??
                                                    FUEL_EXPORT_STATUS_TONE.expired,
                                            )}
                                        >
                                            {item.status.label}
                                        </span>
                                    </p>
                                    <p className="text-xs text-ink-soft">
                                        {item.error_message ??
                                            (item.created_at
                                                ? formatDateTime(
                                                      item.created_at,
                                                  )
                                                : 'Preparing in the background')}
                                    </p>
                                </div>
                                <div className="flex shrink-0 items-center gap-2">
                                    {item.can_download && item.download_url && (
                                        <a
                                            href={item.download_url}
                                            download
                                            aria-label={`Download ${label}`}
                                            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-line-strong px-3 text-xs font-semibold text-ink hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                        >
                                            <Download
                                                className="size-3.5"
                                                aria-hidden="true"
                                            />
                                            Download
                                        </a>
                                    )}
                                    {canRetry && (
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            size="sm"
                                            aria-label={`Retry ${label}`}
                                            onClick={() => handleRetry(item)}
                                            disabled={isRetrying}
                                        >
                                            <RefreshCw
                                                className={cn(
                                                    'size-3.5',
                                                    isRetrying &&
                                                        'animate-spin motion-reduce:animate-none',
                                                )}
                                                aria-hidden="true"
                                            />
                                            {isRetrying ? 'Retrying…' : 'Retry'}
                                        </Button>
                                    )}
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
}
