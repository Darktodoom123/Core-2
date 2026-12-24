import { Inbox, Plus, RefreshCw, Search } from 'lucide-react';
import { Button, PriorityBadge } from '@/components/ui';
import { CHIP } from '@/components/workspace/dispatch-desk/desk-toolbar';
import { cn } from '@/lib/utils';
import type { IncomingFilter, IncomingWorkItem } from './incoming-work-helpers';

/** One queue row with what the v3 M03 table shows. */
export interface IncomingRow {
    item: IncomingWorkItem;
    title: string;
    priority: 'emergency' | 'priority' | 'routine';
    priorityLabel: string;
    requested: string;
}

const GROUPS: Array<{
    value: IncomingRow['priority'];
    label: string;
    dot: string;
}> = [
    { value: 'emergency', label: 'Emergency', dot: 'bg-danger' },
    { value: 'priority', label: 'Priority', dot: 'bg-warning' },
    { value: 'routine', label: 'Routine', dot: 'bg-neutral-fg' },
];

const COLUMNS: Array<[string, string]> = [
    ['Priority', 'w-[150px] pl-4'],
    ['Core 1 ref & job', 'w-[286px]'],
    ['Client', 'w-[174px]'],
    ['Requested', ''],
];

export const TYPE_LABEL: Record<IncomingWorkItem['mode'], string> = {
    service: 'Job order',
    rental: 'Delivery rental',
};

