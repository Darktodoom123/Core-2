import type { RequestPayload } from '@inertiajs/core';
import { router } from '@inertiajs/react';
import { ChevronLeft, Search } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui';
import { FilterBar } from '@/components/ui/surface';
import { ListPager } from '@/components/workspace/list-pager';
import { cn } from '@/lib/utils';
import type {
    FuelRequestStatsViewModel,
    FuelRequestViewModel,
    PaginationMeta,
    WorkspaceCapabilities,
} from '@/types/workspace';
import {
    defaultFilter,
    FILTER_LABELS,
    fuelCounts,
    fuelRecords,
    TAB_FILTERS,
} from './fuel-helpers';
import type { FuelTab } from './fuel-helpers';
import {
    ConsumptionSummary,
    FuelConsumptionTable,
    FuelLogTable,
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
    { value: 'consumption', label: 'Consumption', region: 'Fuel consumption' },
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
    const detailRef = useRef<HTMLDivElement>(null);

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

    const backToResults = () => {
        focusSelectedRow();
        setMobileDetail(false);
    };

    const emptyCause: FuelEmptyCause = filtered
        ? 'filters'
        : state.tab === 'requests'
          ? 'none'
          : 'no-logs';

    const list =
        rows === 0 ? (
            query.pending ? (
                <FuelListSkeleton />
            ) : (
                <FuelEmptyState
                    cause={emptyCause}
                    readyToRefuel={counts.verified}
                    onClearFilters={query.clearFilters}
                    onReadyToRefuel={() => query.setTab('requests', 'verified')}
                />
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
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 sm:px-5 lg:px-7">
                <h1 className="text-lg font-semibold tracking-[-0.01em] text-ink">
                    Fuel Management
                </h1>
            </div>

            <nav
                aria-label="Fuel views"
                className="flex border-b border-line bg-surface px-4 sm:px-5 lg:px-7"
            >
                {TABS.map((item) => (
                    <button
                        key={item.value}
                        type="button"
                        aria-pressed={state.tab === item.value}
                        onClick={() => {
                            setMobileDetail(false);
                            query.setTab(item.value);
                        }}
                        className={cn(
                            'min-h-11 min-w-0 flex-auto border-b-2 px-3 text-sm whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-brand-strong focus-visible:outline-hidden focus-visible:ring-inset sm:flex-none',
                            state.tab === item.value
                                ? 'border-brand-strong font-semibold text-ink'
                                : 'border-transparent font-medium text-ink-soft hover:text-ink',
                        )}
                    >
                        {item.label}
                    </button>
                ))}
            </nav>

            <FilterBar label="Fuel filters" className="px-4 sm:px-5 lg:px-7">
                <label className="relative w-full sm:w-64">
                    <span className="sr-only">Search fuel requests</span>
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
                        className="h-11 w-full rounded-md border border-line bg-surface pr-3 pl-9 text-sm text-ink placeholder:text-ink-soft focus-visible:border-brand-strong focus-visible:ring-2 focus-visible:ring-brand-strong/30 focus-visible:outline-hidden lg:h-9"
                    />
                </label>
                {TAB_FILTERS[state.tab].map((filter) => (
                    <Button
                        key={filter}
                        size="sm"
                        variant={
                            state.status === filter ? 'primary' : 'secondary'
                        }
                        aria-pressed={state.status === filter}
                        className="text-xs font-medium"
                        onClick={() => {
                            setMobileDetail(false);
                            query.setStatus(filter);
                        }}
                    >
                        {`${filter === 'logged' && state.tab !== 'requests' ? 'All logs' : FILTER_LABELS[filter]} (${counts[filter]})`}
                    </Button>
                ))}
                {query.pending && (
                    <span role="status" className="text-xs text-ink-soft">
                        Refreshing…
                    </span>
                )}
            </FilterBar>

            <div
                className={cn(
                    'grid min-w-0 items-start',
                    selected && 'lg:grid-cols-[minmax(0,1fr)_24rem]',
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
    );
}
