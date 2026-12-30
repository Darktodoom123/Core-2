import { AlertTriangle, ClipboardList, RefreshCw, Wrench } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import React, { useId, useMemo, useState } from 'react';
import { Button, InlineNotice } from '@/components/ui';
import { SegmentedTabs } from '@/components/ui/surface';
import { FleetChecklistSummary } from '@/components/workspace/fleet/fleet-checklist-summary';
import { FleetEmptyState } from '@/components/workspace/fleet/fleet-detail-primitives';
import { setHistoryDays } from '@/components/workspace/fleet/use-fleet-dvir-log';
import type {
    FleetDvirAssetRef,
    FleetDvirCategory,
    FleetDvirRange,
    FleetDvirScope,
    FleetHistoryPeriod,
} from '@/components/workspace/fleet/use-fleet-dvir-log';
import { useCursorFeed } from '@/hooks/use-cursor-feed';
import { formatDateTime, humanize } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    InspectionViewModel,
    MaintenanceWorkOrderViewModel,
} from '@/types/workspace';

const PAGE_SIZE = 20;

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

interface RecordQuery<TState extends string> {
    scope: FleetDvirScope;
    state: TState;
    category: FleetDvirCategory;
    range: FleetDvirRange;
    search: string;
}

/** Query string for the fleet record history endpoints. */
export function fleetRecordParams<TState extends string>(
    query: RecordQuery<TState>,
    stateParam: string,
    period?: FleetHistoryPeriod,
): URLSearchParams {
    const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
    const search = query.search.trim();
    const entries: Array<[string, string, boolean]> = [
        ['scope', query.scope, query.scope !== 'all'],
        [stateParam, query.state, query.state !== 'all'],
        ['category', query.category, query.category !== 'all'],
    ];

    entries.forEach(([key, value, keep]) => {
        if (keep) {
            params.set(key, value);
        }
    });
    setHistoryDays(params, query.range, period);

    if (search !== '') {
        params.set('search', search);
    }

    return params;
}

interface RecordLogProps<
    TRecord extends { id: number },
    TState extends string,
> {
    title: string;
    description: string;
    endpoint: string;
    stateParam: string;
    stateLabel: string;
    stateOptions: ReadonlyArray<readonly [TState, string]>;
    emptyIcon: LucideIcon;
    emptyTitle: string;
    itemLabel: string;
    period?: FleetHistoryPeriod;
    initialScope: FleetDvirScope;
    renderRecord: (record: TRecord) => React.ReactNode;
}

