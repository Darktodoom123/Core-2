import { AlertTriangle, Camera, ClipboardCheck, RefreshCw } from 'lucide-react';
import React, { useId, useState } from 'react';
import { Button, InlineNotice } from '@/components/ui';
import { SegmentedTabs } from '@/components/ui/surface';
import { DvirStatusBadge } from '@/components/workspace/fleet/dvir-status-badge';
import { DvirWalkaroundModal } from '@/components/workspace/fleet/dvir-walkaround-modal';
import { FleetEmptyState } from '@/components/workspace/fleet/fleet-detail-primitives';
import {
    dvirTypeLabel,
    isDvirAttention,
} from '@/components/workspace/fleet/fleet-dvir-section';
import { useFleetDvirLog } from '@/components/workspace/fleet/use-fleet-dvir-log';
import type {
    FleetDvirCategory,
    FleetDvirQuery,
    FleetHistoryPeriod,
    FleetDvirRange,
    FleetDvirRecord,
    FleetDvirScope,
    FleetDvirStatusFilter,
} from '@/components/workspace/fleet/use-fleet-dvir-log';
import { formatDateTime } from '@/lib/formatters';
import { cn } from '@/lib/utils';

export interface FleetDvirLogProps {
    initialScope?: FleetDvirScope;
    /** Jump to the asset's detail pane in the fleet list. */
    onOpenAsset?: (assetId: number) => void;
    /** Given by Reports; the log then has no range of its own. */
    period?: FleetHistoryPeriod;
    /** Figures that follow the list's filters, shown above the records. */
    summary?: (query: FleetDvirQuery, refreshKey: string) => React.ReactNode;
}

const STATUS_OPTIONS: ReadonlyArray<readonly [FleetDvirStatusFilter, string]> =
    [
        ['all', 'All results'],
        ['needs_attention', 'Needs attention'],
        ['pre_trip', 'Pre-trip'],
        ['post_trip', 'Post-trip'],
    ];

const CATEGORY_OPTIONS: ReadonlyArray<readonly [FleetDvirCategory, string]> = [
    ['all', 'All types'],
    ['mobile_cranes', 'Mobile cranes'],
    ['tower_cranes', 'Tower cranes'],
    ['heavy_equipment', 'Heavy equipment'],
    ['transport', 'Trucks and transport'],
];

const RANGE_OPTIONS: ReadonlyArray<readonly [FleetDvirRange, string]> = [
    ['all', 'All time'],
    ['7', 'Last 7 days'],
    ['30', 'Last 30 days'],
    ['90', 'Last 90 days'],
    ['365', 'Last 12 months'],
];

const fieldClass =
    'min-h-11 w-full rounded-md border border-line-strong bg-surface px-2.5 text-sm text-ink focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring/20 focus-visible:outline-hidden lg:min-h-9';

const chipClass = (selected: boolean) =>
    cn(
        'inline-flex min-h-11 items-center rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:outline-hidden lg:min-h-9',
        selected
            ? 'border-ink bg-surface-subtle font-semibold text-ink'
            : 'border-line bg-surface text-ink-soft hover:border-line-strong hover:text-ink',
    );

