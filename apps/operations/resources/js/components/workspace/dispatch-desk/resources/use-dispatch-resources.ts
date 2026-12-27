import { useMemo, useState } from 'react';
import { localDateKey } from '@/lib/date-utils';
import { humanize } from '@/lib/formatters';
import {
    capitalize,
    hasResourceOverlap,
    isOnJobNow,
    NOT_ASSIGNABLE_GROUPS,
    operatorGroupOf,
    resourceCommitments,
} from './dispatch-resources-helpers';
import type {
    DispatchResourcesProps,
    ResourceRow,
} from './dispatch-resources-types';

export function useDispatchResources({
    users,
    assets,
    jobs,
    initialDate,
    initialQuery = '',
    returnTo,
    refreshing,
    selectedJob,
    onSelectJob,
    controlledKind,
    fullPage = false,
}: DispatchResourcesProps) {
    const [internalKind, setInternalKind] = useState<'people' | 'assets'>(
        'people',
    );
    const kind = controlledKind ?? internalKind;
    const [query, setQuery] = useState(initialQuery);
    const [prevInitialQuery, setPrevInitialQuery] = useState(initialQuery);

    if (initialQuery !== prevInitialQuery) {
        setPrevInitialQuery(initialQuery);
        setQuery(initialQuery);
    }

    const [quickFilter, setQuickFilter] = useState<
        'all' | 'attention' | 'free'
    >('all');
    const [selectedRowKey, setSelectedRowKey] = useState<string | null>(null);
    const [inspectorDismissed, setInspectorDismissed] = useState(false);
    const [openFullOperator, setOpenFullOperator] = useState(false);
    const jobDate = selectedJob?.scheduled_start
        ? localDateKey(new Date(selectedJob.scheduled_start))
        : null;
    const defaultDate = jobDate ?? initialDate;
    const dateContext = `${selectedJob?.id ?? 'none'}:${defaultDate}`;
    const [dateSelection, setDateSelection] = useState<{
        context: string;
        value: string;
    } | null>(null);
    const date =
        dateSelection?.context === dateContext
            ? dateSelection.value
            : defaultDate;

    const allRows = useMemo<ResourceRow[]>(() => {
        const people = users.map((user) => {
            const { state } = user.readiness;

            return {
                id: user.id,
                name: user.name,
                detail: user.role_label ?? humanize(user.role ?? 'Operator'),
                status:
                    !user.is_active || user.suspended_at
                        ? 'Account unavailable'
                        : user.availability_status
                          ? capitalize(humanize(user.availability_status))
                          : 'Availability not recorded',
                unrecorded:
                    Boolean(user.is_active) &&
                    !user.suspended_at &&
                    !user.availability_status,
                warning:
                    state === 'blocked' ||
                    state === 'unavailable' ||
                    Boolean(user.hos_summary?.dole_limit_reached),
                user,
            };
        });
        const equipment = assets.map((asset) => ({
            id: asset.id,
            name: `${asset.code} · ${asset.name}`,
            detail: humanize(asset.subtype ?? asset.kind),
            status:
                asset.blocking_work_orders_count > 0
                    ? 'Maintenance blocks dispatch'
                    : !asset.is_dispatchable
                      ? ['available', 'ready_for_service'].includes(
                            asset.status.value,
                        )
                          ? `Inspection clearance required · Recorded status: ${asset.status.label}`
                          : `${asset.status.label} · Not available for assignment`
                      : `Recorded status: ${asset.status.label}`,
            unrecorded: false,
            warning:
                !asset.is_dispatchable || asset.blocking_work_orders_count > 0,
            asset,
        }));

        const mapped = (kind === 'people' ? people : equipment).map((row) => {
            const commitments = resourceCommitments(jobs, kind, row.id, date);
            const hasOverlap = hasResourceOverlap(commitments);
            const onJobNow =
                date === localDateKey(new Date()) && isOnJobNow(commitments);
            const isFreeByRecord =
                kind === 'people' && row.status === 'Available';

            return {
                ...row,
                status:
                    onJobNow && isFreeByRecord ? 'On a job now' : row.status,
                commitments,
                hasOverlap,
                onJobNow,
            };
        });

        if (!fullPage) {
            return mapped;
        }

        const rank = { blocked: 0, ready: 1, check: 2, leave: 3 };

        return [...mapped].sort(
            (left, right) =>
                rank[operatorGroupOf(left)] - rank[operatorGroupOf(right)],
        );
    }, [assets, users, jobs, kind, date, fullPage]);

    const attentionCount = useMemo(
        () =>
            allRows.filter((row) =>
                NOT_ASSIGNABLE_GROUPS.includes(operatorGroupOf(row)),
            ).length,
        [allRows],
    );
    const freeAllDayCount = useMemo(
        () =>
            allRows.filter(
                (row) =>
                    operatorGroupOf(row) === 'ready' &&
                    row.commitments.length === 0,
            ).length,
        [allRows],
    );

    const rows = useMemo<ResourceRow[]>(() => {
        const term = query.trim().toLowerCase();

        return allRows.filter((row) => {
            if (
                fullPage &&
                kind === 'people' &&
                quickFilter === 'attention' &&
                !NOT_ASSIGNABLE_GROUPS.includes(operatorGroupOf(row))
            ) {
                return false;
            }

            if (
                fullPage &&
                kind === 'people' &&
                quickFilter === 'free' &&
                (operatorGroupOf(row) !== 'ready' || row.commitments.length > 0)
            ) {
                return false;
            }

            if (!term) {
                return true;
            }

            return `${row.name} #EMP-${row.id} ${row.detail} ${row.status}`
                .toLowerCase()
                .includes(term);
        });
    }, [allRows, fullPage, kind, query, quickFilter]);

    const selectedRow = useMemo(() => {
        if (!fullPage || rows.length === 0 || inspectorDismissed) {
            return null;
        }

        const matched = rows.find(
            (row) => `${kind}:${row.id}` === selectedRowKey,
        );

        return matched ?? rows[0];
    }, [fullPage, rows, kind, selectedRowKey, inspectorDismissed]);

    const firstOpenDraft = useMemo(
        () =>
            jobs.find((job) =>
                ['draft', 'scheduled', 'pending_approval'].includes(
                    job.status.value,
                ),
            ) ?? null,
        [jobs],
    );

    return {
        users,
        assets,
        jobs,
        initialDate,
        initialQuery,
        returnTo,
        refreshing,
        selectedJob,
        onSelectJob,
        controlledKind,
        fullPage,
        internalKind,
        setInternalKind,
        kind,
        query,
        setQuery,
        prevInitialQuery,
        setPrevInitialQuery,
        quickFilter,
        setQuickFilter,
        selectedRowKey,
        setSelectedRowKey,
        inspectorDismissed,
        setInspectorDismissed,
        openFullOperator,
        setOpenFullOperator,
        jobDate,
        defaultDate,
        dateContext,
        dateSelection,
        setDateSelection,
        date,
        allRows,
        attentionCount,
        freeAllDayCount,
        rows,
        selectedRow,
        firstOpenDraft,
    };
}

export type DispatchResourcesState = ReturnType<typeof useDispatchResources>;

export interface DispatchResourcesFullPageProps {
    state: DispatchResourcesState;
}
