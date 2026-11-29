import {
    AlertTriangle,
    Camera,
    CheckCircle2,
    ChevronDown,
    ChevronRight,
    ClipboardCheck,
    RefreshCw,
} from 'lucide-react';
import React, { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Button, InlineNotice } from '@/components/ui';
import { DvirStatusBadge } from '@/components/workspace/fleet/dvir-status-badge';
import { DvirWalkaroundModal } from '@/components/workspace/fleet/dvir-walkaround-modal';
import {
    FleetEmptyState,
    FleetSectionHeader,
} from '@/components/workspace/fleet/fleet-detail-primitives';
import { formatDateTime } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    AssetViewModel,
    DvirInspectionViewModel,
} from '@/types/workspace';

export interface FleetDvirSectionProps {
    asset: AssetViewModel;
    onViewDvir?: (dvir: DvirInspectionViewModel) => void;
}

type DvirHistoryFilter = 'all' | 'needs_attention' | 'pre_trip' | 'post_trip';
type DvirHistoryRange = 'all' | '7' | '30' | '90' | '365';

interface DvirHistoryCursor {
    before_id: number;
    before_completed_at: string;
}

interface DvirHistoryResponse {
    data: DvirInspectionViewModel[];
    meta: {
        total: number;
        has_more: boolean;
        next: DvirHistoryCursor | null;
    };
}

const DVIR_HISTORY_PAGE_SIZE = 15;

const DVIR_FILTER_OPTIONS: ReadonlyArray<readonly [DvirHistoryFilter, string]> =
    [
        ['all', 'All'],
        ['needs_attention', 'Needs attention'],
        ['pre_trip', 'Pre-trip'],
        ['post_trip', 'Post-trip'],
    ];

type DvirSourceFields = Pick<
    AssetViewModel,
    'dvir_inspections' | 'latest_dvir'
>;

function initialDvirRecords({
    dvir_inspections,
    latest_dvir,
}: DvirSourceFields): DvirInspectionViewModel[] {
    if (dvir_inspections && dvir_inspections.length > 0) {
        return dvir_inspections;
    }

    if (!latest_dvir) {
        return [];
    }

    return [
        {
            id: latest_dvir.id,
            reference: `DVIR-${String(latest_dvir.id).padStart(6, '0')}`,
            inspection_type: latest_dvir.type,
            type: latest_dvir.type,
            status: latest_dvir.status,
            has_defects: latest_dvir.has_defects,
            critical_defects_count: latest_dvir.critical_defects_count,
            completed_at: latest_dvir.completed_at,
            received_at: latest_dvir.received_at,
            inspector_name: latest_dvir.inspector_name,
            photos: latest_dvir.photos ?? [],
        },
    ];
}

function cursorAfter(
    records: DvirInspectionViewModel[],
): DvirHistoryCursor | null {
    const last = records.at(-1);

    return last?.completed_at
        ? {
              before_id: last.id,
              before_completed_at: last.completed_at,
          }
        : null;
}

export function isDvirAttention(dvir: DvirInspectionViewModel): boolean {
    return (
        dvir.has_defects ||
        dvir.critical_defects_count > 0 ||
        dvir.status === 'defect_flagged' ||
        dvir.status === 'critical_defect'
    );
}

export function dvirTypeLabel(dvir: DvirInspectionViewModel): string {
    return dvir.type === 'post_trip' || dvir.inspection_type === 'post_trip'
        ? 'Post-trip'
        : 'Pre-trip';
}

function recordCountLabel(count: number): string {
    return `${count} ${count === 1 ? 'record' : 'records'}`;
}

const chipClass = (selected: boolean) =>
    cn(
        'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:outline-hidden lg:min-h-9',
        selected
            ? 'border-ink bg-surface-subtle font-semibold text-ink'
            : 'border-line bg-surface text-ink-soft hover:border-line-strong hover:text-ink',
    );

interface DvirHistoryState {
    assetId: number;
    filter: DvirHistoryFilter;
    range: DvirHistoryRange;
    inspections: DvirInspectionViewModel[];
    total: number | null;
    nextCursor: DvirHistoryCursor | null;
    loading: boolean;
    error: string | null;
    hasAppended: boolean;
}