/** Shared frame for a fleet-wide record log: filters, list, paging. */
function FleetRecordLog<TRecord extends { id: number }, TState extends string>({
    title,
    description,
    endpoint,
    stateParam,
    stateLabel,
    stateOptions,
    emptyIcon,
    emptyTitle,
    itemLabel,
    initialScope,
    period,
    renderRecord,
}: RecordLogProps<TRecord, TState>) {
    const id = useId();
    const [query, setQuery] = useState<RecordQuery<TState>>({
        scope: initialScope,
        state: 'all' as TState,
        category: 'all',
        range: 'all',
        search: '',
    });
    const everyDate = period === null;
    const from = period?.from;
    const to = period?.to;
    const params = useMemo(
        () =>
            fleetRecordParams(
                query,
                stateParam,
                from && to ? { from, to } : everyDate ? null : undefined,
            ),
        [query, stateParam, everyDate, from, to],
    );
    const feed = useCursorFeed<TRecord>(
        endpoint,
        params,
        `Unable to load ${title.toLowerCase()}. Try again.`,
    );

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
            aria-labelledby={`${id}-heading`}
            className="space-y-4 rounded-xl border border-line bg-surface p-4 sm:p-5"
        >
            <header className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h3
                        id={`${id}-heading`}
                        className="text-base font-semibold text-ink"
                    >
                        {title}
                    </h3>
                    <p className="mt-1 text-sm text-ink-soft">{description}</p>
                </div>
                <Button
                    variant="secondary"
                    size="sm"
                    onClick={feed.reload}
                    disabled={feed.loading}
                    aria-label={`Refresh ${title.toLowerCase()}`}
                >
                    <RefreshCw
                        className={cn(
                            'h-3.5 w-3.5',
                            feed.loading && 'animate-spin',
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
                    aria-label={stateLabel}
                >
                    {stateOptions.map(([value, label]) => (
                        <button
                            key={value}
                            type="button"
                            aria-pressed={query.state === value}
                            className={chipClass(query.state === value)}
                            onClick={() =>
                                setQuery((current) => ({
                                    ...current,
                                    state: value,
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
                    aria-label={`Filter ${title.toLowerCase()}`}
                    className={cn(
                        'grid gap-3 sm:grid-cols-2 lg:items-end',
                        period === undefined
                            ? 'lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto]'
                            : 'lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto]',
                    )}
                >
                    <div className="flex flex-col gap-1">
                        <label
                            htmlFor={`${id}-search`}
                            className="text-xs font-medium text-ink-soft"
                        >
                            Asset code or name
                        </label>
                        <input
                            id={`${id}-search`}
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
                            htmlFor={`${id}-category`}
                            className="text-xs font-medium text-ink-soft"
                        >
                            Equipment type
                        </label>
                        <select
                            id={`${id}-category`}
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
                                htmlFor={`${id}-range`}
                                className="text-xs font-medium text-ink-soft"
                            >
                                Period
                            </label>
                            <select
                                id={`${id}-range`}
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

            {feed.error && (
                <InlineNotice
                    tone="warning"
                    title={`${title} could not be loaded`}
                    role="alert"
                    action={
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={feed.reload}
                        >
                            Try again
                        </Button>
                    }
                >
                    {feed.error}
                </InlineNotice>
            )}

            <p
                className="text-xs text-ink-soft tabular-nums"
                role="status"
                aria-live="polite"
            >
                {feed.loading
                    ? `Loading ${title.toLowerCase()}…`
                    : `Showing ${feed.records.length} of ${feed.total ?? feed.records.length} ${itemLabel}`}
            </p>

            {!feed.loading && !feed.error && feed.records.length === 0 ? (
                <FleetEmptyState
                    icon={emptyIcon}
                    title={emptyTitle}
                    description="Try a wider period or clear the filters."
                />
            ) : (
                feed.records.length > 0 && (
                    <ul
                        aria-label={title}
                        className="overflow-hidden rounded-xl border border-line"
                    >
                        {feed.records.map((record) => (
                            <li
                                key={record.id}
                                className="border-b border-line px-4 py-3 last:border-b-0"
                            >
                                {renderRecord(record)}
                            </li>
                        ))}
                    </ul>
                )
            )}

            {feed.next && (
                <div className="flex justify-end">
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={feed.loadMore}
                        disabled={feed.loading}
                    >
                        {feed.loading ? 'Loading…' : 'Load older records'}
                    </Button>
                </div>
            )}
        </section>
    );
}

interface AssetRecordHeaderProps {
    asset: FleetDvirAssetRef | null;
    onOpenAsset?: (assetId: number) => void;
    children: React.ReactNode;
}

function AssetRecordHeader({
    asset,
    onOpenAsset,
    children,
}: AssetRecordHeaderProps) {
    return (
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-x-2 text-sm">
                    <span className="font-semibold text-ink">
                        {asset?.code ?? 'Unknown asset'}
                    </span>
                    {asset?.name && (
                        <span className="truncate text-ink-soft">
                            {asset.name}
                        </span>
                    )}
                </p>
                {children}
            </div>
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
        </div>
    );
}

type InspectionState = 'all' | 'passed' | 'failed' | 'conditional';

export interface FleetInspectionRecord extends InspectionViewModel {
    asset: FleetDvirAssetRef | null;
}

const RESULT_TONE: Record<string, string> = {
    passed: 'text-success-strong',
    failed: 'text-danger',
    conditional: 'text-warning-strong',
};

export interface FleetHistoryLogProps {
    /** Given by Reports; the log then has no range of its own. */
    period?: FleetHistoryPeriod;
    initialScope?: FleetDvirScope;
    onOpenAsset?: (assetId: number) => void;
}

/** Fleet-wide workshop inspection log (FR-AST-003). */
export function FleetInspectionLog({
    initialScope = 'all',
    period,
    onOpenAsset,
}: FleetHistoryLogProps) {
    return (
        <FleetRecordLog<FleetInspectionRecord, InspectionState>
            title="Workshop inspections"
            description="Workshop, safety and post-repair inspections recorded by the office, newest first."
            endpoint="/operations/inspection-history"
            stateParam="result"
            stateLabel="Inspection result"
            stateOptions={[
                ['all', 'All results'],
                ['failed', 'Failed'],
                ['conditional', 'Conditional'],
                ['passed', 'Passed'],
            ]}
            emptyIcon={ClipboardList}
            emptyTitle="No workshop inspections match these filters."
            itemLabel="inspections"
            initialScope={initialScope}
            period={period}
            renderRecord={(inspection) => (
                <AssetRecordHeader
                    asset={inspection.asset}
                    onOpenAsset={onOpenAsset}
                >
                    <p className="mt-0.5 text-xs text-ink-soft">
                        <span className="font-semibold text-ink">
                            {humanize(inspection.type)}
                        </span>
                        {' · '}
                        <span
                            className={cn(
                                'font-semibold capitalize',
                                RESULT_TONE[inspection.result],
                            )}
                        >
                            {inspection.result}
                        </span>
                        {' · '}
                        {formatDateTime(
                            inspection.completed_at,
                            'Completion not recorded',
                        )}
                        {inspection.technician_name &&
                            ` · Recorded by ${inspection.technician_name}`}
                    </p>
                    <FleetChecklistSummary inspection={inspection} />
                    {inspection.findings && (
                        <p className="mt-1.5 rounded-md bg-surface-subtle px-3 py-2 text-xs text-ink-soft">
                            {inspection.findings}
                        </p>
                    )}
                </AssetRecordHeader>
            )}
        />
    );
}

type MaintenanceState = 'all' | 'open' | 'blocking' | 'released' | 'override';

export interface FleetMaintenanceRecord extends MaintenanceWorkOrderViewModel {
    asset: FleetDvirAssetRef | null;
}

/** Fleet-wide maintenance work order log (FR-AST-004). */
export function FleetMaintenanceLog({
    initialScope = 'all',
    period,
    onOpenAsset,
}: FleetHistoryLogProps) {
    return (
        <FleetRecordLog<FleetMaintenanceRecord, MaintenanceState>
            title="Maintenance work orders"
            description="Repairs opened from the office or from a field DVIR defect, and how each was released."
            endpoint="/operations/maintenance-history"
            stateParam="state"
            stateLabel="Work order state"
            stateOptions={[
                ['all', 'All orders'],
                ['blocking', 'Blocking dispatch'],
                ['open', 'Open'],
                ['released', 'Released'],
                ['override', 'Released by override'],
            ]}
            emptyIcon={Wrench}
            emptyTitle="No work orders match these filters."
            itemLabel="work orders"
            initialScope={initialScope}
            period={period}
            renderRecord={(order) => (
                <AssetRecordHeader
                    asset={order.asset}
                    onOpenAsset={onOpenAsset}
                >
                    <p className="mt-0.5 text-sm font-medium text-ink">
                        {order.defect}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-1 text-xs text-ink-soft">
                        {!order.released_at && order.dispatch_blocking && (
                            <span className="inline-flex items-center gap-1 font-semibold text-danger">
                                <AlertTriangle
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                />
                                Blocks dispatch ·
                            </span>
                        )}
                        <span>
                            Opened{' '}
                            {formatDateTime(
                                order.created_at ?? null,
                                'date unknown',
                            )}
                            {order.technician_name &&
                                ` by ${order.technician_name}`}
                        </span>
                        <span>
                            {order.released_at
                                ? ` · Released ${formatDateTime(order.released_at, '')}${order.release_verified_by_name ? ` by ${order.release_verified_by_name}` : ''}`
                                : ' · Still open'}
                        </span>
                        {order.released_at && !order.completed_at && (
                            <span className="font-semibold text-warning-strong">
                                {' · No repair recorded'}
                            </span>
                        )}
                    </p>
                    {order.release_override_reason && (
                        <p className="mt-1.5 rounded-md border border-warning/40 bg-warning-soft px-3 py-2 text-xs text-ink">
                            <span className="font-semibold text-warning-strong">
                                Released by managerial override
                            </span>
                            {' — '}
                            {order.release_override_reason}
                        </p>
                    )}
                </AssetRecordHeader>
            )}
        />
    );
}
