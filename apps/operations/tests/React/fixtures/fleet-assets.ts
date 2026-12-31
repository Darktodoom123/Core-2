import type { AssetViewModel, WorkspaceCapabilities } from '@/types/workspace';
import type { AssetPaginationMeta } from '@/types/workspace-assets';

export function fleetAsset(
    id: number,
    code: string,
    overrides: Partial<AssetViewModel> = {},
): AssetViewModel {
    return {
        id,
        code,
        name: `Asset ${code}`,
        kind: 'truck',
        subtype: null,
        status: { value: 'available', label: 'Available' },
        is_dispatchable: true,
        dispatchability: { is_dispatchable: true, blockers: [] },
        blocking_work_orders_count: 0,
        inspections: [],
        maintenance_work_orders: [],
        documents: [],
        dvir_inspections: [],
        specifications: [],
        next_pm_due_at: null,
        next_pm_state: 'not_recorded',
        ...overrides,
    } as unknown as AssetViewModel;
}

export const fleetCapabilities = {
    view_tracking: true,
    update_asset_status: true,
    safety_lockdown_asset: true,
    inspect_asset: true,
    maintain_asset: true,
    view_asset_reports: false,
} as unknown as WorkspaceCapabilities;

export function fleetPage(
    exceptions: Record<string, number> = {},
    needsAttention = 0,
): AssetPaginationMeta {
    return {
        current_page: 1,
        last_page: 1,
        per_page: 50,
        total: 12,
        counts: {
            listed: 12,
            total: 12,
            needs_attention: needsAttention,
            register_total: 12,
            register_needs_attention: needsAttention,
            scopes: { all: 12, fleet: 9, equipment: 3 },
            by_category: { all: 12, available: 8, mobile_cranes: 2 },
            exceptions,
        },
    };
}