type DvirHistoryAction =
    | {
          type: 'SYNC_ASSET';
          assetId: number;
          initialRecords: DvirInspectionViewModel[];
          dvirCount: number | null;
      }
    | { type: 'SET_FILTER'; filter: DvirHistoryFilter }
    | { type: 'SET_RANGE'; range: DvirHistoryRange }
    | { type: 'FETCH_START' }
    | {
          type: 'FETCH_SUCCESS';
          incoming: DvirInspectionViewModel[];
          total: number;
          nextCursor: DvirHistoryCursor | null;
          append: boolean;
      }
    | { type: 'FETCH_ERROR'; message: string }
    | { type: 'FETCH_CANCELLED' };

function initialDvirCursor(
    initialRecords: DvirInspectionViewModel[],
    dvirCount: number | null,
): DvirHistoryCursor | null {
    return dvirCount !== null && dvirCount > initialRecords.length
        ? cursorAfter(initialRecords)
        : null;
}

function dvirHistoryReducer(
    state: DvirHistoryState,
    action: DvirHistoryAction,
): DvirHistoryState {
    switch (action.type) {
        case 'SYNC_ASSET': {
            if (state.assetId !== action.assetId) {
                return {
                    assetId: action.assetId,
                    filter: 'all',
                    range: 'all',
                    inspections: action.initialRecords,
                    total: action.dvirCount,
                    nextCursor: initialDvirCursor(
                        action.initialRecords,
                        action.dvirCount,
                    ),
                    loading: false,
                    error: null,
                    hasAppended: false,
                };
            }

            if (
                state.filter === 'all' &&
                state.range === 'all' &&
                !state.hasAppended
            ) {
                return {
                    ...state,
                    inspections: action.initialRecords,
                    total: action.dvirCount,
                    nextCursor: initialDvirCursor(
                        action.initialRecords,
                        action.dvirCount,
                    ),
                };
            }

            return state;
        }
        case 'SET_FILTER':
            return { ...state, filter: action.filter };
        case 'SET_RANGE':
            return { ...state, range: action.range };
        case 'FETCH_START':
            return { ...state, loading: true, error: null };
        case 'FETCH_SUCCESS': {
            let inspections = action.incoming;

            if (action.append) {
                const byId = new Map(
                    [...state.inspections, ...action.incoming].map((dvir) => [
                        dvir.id,
                        dvir,
                    ]),
                );
                inspections = [...byId.values()].sort((a, b) => {
                    const aTime = a.completed_at
                        ? Date.parse(a.completed_at)
                        : 0;
                    const bTime = b.completed_at
                        ? Date.parse(b.completed_at)
                        : 0;

                    return bTime - aTime || b.id - a.id;
                });
            }

            return {
                ...state,
                inspections,
                total: action.total,
                nextCursor: action.nextCursor,
                loading: false,
                error: null,
                hasAppended: action.append ? true : state.hasAppended,
            };
        }
        case 'FETCH_ERROR':
            return { ...state, loading: false, error: action.message };
        case 'FETCH_CANCELLED':
            return state.loading ? { ...state, loading: false } : state;
    }
}

