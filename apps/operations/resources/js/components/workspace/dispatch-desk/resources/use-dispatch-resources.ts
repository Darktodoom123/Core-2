import { useMemo, useState } from 'react';
import { localDateKey } from '@/lib/date-utils';
import { humanize } from '@/lib/formatters';
import {
    capitalize,
    hasResourceOverlap,
    isOnJobNow,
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
    fullPage = false,
}: DispatchResourcesProps) {
    const [internalKind, setInternalKind] = useState<'people' | 'assets'>(
        'people',
    );
    // The full page is equipment; operators have their own roster on Assign.
    const kind = fullPage ? 'assets' : internalKind;
    const [query, setQuery] = useState(initialQuery);
    const [prevInitialQuery, setPrevInitialQuery] = useState(initialQuery);

    if (initialQuery !== prevInitialQuery) {
        setPrevInitialQuery(initialQuery);
        setQuery(initialQuery);
    }

    const [selectedRowKey, setSelectedRowKey] = useState<string | null>(null);
    const [inspectorDismissed, setInspectorDismissed] = useState(false);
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
            };
        });

        if (!fullPage) {
            return mapped;
        }

        const needsAttention = (row: ResourceRow) =>
            row.hasOverlap || row.warning;

        return [...mapped].sort(
            (left, right) =>
                Number(needsAttention(right)) - Number(needsAttention(left)),
        );
    }, [assets, users, jobs, kind, date, fullPage]);

    const rows = useMemo<ResourceRow[]>(() => {
        const term = query.trim().toLowerCase();

        return allRows.filter(
            (row) =>
                !term ||
                `${row.name} ${row.detail} ${row.status}`
                    .toLowerCase()
                    .includes(term),
        );
    }, [allRows, query]);

    const selectedRow = useMemo(() => {
        if (!fullPage || rows.length === 0 || inspectorDismissed) {
            return null;
        }

        const matched = rows.find(
            (row) => `${kind}:${row.id}` === selectedRowKey,
        );

        return matched ?? rows[0];
    }, [fullPage, rows, kind, selectedRowKey, inspectorDismissed]);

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
        fullPage,
        internalKind,
        setInternalKind,
        kind,
        query,
        setQuery,
        prevInitialQuery,
        setPrevInitialQuery,
        selectedRowKey,
        setSelectedRowKey,
        inspectorDismissed,
        setInspectorDismissed,
        jobDate,
        defaultDate,
        dateContext,
        dateSelection,
        setDateSelection,
        date,
        allRows,
        rows,
        selectedRow,
    };
}

export type DispatchResourcesState = ReturnType<typeof useDispatchResources>;

export interface DispatchResourcesFullPageProps {
    state: DispatchResourcesState;
}
