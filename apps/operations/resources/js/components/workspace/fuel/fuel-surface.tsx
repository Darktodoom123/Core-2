import type { RequestPayload } from '@inertiajs/core';
import { router } from '@inertiajs/react';
import { ChevronLeft, Download, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Button } from '@/components/ui';
import { FilterBar } from '@/components/ui/surface';
import { ListPager } from '@/components/workspace/list-pager';
import { useEscapeClose } from '@/hooks/use-escape-close';
import { cn } from '@/lib/utils';
import type {
    FuelRequestStatsViewModel,
    FuelRequestViewModel,
    PaginationMeta,
    WorkspaceCapabilities,
} from '@/types/workspace';
import { FuelExportModal } from './fuel-export-modal';
import {
    defaultFilter,
    FILTER_LABELS,
    fuelCounts,
    fuelRecords,
    TAB_FILTERS,
} from './fuel-helpers';
import type { FuelTab, WeeklyFuelSummaryData } from './fuel-helpers';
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

interface FuelSurfaceProps {
    requests: FuelRequestViewModel[];
    capabilities: WorkspaceCapabilities;
    currentUserId?: number | null;
    total?: number;
    stats?: FuelRequestStatsViewModel;
    pagination?: PaginationMeta;
}

/**
 * Fuel requests, their logs and consumption: one toolbar, one list, and the
 * selected request beside it. Stage, search and page are applied by the
 * server, so the counts and the range cover every request.
 */
