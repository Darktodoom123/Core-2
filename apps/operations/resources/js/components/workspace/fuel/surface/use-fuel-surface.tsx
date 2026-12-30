import type { RequestPayload } from '@inertiajs/core';
import { router } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';
import { useEscapeClose } from '@/hooks/use-escape-close';
import { fuelExportReadiness } from '@/lib/section-readiness';
import {
    FUEL_SOURCE_LABELS,
    fuelCounts,
    fuelRecords,
    TAB_FILTERS,
} from '../fuel-helpers';
import { FuelConsumptionTable, FuelLogTable } from '../fuel-records-panel';
import {
    FuelEmptyState,
    FuelListSkeleton,
    FuelRequestTable,
} from '../fuel-request-table';
import type { FuelEmptyCause } from '../fuel-request-table';
import { useFuelQuery } from '../use-fuel-query';
import { fuelRequestHref } from '../weekly/fuel-week';
import { useWeeklyFuelReport } from '../weekly/use-weekly-fuel-report';
import { TABS } from './fuel-surface-options';
import type { FuelSurfaceProps } from './fuel-surface-options';
import { forgetDecided } from './just-decided';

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
    // Moved out of FuelSurface when React Compiler could not compile it, so this code has never been memoised; keep it opted out until memoising it is tested.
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
    const detailRef = useRef<HTMLDivElement>(null);
    const openedRowRef = useRef<string | null>(null);
    const focusDetailRef = useRef(false);

    // Shell header "Export fuel" button opens the fuel export modal (Penpot F31).
    useEffect(() => {
        if (!capabilities.export_reports) {
            return;
        }

        const handleOpenExport = () => {
            setExportSession((session) => session + 1);
            setExportOpen(true);
        };

        window.addEventListener('core2:fuel-export', handleOpenExport);
        const stopListening = fuelExportReadiness.listen();

        return () => {
            stopListening();
            window.removeEventListener('core2:fuel-export', handleOpenExport);
        };
    }, [capabilities.export_reports]);

    const canViewSummary = capabilities.view_fuel_summary !== false;

    const isWeekly = state.tab === 'consumption';
    const weeklyReport = useWeeklyFuelReport({
        enabled: isWeekly && canViewSummary,
        fuelSource: state.fuelSource,
        // An action such as an office refuel changes the totals.
        revision: actionRevision,
    });

    const counts = fuelCounts(stats, requests);
    const records = fuelRecords(requests);
    const selected =
        requests.find((request) => request.id === state.selectedId) ?? null;
    // A link to a summary the user may not open still says so on its own tab.
    const availableTabs =
        canViewSummary || isWeekly
            ? TABS
            : TABS.filter((item) => item.value !== 'consumption');
    const tab =
        availableTabs.find((item) => item.value === state.tab) ??
        availableTabs[0];
    const filtered = query.hasFilters;
    const rows = state.tab === 'requests' ? requests.length : records.length;

    const visibleFilters = TAB_FILTERS[state.tab].filter((filter) => {
        if (filter === 'withdrawn') {
            return counts.withdrawn > 0 || state.status === 'withdrawn';
        }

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

    const post = (
        url: string,
        data: RequestPayload,
        id: string,
        onDone?: () => void,
    ) => {
        router.post(url, data, {
            preserveScroll: true,
            onStart: () => {
                setServerErrors({});
                setPendingActionId(id);
            },
            onSuccess: () => {
                setServerErrors({});
                onDone?.();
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

    const rememberOpenedRow = () => {
        // One request can have several log rows; remember which one was used.
        const row = document.activeElement?.id ?? '';
        openedRowRef.current = row.startsWith('fuel-') ? row : null;
    };

    const select = (id: number) => {
        forgetDecided();
        rememberOpenedRow();
        setServerErrors({});
        query.selectRequest(id);
        setMobileDetail(true);

        // On phones the detail replaces the list, so move focus to it. On
        // desktop it sits beside the list and focus stays on the row.
        if (!window.matchMedia?.('(min-width: 1024px)').matches) {
            window.requestAnimationFrame(() => detailRef.current?.focus());
        }
    };

    // The weekly summary names requests that are not in the loaded list.
    const openFromWeek = (id: number) => {
        if (requests.some((request) => request.id === id)) {
            select(id);

            return;
        }

        rememberOpenedRow();
        setServerErrors({});
        setMobileDetail(true);
        focusDetailRef.current = true;
        query.openRequest(id);
    };

    const selectedId = selected?.id ?? null;

    useEffect(() => {
        if (selectedId === null || !focusDetailRef.current) {
            return;
        }

        focusDetailRef.current = false;

        if (!window.matchMedia?.('(min-width: 1024px)').matches) {
            detailRef.current?.focus();
        }
    }, [selectedId]);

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
        forgetDecided();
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
        !isWeekly && (state.status !== 'all' || state.search.trim() !== '');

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
        ) : state.status === 'anomalies' ? (
            <FuelConsumptionTable
                records={records}
                selectedId={selected?.id ?? null}
                onSelect={select}
            />
        ) : (
            <FuelLogTable
                records={records}
                selectedId={selected?.id ?? null}
                onSelect={select}
            />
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
        isWeekly,
        weeklyReport,
        openFromWeek: {
            href: (id: number) => fuelRequestHref(id, weeklyReport.week),
            open: openFromWeek,
        },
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
        list,
        showMobileDetail,
    };
}

export type FuelSurfaceState = ReturnType<typeof useFuelSurface>;
