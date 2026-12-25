import { cn } from '@/lib/utils';
import type {
    AssetViewModel,
    DvirInspectionViewModel,
} from '@/types/workspace';

export interface FleetDvirSectionProps {
    asset: AssetViewModel;
    onViewDvir?: (dvir: DvirInspectionViewModel) => void;
}

export type DvirHistoryFilter =
    'all' | 'needs_attention' | 'pre_trip' | 'post_trip';
export type DvirHistoryRange = 'all' | '7' | '30' | '90' | '365';

interface DvirHistoryCursor {
    before_id: number;
    before_completed_at: string;
}

export interface DvirHistoryResponse {
    data: DvirInspectionViewModel[];
    meta: {
        total: number;
        has_more: boolean;
        next: DvirHistoryCursor | null;
    };
}

export const DVIR_HISTORY_PAGE_SIZE = 15;

export const DVIR_FILTER_OPTIONS: ReadonlyArray<
    readonly [DvirHistoryFilter, string]
> = [
    ['all', 'All'],
    ['needs_attention', 'Needs attention'],
    ['pre_trip', 'Pre-trip'],
    ['post_trip', 'Post-trip'],
];

type DvirSourceFields = Pick<
    AssetViewModel,
    'dvir_inspections' | 'latest_dvir'
>;

export function initialDvirRecords({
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

export function recordCountLabel(count: number): string {
    return `${count} ${count === 1 ? 'record' : 'records'}`;
}

export const chipClass = (selected: boolean) =>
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

export function initialDvirCursor(
    initialRecords: DvirInspectionViewModel[],
    dvirCount: number | null,
): DvirHistoryCursor | null {
    return dvirCount !== null && dvirCount > initialRecords.length
        ? cursorAfter(initialRecords)
        : null;
}

export function dvirHistoryReducer(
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