/** Fleet-wide DVIR log: every vehicle, crane and equipment walkaround, newest first. */
export function FleetDvirLog({
    initialScope = 'all',
    onOpenAsset,
    period,
    summary,
}: FleetDvirLogProps) {
    const formId = useId();
    const [query, setQuery] = useState<FleetDvirQuery>({
        scope: initialScope,
        filter: 'all',
        category: 'all',
        range: 'all',
        search: '',
    });
    const [selected, setSelected] = useState<FleetDvirRecord | null>(null);
    const log = useFleetDvirLog(query, period);
    const [refreshes, setRefreshes] = useState(0);
    const isFiltered =
        query.filter !== 'all' ||
        query.category !== 'all' ||
        query.range !== 'all' ||
        Boolean(period) ||
        query.search.trim() !== '';

    const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        setQuery((current) => ({
            ...current,
            search: String(data.get('search') ?? ''),
            category: String(
                data.get('category') ?? 'all',
            ) as FleetDvirCategory,
            range: String(data.get('range') ?? 'all') as FleetDvirRange,
        }));
    };

    return (
        <section
            aria-labelledby={`${formId}-heading`}
            className="space-y-4 rounded-xl border border-line bg-surface p-4 sm:p-5"
        >
            <header className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h3
                        id={`${formId}-heading`}
                        className="text-base font-semibold text-ink"
                    >
                        DVIR history
                    </h3>
                    <p className="mt-1 text-sm text-ink-soft">
                        Pre-trip and post-trip walkarounds from every vehicle,
                        crane and equipment unit, newest first.
                    </p>
                </div>
                <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                        log.reload();
                        setRefreshes((count) => count + 1);
                    }}
                    disabled={log.loading}
                    aria-label="Refresh DVIR history"
                >
                    <RefreshCw
                        className={cn(
                            'h-3.5 w-3.5',
                            log.loading && 'animate-spin',
                        )}
                        aria-hidden="true"
                    />
                    Refresh
                </Button>
            </header>

            <div className="flex flex-wrap items-center gap-2">
                <SegmentedTabs<FleetDvirScope>
                    label="Asset group"
                    mode="group"
                    value={query.scope}
                    onChange={(scope) =>
                        setQuery((current) => ({ ...current, scope }))
                    }
                    options={[
                        { value: 'all', label: 'All assets' },
                        { value: 'fleet', label: 'Vehicles' },
                        { value: 'equipment', label: 'Cranes & equipment' },
                    ]}
                />
                <div
                    className="flex flex-wrap gap-2"
                    role="group"
                    aria-label="Inspection result"
                >
                    {STATUS_OPTIONS.map(([value, label]) => (
                        <button
                            key={value}
                            type="button"
                            aria-pressed={query.filter === value}
                            className={chipClass(query.filter === value)}
                            onClick={() =>
                                setQuery((current) => ({
                                    ...current,
                                    filter: value,
                                }))
                            }
                        >
                            {label}
                        </button>
                    ))}
                </div>
            </div>

            <search>
                <form
                    onSubmit={handleSubmit}
                    aria-label="Filter DVIR history"
                    className={cn(
                        'grid gap-3 sm:grid-cols-2 lg:items-end',
                        period === undefined
                            ? 'lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto]'
                            : 'lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto]',
                    )}
                >
                    <div className="flex flex-col gap-1">
                        <label
                            htmlFor={`${formId}-search`}
                            className="text-xs font-medium text-ink-soft"
                        >
                            Asset code or name
                        </label>
                        <input
                            id={`${formId}-search`}
                            name="search"
                            type="search"
                            maxLength={100}
                            defaultValue={query.search}
                            autoComplete="off"
                            autoCorrect="off"
                            autoCapitalize="none"
                            spellCheck={false}
                            enterKeyHint="search"
                            className={fieldClass}
                        />
                    </div>
                    <div className="flex flex-col gap-1">
                        <label
                            htmlFor={`${formId}-category`}
                            className="text-xs font-medium text-ink-soft"
                        >
                            Equipment type
                        </label>
                        <select
                            id={`${formId}-category`}
                            name="category"
                            defaultValue={query.category}
                            className={fieldClass}
                        >
                            {CATEGORY_OPTIONS.map(([value, label]) => (
                                <option key={value} value={value}>
                                    {label}
                                </option>
                            ))}
                        </select>
                    </div>
                    {period === undefined && (
                        <div className="flex flex-col gap-1">
                            <label
                                htmlFor={`${formId}-range`}
                                className="text-xs font-medium text-ink-soft"
                            >
                                Period
                            </label>
                            <select
                                id={`${formId}-range`}
                                name="range"
                                defaultValue={query.range}
                                className={fieldClass}
                            >
                                {RANGE_OPTIONS.map(([value, label]) => (
                                    <option key={value} value={value}>
                                        {label}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}
                    <Button type="submit" variant="secondary" size="sm">
                        Apply filters
                    </Button>
                </form>
            </search>

            {summary?.(query, String(refreshes))}

            {log.error && (
                <InlineNotice
                    tone="warning"
                    title="DVIR history could not be loaded"
                    role="alert"
                    action={
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={log.reload}
                        >
                            Try again
                        </Button>
                    }
                >
                    {log.error}
                </InlineNotice>
            )}

            <p
                className="text-xs text-ink-soft tabular-nums"
                role="status"
                aria-live="polite"
            >
                {log.loading
                    ? 'Loading DVIR history…'
                    : `Showing ${log.records.length} of ${log.total ?? log.records.length} records`}
            </p>

            {!log.loading && !log.error && log.records.length === 0 ? (
                isFiltered || query.scope !== 'all' ? (
                    <p className="rounded-xl border border-dashed border-line-strong/70 bg-surface-subtle/40 px-4 py-6 text-center text-sm text-ink-soft">
                        No DVIR records match these filters.
                    </p>
                ) : (
                    <FleetEmptyState
                        icon={ClipboardCheck}
                        title="No field DVIR reports have been accepted yet."
                        description="Walkarounds submitted from the field app appear here once Core-2 accepts them."
                    />
                )
            ) : (
                log.records.length > 0 && (
                    <ul
                        aria-label="DVIR records"
                        className="overflow-hidden rounded-xl border border-line"
                    >
                        {log.records.map((record) => (
                            <FleetDvirLogRow
                                key={record.id}
                                record={record}
                                onView={() => setSelected(record)}
                                onOpenAsset={onOpenAsset}
                            />
                        ))}
                    </ul>
                )
            )}

            {log.next && (
                <div className="flex justify-end">
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={log.loadMore}
                        disabled={log.loading}
                    >
                        {log.loading ? 'Loading…' : 'Load older records'}
                    </Button>
                </div>
            )}

            {selected && (
                <DvirWalkaroundModal
                    isOpen
                    onClose={() => setSelected(null)}
                    dvir={selected}
                    assetCode={selected.asset?.code ?? 'Unknown asset'}
                    assetName={selected.asset?.name ?? ''}
                />
            )}
        </section>
    );
}

interface FleetDvirLogRowProps {
    record: FleetDvirRecord;
    onView: () => void;
    onOpenAsset?: (assetId: number) => void;
}

function FleetDvirLogRow({
    record,
    onView,
    onOpenAsset,
}: FleetDvirLogRowProps) {
    const attention = isDvirAttention(record);
    const photoCount = record.photos?.length ?? 0;
    const asset = record.asset;

    return (
        <li
            className={cn(
                'flex flex-col gap-2 border-b border-line px-4 py-3 last:border-b-0 sm:flex-row sm:items-center sm:gap-4',
                attention && 'bg-warning-soft/25',
            )}
        >
            <button
                type="button"
                onClick={onView}
                className="-mx-2 flex min-h-11 min-w-0 flex-1 flex-col items-start rounded-md px-2 py-1 text-left transition-colors hover:bg-surface-subtle focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                aria-label={`View ${record.reference} for ${asset?.code ?? 'unknown asset'}`}
            >
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-sm font-semibold text-ink">
                        {asset?.code ?? 'Unknown asset'}
                    </span>
                    {asset?.name && (
                        <span className="truncate text-sm text-ink-soft">
                            {asset.name}
                        </span>
                    )}
                    {attention && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-warning-strong">
                            <AlertTriangle
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                            />
                            Needs attention
                        </span>
                    )}
                </span>
                <span className="mt-1 block text-xs text-ink-soft">
                    <span className="font-semibold text-ink">
                        {dvirTypeLabel(record)}
                    </span>
                    {' · '}
                    <span className="tabular-nums">{record.reference}</span>
                    {' · '}
                    {formatDateTime(
                        record.completed_at,
                        'Completion time not recorded',
                    )}
                    {' · '}
                    {record.inspector_name || 'Operator not recorded'}
                </span>
            </button>
            <span className="flex shrink-0 flex-wrap items-center gap-2">
                <DvirStatusBadge dvir={record} compact />
                {photoCount > 0 && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-soft">
                        <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="tabular-nums">{photoCount}</span>
                        <span className="sr-only">photos</span>
                    </span>
                )}
                {asset && onOpenAsset && (
                    <Button
                        variant="quiet"
                        size="sm"
                        onClick={() => onOpenAsset(asset.id)}
                        aria-label={`Open ${asset.code} details`}
                    >
                        Open asset
                    </Button>
                )}
            </span>
        </li>
    );
}