/** Dedicated field DVIR history section with filter chips and cursor pagination. */
export function FleetDvirSection({ asset, onViewDvir }: FleetDvirSectionProps) {
    const initialRecords = useMemo(
        () =>
            initialDvirRecords({
                dvir_inspections: asset.dvir_inspections,
                latest_dvir: asset.latest_dvir,
            }),
        [asset.dvir_inspections, asset.latest_dvir],
    );
    const dvirCount = asset.dvir_inspections_count ?? null;

    const [dvirHistory, dispatchDvirHistory] = useReducer(dvirHistoryReducer, {
        assetId: asset.id,
        filter: 'all',
        range: 'all',
        inspections: initialRecords,
        total: dvirCount,
        nextCursor: initialDvirCursor(initialRecords, dvirCount),
        loading: false,
        error: null,
        hasAppended: false,
    });
    const {
        filter: dvirFilter,
        range: dvirRange,
        inspections: dvirInspections,
        total: dvirTotal,
        nextCursor,
        loading: historyLoading,
        error: historyError,
    } = dvirHistory;

    const setDvirFilter = (filter: DvirHistoryFilter) =>
        dispatchDvirHistory({ type: 'SET_FILTER', filter });
    const setDvirRange = (range: DvirHistoryRange) =>
        dispatchDvirHistory({ type: 'SET_RANGE', range });

    const [expandedDvirId, setExpandedDvirId] = useState<number | null>(null);
    const [internalSelectedDvir, setInternalSelectedDvir] =
        useState<DvirInspectionViewModel | null>(null);
    const dvirHistoryAbortRef = useRef<AbortController | null>(null);
    const dvirHistorySequenceRef = useRef(0);

    useEffect(() => {
        dispatchDvirHistory({
            type: 'SYNC_ASSET',
            assetId: asset.id,
            initialRecords,
            dvirCount,
        });
    }, [asset.id, dvirCount, initialRecords]);

    useEffect(() => {
        return () => {
            dvirHistoryAbortRef.current?.abort();
            dvirHistorySequenceRef.current += 1;
        };
    }, [asset.id]);

    const handleViewDvir = (dvir: DvirInspectionViewModel) => {
        if (onViewDvir) {
            onViewDvir(dvir);
        } else {
            setInternalSelectedDvir(dvir);
        }
    };

    const loadDvirHistory = async ({
        filter = dvirFilter,
        range = dvirRange,
        append = false,
    }: {
        filter?: DvirHistoryFilter;
        range?: DvirHistoryRange;
        append?: boolean;
    } = {}) => {
        dvirHistoryAbortRef.current?.abort();
        const controller = new AbortController();
        dvirHistoryAbortRef.current = controller;
        const sequence = ++dvirHistorySequenceRef.current;

        dispatchDvirHistory({ type: 'FETCH_START' });

        const params = new URLSearchParams({
            limit: String(DVIR_HISTORY_PAGE_SIZE),
        });

        if (filter !== 'all') {
            params.set('filter', filter);
        }

        if (range !== 'all') {
            params.set('days', range);
        }

        if (append && nextCursor) {
            params.set('before_id', String(nextCursor.before_id));
            params.set('before_completed_at', nextCursor.before_completed_at);
        }

        try {
            const response = await fetch(
                `/operations/assets/${asset.id}/dvir-history?${params.toString()}`,
                {
                    headers: { Accept: 'application/json' },
                    credentials: 'same-origin',
                    signal: controller.signal,
                },
            );
            const body = (await response.json().catch(() => null)) as
                DvirHistoryResponse | { message?: string } | null;

            if (
                controller.signal.aborted ||
                sequence !== dvirHistorySequenceRef.current
            ) {
                return;
            }

            if (!response.ok || !body || !('data' in body)) {
                throw new Error(
                    body && 'message' in body && body.message
                        ? body.message
                        : 'Unable to load DVIR history. Try again.',
                );
            }

            dispatchDvirHistory({
                type: 'FETCH_SUCCESS',
                incoming: body.data,
                total: body.meta.total,
                nextCursor: body.meta.next,
                append,
            });
        } catch (error) {
            if (
                controller.signal.aborted ||
                sequence !== dvirHistorySequenceRef.current
            ) {
                return;
            }

            dispatchDvirHistory({
                type: 'FETCH_ERROR',
                message:
                    error instanceof Error
                        ? error.message
                        : 'Unable to load DVIR history. Try again.',
            });
        } finally {
            if (
                controller.signal.aborted &&
                sequence === dvirHistorySequenceRef.current
            ) {
                dispatchDvirHistory({ type: 'FETCH_CANCELLED' });
            }
        }
    };

    const sortedInspections = useMemo(
        () =>
            [...dvirInspections].sort((a, b) => {
                const attentionOrder =
                    Number(isDvirAttention(b)) - Number(isDvirAttention(a));

                if (attentionOrder !== 0) {
                    return attentionOrder;
                }

                return (
                    (b.completed_at ? Date.parse(b.completed_at) : 0) -
                        (a.completed_at ? Date.parse(a.completed_at) : 0) ||
                    b.id - a.id
                );
            }),
        [dvirInspections],
    );

    return (
        <div className="space-y-6">
            <FleetSectionHeader
                id={`asset-dvir-heading-${asset.id}`}
                title="Field DVIR history"
                description="Mobile pre-trip and post-trip walkarounds. New records appear after Core-2 accepts the submission."
                action={
                    <span className="text-xs font-semibold text-ink-soft tabular-nums">
                        {dvirTotal === null
                            ? 'Total unavailable'
                            : recordCountLabel(dvirTotal)}
                    </span>
                }
            />

            <section
                aria-label="Latest field DVIR summary"
                className="rounded-xl border border-line bg-surface p-4 sm:p-5"
            >
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold tracking-wide text-ink-soft uppercase">
                        Latest field DVIR
                    </h4>
                    <span
                        className="text-xs font-semibold text-ink-soft tabular-nums"
                        aria-live="polite"
                    >
                        {dvirTotal === null
                            ? 'Total unavailable'
                            : `${dvirTotal} total records`}
                    </span>
                </div>
                <div className="mt-3">
                    {asset.latest_dvir ? (
                        <DvirStatusBadge dvir={asset.latest_dvir} compact />
                    ) : (
                        <p className="text-sm font-semibold text-ink">
                            No field DVIR received
                        </p>
                    )}
                    <p className="mt-1 text-xs text-ink-soft">
                        {asset.latest_dvir
                            ? formatDateTime(
                                  asset.latest_dvir.completed_at,
                                  'Completion time not recorded',
                              )
                            : 'Awaiting a mobile submission'}
                    </p>
                    {asset.latest_dvir?.received_at && (
                        <p className="mt-1 text-xs text-ink-soft">
                            Accepted by Core-2{' '}
                            {formatDateTime(
                                asset.latest_dvir.received_at,
                                'Receipt time not recorded',
                            )}
                        </p>
                    )}
                </div>
            </section>

            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div
                    className="flex flex-wrap gap-2"
                    role="group"
                    aria-label="Filter field DVIR history"
                >
                    {DVIR_FILTER_OPTIONS.map(([value, label]) => (
                        <button
                            key={value}
                            type="button"
                            aria-pressed={dvirFilter === value}
                            onClick={() => {
                                setDvirFilter(value);
                                void loadDvirHistory({
                                    filter: value,
                                    append: false,
                                });
                            }}
                            className={chipClass(dvirFilter === value)}
                        >
                            {label}
                        </button>
                    ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <label
                        htmlFor={`dvir-range-${asset.id}`}
                        className="flex min-h-11 items-center gap-2 rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink-soft lg:min-h-9"
                    >
                        <span className="sr-only">History range</span>
                        <select
                            id={`dvir-range-${asset.id}`}
                            value={dvirRange}
                            onChange={(event) => {
                                const range = event.target
                                    .value as DvirHistoryRange;
                                setDvirRange(range);
                                void loadDvirHistory({
                                    range,
                                    append: false,
                                });
                            }}
                            className="bg-transparent text-sm font-medium text-ink outline-hidden"
                        >
                            <option value="all">All time</option>
                            <option value="7">Last 7 days</option>
                            <option value="30">Last 30 days</option>
                            <option value="90">Last 90 days</option>
                            <option value="365">Last 12 months</option>
                        </select>
                    </label>
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                            void loadDvirHistory({
                                append: false,
                            })
                        }
                        disabled={historyLoading}
                        aria-label="Refresh field DVIR history"
                    >
                        <RefreshCw
                            className={cn(
                                'h-3.5 w-3.5',
                                historyLoading && 'animate-spin',
                            )}
                            aria-hidden="true"
                        />
                        Refresh
                    </Button>
                </div>
            </div>

            {historyError && (
                <InlineNotice
                    tone="warning"
                    title="DVIR history could not be refreshed"
                    role="alert"
                    action={
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                                void loadDvirHistory({
                                    append: false,
                                })
                            }
                        >
                            Try again
                        </Button>
                    }
                >
                    {historyError}
                </InlineNotice>
            )}

            {historyLoading && (
                <p className="text-sm text-ink-soft">
                    <progress
                        aria-label="Loading DVIR history"
                        className="sr-only"
                    />
                    Loading DVIR history…
                </p>
            )}

            {sortedInspections.length === 0 ? (
                dvirFilter === 'all' && dvirRange === 'all' ? (
                    <FleetEmptyState
                        icon={ClipboardCheck}
                        title="No field DVIR reports have been accepted for this asset yet."
                        description="Mobile pre-trip and post-trip walkarounds will appear here after Core-2 accepts the submission."
                    />
                ) : (
                    <p className="rounded-xl border border-dashed border-line-strong/70 bg-surface-subtle/40 px-4 py-6 text-center text-sm text-ink-soft">
                        No DVIR records match the selected filters.
                    </p>
                )
            ) : (
                <ul
                    aria-label="Field DVIR records"
                    className="overflow-hidden rounded-xl border border-line"
                >
                    {sortedInspections.map((dvir) => {
                        const expanded = expandedDvirId === dvir.id;
                        const detailId = `dvir-details-${asset.id}-${dvir.id}`;
                        const photoCount = dvir.photos?.length ?? 0;
                        const odometerLabel =
                            dvir.starting_odometer_km !== null &&
                            dvir.starting_odometer_km !== undefined
                                ? `${dvir.starting_odometer_km.toLocaleString()} km${dvir.ending_odometer_km !== null && dvir.ending_odometer_km !== undefined ? ` → ${dvir.ending_odometer_km.toLocaleString()} km` : ''}`
                                : dvir.ending_odometer_km !== null &&
                                    dvir.ending_odometer_km !== undefined
                                  ? `${dvir.ending_odometer_km.toLocaleString()} km`
                                  : null;

                        return (
                            <li
                                key={dvir.id}
                                className={cn(
                                    'border-b border-line last:border-b-0',
                                    isDvirAttention(dvir) &&
                                        'bg-warning-soft/25',
                                )}
                            >
                                <button
                                    type="button"
                                    className="flex min-h-16 w-full items-center justify-between gap-4 px-4 py-3 text-left transition-colors hover:bg-surface-subtle focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden focus-visible:ring-inset"
                                    aria-expanded={expanded}
                                    aria-controls={detailId}
                                    onClick={() =>
                                        setExpandedDvirId(
                                            expanded ? null : dvir.id,
                                        )
                                    }
                                >
                                    <span className="min-w-0 flex-1">
                                        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                            <span className="text-xs font-semibold text-ink">
                                                {dvirTypeLabel(dvir)}
                                            </span>
                                            <span className="text-xs font-semibold text-ink-soft tabular-nums">
                                                {dvir.reference}
                                            </span>
                                            {isDvirAttention(dvir) && (
                                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-warning-strong">
                                                    <AlertTriangle
                                                        className="h-3.5 w-3.5"
                                                        aria-hidden="true"
                                                    />
                                                    Needs attention
                                                </span>
                                            )}
                                        </span>
                                        <span className="mt-1 block truncate text-sm font-medium text-ink">
                                            {formatDateTime(
                                                dvir.completed_at,
                                                'Completion time not recorded',
                                            )}
                                            <span className="font-normal text-ink-soft">
                                                {' · '}
                                                {dvir.inspector_name ||
                                                    'Operator not recorded'}
                                            </span>
                                        </span>
                                    </span>
                                    <span className="flex shrink-0 items-center gap-2">
                                        <DvirStatusBadge dvir={dvir} compact />
                                        {photoCount > 0 && (
                                            <span className="hidden items-center gap-1 text-xs font-medium text-ink-soft sm:inline-flex">
                                                <Camera
                                                    className="h-3.5 w-3.5"
                                                    aria-hidden="true"
                                                />
                                                <span className="tabular-nums">
                                                    {photoCount}
                                                </span>
                                            </span>
                                        )}
                                        {expanded ? (
                                            <ChevronDown
                                                className="h-4 w-4 text-ink-soft"
                                                aria-hidden="true"
                                            />
                                        ) : (
                                            <ChevronRight
                                                className="h-4 w-4 text-ink-soft"
                                                aria-hidden="true"
                                            />
                                        )}
                                    </span>
                                </button>

                                {expanded && (
                                    <div
                                        id={detailId}
                                        className="space-y-4 border-t border-line px-4 py-4"
                                    >
                                        <dl className="grid gap-3 text-xs sm:grid-cols-2 md:grid-cols-4">
                                            <div>
                                                <dt className="font-semibold text-ink-soft">
                                                    Completed
                                                </dt>
                                                <dd className="mt-1 text-ink">
                                                    {formatDateTime(
                                                        dvir.completed_at,
                                                        'Not recorded',
                                                    )}
                                                </dd>
                                            </div>
                                            <div>
                                                <dt className="font-semibold text-ink-soft">
                                                    Received by Core-2
                                                </dt>
                                                <dd className="mt-1 text-ink">
                                                    {dvir.received_at
                                                        ? formatDateTime(
                                                              dvir.received_at,
                                                              'Not recorded',
                                                          )
                                                        : 'Receipt time not available'}
                                                </dd>
                                            </div>
                                            <div>
                                                <dt className="font-semibold text-ink-soft">
                                                    Operator
                                                </dt>
                                                <dd className="mt-1 text-ink">
                                                    {dvir.inspector_name ||
                                                        'Not recorded'}
                                                </dd>
                                            </div>
                                            <div>
                                                <dt className="font-semibold text-ink-soft">
                                                    Odometer / engine
                                                </dt>
                                                <dd className="mt-1 text-ink tabular-nums">
                                                    {odometerLabel && (
                                                        <span className="block">
                                                            {odometerLabel}
                                                        </span>
                                                    )}
                                                    {dvir.engine_hours !==
                                                        null &&
                                                        dvir.engine_hours !==
                                                            undefined && (
                                                            <span className="block">
                                                                {
                                                                    dvir.engine_hours
                                                                }{' '}
                                                                hrs
                                                            </span>
                                                        )}
                                                    {!odometerLabel &&
                                                        (dvir.engine_hours ===
                                                            null ||
                                                            dvir.engine_hours ===
                                                                undefined) &&
                                                        'Not recorded'}
                                                </dd>
                                            </div>
                                        </dl>

                                        {dvir.defects &&
                                            dvir.defects.length > 0 && (
                                                <div className="space-y-2 rounded-lg bg-warning-soft/60 p-3">
                                                    <p className="text-xs font-semibold text-warning-strong">
                                                        Flagged checklist
                                                        defects
                                                    </p>
                                                    <ul className="space-y-1.5">
                                                        {dvir.defects.map(
                                                            (defect) => (
                                                                <li
                                                                    key={
                                                                        defect.id
                                                                    }
                                                                    className="flex items-start gap-2 text-xs text-ink"
                                                                >
                                                                    <span
                                                                        className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-warning-strong"
                                                                        aria-hidden="true"
                                                                    />
                                                                    <span>
                                                                        <span className="font-medium">
                                                                            {
                                                                                defect.category
                                                                            }
                                                                            :{' '}
                                                                            {
                                                                                defect.label
                                                                            }
                                                                        </span>
                                                                        {defect.notes && (
                                                                            <span className="text-ink-soft">
                                                                                {' '}
                                                                                —{' '}
                                                                                {
                                                                                    defect.notes
                                                                                }
                                                                            </span>
                                                                        )}
                                                                    </span>
                                                                </li>
                                                            ),
                                                        )}
                                                    </ul>
                                                </div>
                                            )}

                                        {dvir.remarks && (
                                            <p className="rounded-lg bg-surface-subtle px-3 py-2 text-sm text-ink-soft">
                                                {dvir.remarks}
                                            </p>
                                        )}

                                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
                                            <div className="flex flex-wrap items-center gap-3 text-xs text-ink-soft">
                                                {dvir.signature_captured && (
                                                    <span className="inline-flex items-center gap-1 font-medium text-success-strong">
                                                        <CheckCircle2
                                                            className="h-3.5 w-3.5"
                                                            aria-hidden="true"
                                                        />
                                                        Driver signature
                                                        verified
                                                    </span>
                                                )}
                                                {photoCount === 0 && (
                                                    <span>
                                                        No walkaround photos
                                                        attached
                                                    </span>
                                                )}
                                            </div>
                                            <Button
                                                size="sm"
                                                variant="secondary"
                                                onClick={() =>
                                                    handleViewDvir(dvir)
                                                }
                                                className="shrink-0"
                                            >
                                                <Camera
                                                    className="h-3.5 w-3.5"
                                                    aria-hidden="true"
                                                />
                                                {photoCount > 0
                                                    ? `View walkaround photos (${photoCount})`
                                                    : 'View inspection details'}
                                            </Button>
                                        </div>
                                    </div>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-ink-soft">
                <span className="tabular-nums" aria-live="polite">
                    Showing {dvirInspections.length} of{' '}
                    {dvirTotal ?? dvirInspections.length} records
                </span>
                {nextCursor && (
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                            void loadDvirHistory({
                                append: true,
                            })
                        }
                        disabled={historyLoading}
                    >
                        {historyLoading ? 'Loading…' : 'Load older records'}
                    </Button>
                )}
            </div>

            {!onViewDvir && internalSelectedDvir && (
                <DvirWalkaroundModal
                    isOpen
                    onClose={() => setInternalSelectedDvir(null)}
                    dvir={internalSelectedDvir}
                    assetCode={asset.code}
                    assetName={asset.name}
                    isLockedOut={asset.lockout?.is_locked_out}
                    lockoutReason={asset.lockout?.lockout_reason}
                />
            )}
        </div>
    );
}