/** v3 M03: sunken toolbar, then a priority-grouped table of Core 1 orders. */
export function IncomingWorkTable({
    rows,
    counts,
    filter,
    onFilter,
    query,
    onQuery,
    includeDispatched = false,
    onIncludeDispatchedChange,
    selectedKey,
    onOpen,
    pending,
    error,
    onRetry,
    total,
    onCreateDirect,
}: {
    rows: IncomingRow[];
    counts: Record<IncomingFilter, number>;
    filter: IncomingFilter;
    onFilter: (filter: IncomingFilter) => void;
    query: string;
    onQuery: (value: string) => void;
    includeDispatched?: boolean;
    onIncludeDispatchedChange?: (checked: boolean) => void;
    selectedKey: string | null;
    onOpen: (key: string, trigger?: HTMLElement | null) => void;
    pending: boolean;
    error: string | null;
    onRetry: () => void;
    total: number;
    onCreateDirect?: () => void;
}) {
    return (
        <div className="elevation-1 flex min-w-0 flex-col overflow-clip rounded-xl border border-line bg-surface">
            <div
                role="group"
                aria-label="Filter incoming work"
                className="flex min-h-14 shrink-0 flex-wrap items-center gap-2.5 border-b border-line bg-surface-subtle px-4 py-2 md:h-14 md:flex-nowrap md:overflow-x-auto md:py-0"
            >
                <label className="relative w-full shrink-0 sm:w-[220px]">
                    <span className="sr-only">Search incoming orders</span>
                    <Search
                        className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-soft"
                        aria-hidden="true"
                    />
                    <input
                        type="search"
                        maxLength={200}
                        value={query}
                        onChange={(event) => onQuery(event.target.value)}
                        placeholder="Search JO / RN ref, client…"
                        className="h-9 w-full rounded-lg border border-border-control bg-surface pr-3 pl-9 text-sm text-ink placeholder:text-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:h-11"
                    />
                </label>
                {(['service', 'rental'] as const).map((mode) => (
                    <button
                        key={mode}
                        type="button"
                        aria-pressed={filter === mode}
                        onClick={() => onFilter(filter === mode ? 'all' : mode)}
                        className={cn(
                            CHIP,
                            filter === mode
                                ? 'border-info bg-info-soft text-info'
                                : 'border-border-control bg-surface text-ink',
                        )}
                    >
                        {TYPE_LABEL[mode]} · {counts[mode]}
                    </button>
                ))}
                {onIncludeDispatchedChange && (
                    <label className="inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-2 text-xs font-medium whitespace-nowrap text-ink-soft select-none hover:text-ink">
                        <input
                            type="checkbox"
                            checked={includeDispatched}
                            onChange={(event) =>
                                onIncludeDispatchedChange(event.target.checked)
                            }
                            className="h-4 w-4 rounded accent-[var(--color-ink)]"
                        />
                        <span>Include already dispatched</span>
                    </label>
                )}
                {pending && (
                    <span className="ml-auto text-ink-soft" role="status">
                        <RefreshCw
                            className="h-4 w-4 animate-spin"
                            aria-hidden="true"
                        />
                        <span className="sr-only">Loading orders</span>
                    </span>
                )}
            </div>

            {error && (
                <div
                    className="flex flex-wrap items-center justify-between gap-2 bg-warning-soft px-4 py-2 text-sm text-ink"
                    role="alert"
                >
                    {error}
                    <Button size="sm" onClick={onRetry}>
                        Try again
                    </Button>
                </div>
            )}

            {rows.length === 0 ? (
                <EmptyQueue
                    pending={pending}
                    nothingWaiting={total === 0}
                    onCreateDirect={onCreateDirect}
                />
            ) : (
                <table className="w-full table-fixed border-collapse">
                    <caption className="sr-only">Incoming work queue</caption>
                    <thead>
                        <tr className="h-9 border-b border-line text-left text-xs font-bold text-ink-soft">
                            {COLUMNS.map(([label, width]) => (
                                <th key={label} scope="col" className={width}>
                                    {label}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    {GROUPS.map((group) => {
                        const groupRows = rows.filter(
                            (row) => row.priority === group.value,
                        );

                        return groupRows.length === 0 ? null : (
                            <tbody key={group.value}>
                                <tr className="h-9 bg-surface-subtle">
                                    <th
                                        colSpan={COLUMNS.length}
                                        scope="rowgroup"
                                        className="pl-6 text-left text-[13px] font-bold text-ink"
                                    >
                                        <span
                                            className={cn(
                                                'mr-2 inline-block h-2.5 w-2.5 rounded-full align-[-1px]',
                                                group.dot,
                                            )}
                                            aria-hidden="true"
                                        />
                                        {group.label}
                                        <span className="ml-2 font-semibold text-ink-soft tabular-nums">
                                            {groupRows.length}
                                        </span>
                                    </th>
                                </tr>
                                {groupRows.map((row) => (
                                    <QueueRow
                                        key={row.item.key}
                                        row={row}
                                        selected={selectedKey === row.item.key}
                                        onOpen={onOpen}
                                    />
                                ))}
                            </tbody>
                        );
                    })}
                </table>
            )}
        </div>
    );
}

function QueueRow({
    row,
    selected,
    onOpen,
}: {
    row: IncomingRow;
    selected: boolean;
    onOpen: (key: string, trigger?: HTMLElement | null) => void;
}) {
    const { item } = row;

    return (
        <tr
            onClick={(event) =>
                onOpen(item.key, event.currentTarget.querySelector('button'))
            }
            className={cn(
                'h-16 cursor-pointer border-b border-divider align-middle transition-colors',
                selected
                    ? 'ui-table-row-selected shadow-(--shadow-panel)'
                    : 'hover:bg-surface-subtle',
            )}
        >
            <td className="pl-4">
                <PriorityBadge
                    priority={row.priority}
                    label={row.priorityLabel}
                />
            </td>
            <td className="pr-4">
                <button
                    type="button"
                    aria-current={selected ? 'true' : undefined}
                    onClick={(event) => {
                        event.stopPropagation();
                        onOpen(item.key, event.currentTarget);
                    }}
                    className="block w-full min-w-0 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                >
                    <span
                        className={cn(
                            'block truncate text-xs font-semibold',
                            selected ? 'text-ink-soft' : 'text-muted',
                        )}
                    >
                        <span>{item.reference}</span> · {TYPE_LABEL[item.mode]}
                        {(item.dispatch_jobs_count ?? 0) > 0 &&
                            ` · ${item.dispatch_jobs_count} dispatched`}
                    </span>
                    <span className="mt-[3px] block truncate text-sm font-semibold text-ink">
                        {row.title}
                    </span>
                </button>
            </td>
            <td className="truncate pr-4 text-[13px] text-ink-soft">
                {item.client}
            </td>
            <td className="pr-4 text-[13px] text-ink-soft">{row.requested}</td>
        </tr>
    );
}

/** v3 M03x: nothing from Core 1 yet, or nothing matching the filters. */
function EmptyQueue({
    pending,
    nothingWaiting,
    onCreateDirect,
}: {
    pending: boolean;
    nothingWaiting: boolean;
    onCreateDirect?: () => void;
}) {
    if (pending) {
        return (
            <div className="space-y-3 p-4" aria-hidden="true">
                <div className="h-4 w-2/3 animate-pulse rounded bg-surface-subtle" />
                <div className="h-4 w-1/2 animate-pulse rounded bg-surface-subtle" />
            </div>
        );
    }

    return (
        <div className="flex flex-col items-center px-6 pt-14 pb-16 text-center">
            <span
                className="flex h-40 w-40 items-center justify-center rounded-full bg-surface-subtle"
                aria-hidden="true"
            >
                <Inbox className="h-16 w-16 text-ink-soft" strokeWidth={1.25} />
            </span>
            <p className="mt-4 text-lg font-semibold text-ink">
                {nothingWaiting
                    ? 'No incoming orders from Core 1'
                    : 'No orders match'}
            </p>
            <p className="mt-2.5 max-w-[420px] text-sm leading-[22px] text-ink-soft">
                {nothingWaiting
                    ? 'New job orders and delivery rentals from Core 1 will appear here. For work that did not come through Core 1, create a direct dispatch.'
                    : 'Clear the search or the type filter to see every order.'}
            </p>
            {nothingWaiting && onCreateDirect && (
                <Button
                    variant="secondary"
                    size="md"
                    className="mt-6"
                    onClick={onCreateDirect}
                >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    New direct dispatch
                </Button>
            )}
        </div>
    );
}
