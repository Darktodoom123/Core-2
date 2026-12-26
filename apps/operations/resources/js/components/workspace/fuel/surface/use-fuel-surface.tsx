import type { RequestPayload } from '@inertiajs/core';
import { router } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';
import { useEscapeClose } from '@/hooks/use-escape-close';
import {
    FUEL_SOURCE_LABELS,
    fuelCounts,
    fuelRecords,
    TAB_FILTERS,
} from '../fuel-helpers';
import type { WeeklyFuelSummaryData } from '../fuel-helpers';
import {
    ConsumptionSummary,
    FuelConsumptionTable,
    FuelLogTable,
    WeeklyFuelSummaryPanel,
} from '../fuel-records-panel';
import {
    FuelEmptyState,
    FuelListSkeleton,
    FuelRequestTable,
} from '../fuel-request-table';
import type { FuelEmptyCause } from '../fuel-request-table';
import { useFuelQuery } from '../use-fuel-query';
import { TABS } from './fuel-surface-options';
import type { FuelSurfaceProps } from './fuel-surface-options';

export function useFuelSurface({
    requests,
    exports = [],
    capabilities,
    currentUserId,
    stats,
    pagination,
    fuelConfig,
    hasReportsNav = true,
}: FuelSurfaceProps) {
    // Moved out of FuelSurface, which React Compiler cannot compile (try/finally and throw inside try/catch), so this code has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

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
    const [loadedSummary, setLoadedSummary] = useState<{
        source: string;
        data: WeeklyFuelSummaryData;
    } | null>(null);
    // Never show one fuel source's figures under another source's filter.
    const weeklySummary =
        loadedSummary?.source === state.fuelSource ? loadedSummary.data : null;
    const [summaryLoading, setSummaryLoading] = useState(false);
    const [summaryError, setSummaryError] = useState<string | null>(null);
    const detailRef = useRef<HTMLDivElement>(null);
    const openedRowRef = useRef<string | null>(null);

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
                    setLoadedSummary({
                        source: state.fuelSource,
                        data: payload.data,
                    });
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
        // An action such as a proxy refuel changes the totals, so it reloads them.
    }, [state.tab, state.fuelSource, canViewSummary, actionRevision]);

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
        // One request can have several log rows; remember which one was used.
        const row = document.activeElement?.id ?? '';
        openedRowRef.current = row.startsWith('fuel-') ? row : null;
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
        const openedRow = openedRowRef.current;
        const defaultRow =
            state.tab === 'requests'
                ? `fuel-row-${selected?.id}`
                : `fuel-log-row-${selected?.logs?.[0]?.id}`;

        window.requestAnimationFrame(() =>
            (
                (openedRow && document.getElementById(openedRow)) ||
                document.getElementById(defaultRow)
            )?.focus(),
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

    return {
        requests,
        exports,
        capabilities,
        currentUserId,
        stats,
        pagination,
        fuelConfig,
        hasReportsNav,
        query,
        state,
        pendingActionId,
        setPendingActionId,
        actionRevision,
        setActionRevision,
        serverErrors,
        setServerErrors,
        mobileDetail,
        setMobileDetail,
        exportOpen,
        setExportOpen,
        exportSession,
        setExportSession,
        exportNotice,
        setExportNotice,
        weeklySummary,
        summaryLoading,
        setSummaryLoading,
        summaryError,
        setSummaryError,
        detailRef,
        canViewSummary,
        counts,
        records,
        selected,
        availableTabs,
        tab,
        filtered,
        rows,
        visibleFilters,
        post,
        patch,
        select,
        focusSelectedRow,
        closeDetail,
        backToResults,
        emptyCause,
        exportFilterSummary,
        hasUnexportedListFilters,
        loggedLitresTotal,
        globalAnomalyCount,
        isMultiPage,
        awaitingReviewCount,
        list,
        showMobileDetail,
    };
}

export type FuelSurfaceState = ReturnType<typeof useFuelSurface>;
