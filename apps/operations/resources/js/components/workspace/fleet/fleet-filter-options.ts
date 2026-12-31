import type { FleetAssetCategory } from '@/components/workspace/fleet/fleet-asset-classification';
import { formatWorkWindow } from '@/lib/formatters';

export type FleetCategoryFilter =
    | 'all'
    | FleetAssetCategory
    | 'available'
    | 'working'
    | 'maintenance'
    | 'inspection';

export interface FleetAssetFilterCounts {
    total: number;
    towerCranes?: number;
    mobileCranes?: number;
    heavyEquipment?: number;
    transport?: number;
    other?: number;
    ready?: number;
    working?: number;
    maintenance?: number;
    inspection?: number;
}

export type FleetTriageException =
    | 'due_soon'
    | 'lockouts'
    | 'blocking_orders'
    | 'dvir_defects'
    | 'stale_gps'
    | 'permit_expired'
    | 'permit_expiring'
    | 'permit_missing';

/** Every `asset_attention` value the list can be narrowed to, one at a time. */
export type FleetAttentionFilter = FleetTriageException | 'needs_attention';

export type FleetTriageCounts = Record<FleetAttentionFilter, number>;

export interface FleetWindowFilter {
    fromDraft: string;
    untilDraft: string;
    onFromChange: (value: string) => void;
    onUntilChange: (value: string) => void;
    /** The applied window; both empty when there is none. */
    appliedFrom: string;
    appliedUntil: string;
    error: string | null;
    /** False when the draft was refused and the error says why. */
    onApply: () => boolean;
    onClear: () => void;
}

export interface FleetFilterOption {
    key: string;
    label: string;
    count: number;
    selected: boolean;
    /** Applies the option, or takes it off when it is already applied. */
    toggle: () => void;
}

export interface FleetFilterGroup {
    legend: string;
    options: FleetFilterOption[];
}

export interface FleetFilterChip {
    key: string;
    label: string;
    remove: () => void;
}

export interface FleetFilterInputs {
    category: FleetCategoryFilter;
    onCategoryChange: (category: FleetCategoryFilter) => void;
    counts: FleetAssetFilterCounts;
    attention?: FleetAttentionFilter | null;
    onAttentionChange?: (attention: FleetAttentionFilter | null) => void;
    attentionCounts?: FleetTriageCounts;
    /** More pages exist, so a filter on loaded rows must say so. */
    isPaged?: boolean;
    window?: FleetWindowFilter;
}

const TYPE_OPTIONS = [
    ['tower_cranes', 'Tower cranes', 'towerCranes'],
    ['mobile_cranes', 'Mobile cranes', 'mobileCranes'],
    ['heavy_equipment', 'Heavy equipment', 'heavyEquipment'],
    ['transport', 'Transport', 'transport'],
    ['other', 'Other assets', 'other'],
] as const;

const STATE_OPTIONS = [
    ['available', 'Can be dispatched', 'ready'],
    ['working', 'Working / assigned', 'working'],
    ['maintenance', 'Holds / maintenance', 'maintenance'],
    ['inspection', 'Inspection required', 'inspection'],
] as const;

/** The two filters a manager looks for first are listed even at zero. */
const ALWAYS_LISTED: readonly FleetAttentionFilter[] = [
    'needs_attention',
    'due_soon',
];

const ACTION_VALUES: readonly FleetAttentionFilter[] = [
    'needs_attention',
    'due_soon',
    'lockouts',
    'blocking_orders',
    'dvir_defects',
    'stale_gps',
];

const PERMIT_VALUES: readonly FleetAttentionFilter[] = [
    'permit_expired',
    'permit_expiring',
    'permit_missing',
];

function attentionLabel(value: FleetAttentionFilter, isPaged: boolean): string {
    const labels: Record<FleetAttentionFilter, string> = {
        needs_attention: 'Needs attention',
        due_soon: 'Due soon',
        lockouts: 'Lockouts',
        blocking_orders: 'Blocking orders',
        dvir_defects: 'DVIR defects',
        stale_gps: isPaged ? 'Stale GPS on this page' : 'Stale GPS',
        permit_expired: 'Permit expired',
        permit_expiring: 'Permit expiring',
        permit_missing: 'Permit missing',
    };

    return labels[value];
}

function attentionGroup(
    legend: string,
    values: readonly FleetAttentionFilter[],
    inputs: FleetFilterInputs,
): FleetFilterGroup {
    const { attention, onAttentionChange, attentionCounts, isPaged } = inputs;

    if (!onAttentionChange || !attentionCounts) {
        return { legend, options: [] };
    }

    return {
        legend,
        options: values
            .map((value) => ({
                key: value,
                label: attentionLabel(value, Boolean(isPaged)),
                count: attentionCounts[value],
                selected: attention === value,
                toggle: () =>
                    onAttentionChange(attention === value ? null : value),
            }))
            .filter(
                (option) =>
                    option.count > 0 ||
                    option.selected ||
                    ALWAYS_LISTED.includes(option.key),
            ),
    };
}

function categoryOption(
    inputs: FleetFilterInputs,
    key: FleetCategoryFilter,
    label: string,
    count: number,
): FleetFilterOption {
    const selected = inputs.category === key;

    return {
        key,
        label,
        count,
        selected,
        toggle: () => inputs.onCategoryChange(selected ? 'all' : key),
    };
}

/** The groups of the one Fleet filter, without the empty ones. */
export function fleetFilterGroups(
    inputs: FleetFilterInputs,
): FleetFilterGroup[] {
    const types = TYPE_OPTIONS.map(([key, label, count]) =>
        categoryOption(inputs, key, label, inputs.counts[count] ?? 0),
    ).filter((option) => option.count > 0 || option.selected);
    const states = STATE_OPTIONS.map(([key, label, count]) =>
        categoryOption(inputs, key, label, inputs.counts[count] ?? 0),
    );

    return [
        attentionGroup(
            'Needs action: one at a time',
            [...ACTION_VALUES, ...PERMIT_VALUES],
            inputs,
        ),
        { legend: 'Readiness', options: states },
        { legend: 'Category', options: types },
    ].filter((group) => group.options.length > 0);
}

/** One removable chip for each filter in force. Search has its own box. */
export function fleetFilterChips(inputs: FleetFilterInputs): FleetFilterChip[] {
    const chips: FleetFilterChip[] = [];
    const { attention, category, window: range } = inputs;

    if (attention && inputs.onAttentionChange) {
        const clear = inputs.onAttentionChange;

        chips.push({
            key: 'attention',
            label: attentionLabel(attention, Boolean(inputs.isPaged)),
            remove: () => clear(null),
        });
    }

    if (category !== 'all') {
        const known = [...TYPE_OPTIONS, ...STATE_OPTIONS].find(
            ([key]) => key === category,
        );

        chips.push({
            key: 'category',
            label: known?.[1] ?? category,
            remove: () => inputs.onCategoryChange('all'),
        });
    }

    if (range?.appliedFrom && range.appliedUntil) {
        chips.push({
            key: 'window',
            label: `Free ${formatWorkWindow(range.appliedFrom, range.appliedUntil)}`,
            remove: range.onClear,
        });
    }

    return chips;
}
