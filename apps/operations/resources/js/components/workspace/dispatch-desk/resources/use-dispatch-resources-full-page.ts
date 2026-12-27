import { operatorGroupOf } from './dispatch-resources-helpers';
import type { ResourceRow } from './dispatch-resources-types';
import type { DispatchResourcesFullPageProps } from './use-dispatch-resources';

export function useDispatchResourcesFullPage({
    state,
}: DispatchResourcesFullPageProps) {
    // It calls no hooks, so the React Compiler would skip it by default; this keeps the
    // memoization these values had when they were part of the compiled component.
    'use memo';

    const {
        returnTo,
        refreshing,
        controlledKind,
        setInternalKind,
        kind,
        query,
        setQuery,
        quickFilter,
        setQuickFilter,
        setSelectedRowKey,
        setInspectorDismissed,
        openFullOperator,
        setOpenFullOperator,
        dateContext,
        setDateSelection,
        date,
        allRows,
        attentionCount,
        freeAllDayCount,
        rows,
        selectedRow,
        firstOpenDraft,
    } = state;

    const peopleGroups = [
        {
            id: 'blocked' as const,
            label: 'Needs attention',
            dotClass: 'bg-danger',
            rows: rows.filter((row) => operatorGroupOf(row) === 'blocked'),
        },
        {
            id: 'leave' as const,
            label: 'On leave or unavailable',
            dotClass: 'bg-ink-soft',
            rows: rows.filter((row) => operatorGroupOf(row) === 'leave'),
        },
        {
            id: 'ready' as const,
            label: 'Ready to assign',
            dotClass: 'bg-success',
            rows: rows.filter((row) => operatorGroupOf(row) === 'ready'),
        },
        {
            id: 'check' as const,
            label: 'Check availability first',
            dotClass: 'bg-warning',
            rows: rows.filter((row) => operatorGroupOf(row) === 'check'),
        },
    ].filter((group) => group.rows.length > 0);

    const selectRow = (row: ResourceRow) => {
        setInspectorDismissed(false);
        setSelectedRowKey(`${kind}:${row.id}`);
    };

    const selectedGroup = selectedRow ? operatorGroupOf(selectedRow) : 'ready';
    const selectedCreds = selectedRow?.user?.credential_summaries ?? [];
    const selectedValidCredCount = selectedCreds.filter(
        (c) =>
            c.validity_status === 'valid' ||
            c.validity_status === 'no_expiration',
    ).length;
    const selectedHos = selectedRow?.user?.hos_summary ?? null;

    return {
        state,
        returnTo,
        refreshing,
        controlledKind,
        setInternalKind,
        kind,
        query,
        setQuery,
        quickFilter,
        setQuickFilter,
        setSelectedRowKey,
        setInspectorDismissed,
        openFullOperator,
        setOpenFullOperator,
        dateContext,
        setDateSelection,
        date,
        allRows,
        attentionCount,
        freeAllDayCount,
        rows,
        selectedRow,
        firstOpenDraft,
        peopleGroups,
        selectRow,
        selectedGroup,
        selectedCreds,
        selectedValidCredCount,
        selectedHos,
    };
}

export type DispatchResourcesFullPageState = ReturnType<
    typeof useDispatchResourcesFullPage
>;