export function FuelSurface({
    requests,
    capabilities,
    currentUserId,
    stats,
    pagination,
}: FuelSurfaceProps) {
    const query = useFuelQuery();
    const { state } = query;
    const [pendingActionId, setPendingActionId] = useState<string | null>(null);
    const [mobileDetail, setMobileDetail] = useState(state.selectedId !== null);
    const [exportOpen, setExportOpen] = useState(false);
    const [exportSession, setExportSession] = useState(0);
    const [exportNotice, setExportNotice] = useState<string | null>(null);
    const [weeklySummary, setWeeklySummary] =
        useState<WeeklyFuelSummaryData | null>(null);
    const [summaryLoading, setSummaryLoading] = useState(false);
    const [summaryError, setSummaryError] = useState<string | null>(null);
    const detailRef = useRef<HTMLDivElement>(null);
    const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

    useEffect(() => {
        if (state.tab !== 'consumption') {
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
                const response = await fetch(
                    '/operations/reports/weekly-fuel-summary',
                    {
                        signal: controller.signal,
                        credentials: 'same-origin',
                        headers: { Accept: 'application/json' },
                    },
                );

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
    }, [state.tab]);

    const counts = fuelCounts(stats, requests);
    const records = fuelRecords(requests);
    const selected =
        requests.find((request) => request.id === state.selectedId) ?? null;
    const tab = TABS.find((item) => item.value === state.tab) ?? TABS[0];
    const filtered =
        state.status !== defaultFilter(state.tab) || state.search.trim() !== '';
    const rows = state.tab === 'requests' ? requests.length : records.length;

    const post = (url: string, data: RequestPayload, id: string) => {
        router.post(url, data, {
            preserveScroll: true,
            onStart: () => setPendingActionId(id),
            onFinish: () => setPendingActionId(null),
        });
    };

    const select = (id: number) => {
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

    const activeFilterSummary = [
        state.status !== 'all' ? FILTER_LABELS[state.status] : null,
        state.search.trim() ? `search: "${state.search.trim()}"` : null,
    ]
        .filter(Boolean)
        .join(' · ');

    const handleTabKeyDown = (
        event: KeyboardEvent<HTMLButtonElement>,
        index: number,
    ) => {
        let nextIndex: number | null = null;

        if (event.key === 'ArrowRight') {
            nextIndex = (index + 1) % TABS.length;
        } else if (event.key === 'ArrowLeft') {
            nextIndex = (index - 1 + TABS.length) % TABS.length;
        } else if (event.key === 'Home') {
            nextIndex = 0;
        } else if (event.key === 'End') {
            nextIndex = TABS.length - 1;
        }

        if (nextIndex === null) {
            return;
        }

        event.preventDefault();
        const target = tabRefs.current[nextIndex];
        target?.focus();
        target?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    };

    const list =
        rows === 0 ? (
            query.pending ? (
                <FuelListSkeleton />
            ) : (
                <>
                    {state.tab === 'consumption' && (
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
                <WeeklyFuelSummaryPanel
                    summary={weeklySummary}
                    loading={summaryLoading}
                    error={summaryError}
                />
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
        <div>
            <div
                role="tablist"
                aria-label="Fuel views"
                className="flex overflow-x-auto border-b border-line bg-surface px-4 sm:px-5 lg:px-7"
            >
                {TABS.map((item, index) => {
                    const isSelected = state.tab === item.value;

                    return (
                        <button
                            key={item.value}
                            ref={(el) => {
                                tabRefs.current[index] = el;
                            }}
                            type="button"
                            role="tab"
                            aria-selected={isSelected}
                            tabIndex={isSelected ? 0 : -1}
                            onKeyDown={(event) =>
                                handleTabKeyDown(event, index)
                            }
                            onClick={(event) => {
                                setMobileDetail(false);
                                event.currentTarget.scrollIntoView?.({
                                    block: 'nearest',
                                    inline: 'nearest',
                                });
                                query.setTab(item.value);
                            }}
                            className="relative min-h-11 flex-none px-3 text-sm font-medium whitespace-nowrap text-ink-soft transition-colors after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:border-b-2 after:border-transparent hover:text-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden focus-visible:ring-inset aria-selected:font-semibold aria-selected:text-ink aria-selected:after:border-ink"
                        >
                            {item.label}
                        </button>
                    );
                })}
            </div>

            {/* Filters and table share one raised card on the canvas. */}
            <div className="p-4 md:p-6">
                <div className="elevation-1 overflow-clip rounded-xl border border-border-raised bg-surface">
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
                                onChange={(event) => {
                                    setMobileDetail(false);
                                    query.changeSearch(event.target.value);
                                }}
                                placeholder="Reference, unit, requester, job"
                                className="h-11 w-full rounded-md border border-line bg-surface pr-3 pl-9 text-sm text-ink placeholder:text-ink-soft focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring/20 focus-visible:outline-hidden lg:h-9"
                            />
                        </label>
                        {TAB_FILTERS[state.tab].map((filter) => (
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
                            className="border-b border-line bg-success-soft/30 px-4 py-2 text-xs font-medium text-success-strong sm:px-5 lg:px-7"
                        >
                            {exportNotice}
                        </p>
                    )}

                    <div
                        className={cn(
                            'grid min-w-0 items-start',
                            selected && 'lg:grid-cols-[minmax(0,1fr)_25rem]',
                        )}
                    >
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

                        {selected && (
                            <div
                                ref={detailRef}
                                tabIndex={-1}
                                className={cn(
                                    'min-w-0 border-line outline-none lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto lg:border-l',
                                    !showMobileDetail && 'hidden lg:block',
                                )}
                            >
                                <Button
                                    variant="secondary"
                                    className="m-4 mb-0 lg:hidden"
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
                                    currentUserId={currentUserId}
                                    pendingActionId={pendingActionId}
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
                                    ) =>
                                        post(
                                            `/operations/fuel-requests/${id}/review`,
                                            { decision, reason },
                                            `${id}:${decision}`,
                                        )
                                    }
                                    onReviewReceipt={(logId) =>
                                        post(
                                            `/operations/fuel-logs/${logId}/receipt-review`,
                                            { note: undefined },
                                            `log:${logId}:receipt-review`,
                                        )
                                    }
                                />
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {capabilities.export_reports && (
                <FuelExportModal
                    key={exportSession}
                    open={exportOpen}
                    initialDataset={
                        state.tab === 'consumption'
                            ? 'weekly_fuel_consumption'
                            : 'fuel_logs'
                    }
                    activeFilterSummary={activeFilterSummary || null}
                    onClose={() => setExportOpen(false)}
                    onQueued={(dataset, format) =>
                        setExportNotice(
                            `${dataset === 'weekly_fuel_consumption' ? 'Weekly fuel summary' : 'Fuel logs'} ${format.toUpperCase()} export queued. Download it from Reports → Exports when ready.`,
                        )
                    }
                />
            )}
        </div>
    );
}
