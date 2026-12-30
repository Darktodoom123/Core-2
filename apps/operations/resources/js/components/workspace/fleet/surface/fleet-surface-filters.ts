import type {
    FleetCategoryFilter,
    FleetTriageException,
} from '@/components/workspace/fleet/fleet-filter-options';
import { FLEET_FILTER_VALUES } from '@/components/workspace/fleet/fleet-helpers';
import type { FleetViewMode } from '@/components/workspace/fleet/fleet-helpers';
import { isFleetHistoryView } from '@/components/workspace/fleet/fleet-history-view';
import { hasExpiringPermit } from '@/components/workspace/fleet/fleet-permit-status';
import type { FleetPermitIssue } from '@/components/workspace/fleet/fleet-permit-status';
import { getFleetReadiness } from '@/components/workspace/fleet/fleet-readiness';
import type {
    AssetPaginationMeta,
    AssetViewModel,
    LocationUpdateViewModel,
    SosIncidentViewModel,
    WorkspaceCapabilities,
    WorkspaceSection,
} from '@/types/workspace';

export interface FleetSurfaceProps {
    assets: AssetViewModel[];
    assetsTotal?: number;
    locations?: LocationUpdateViewModel[];
    activeSosIncidents?: SosIncidentViewModel[];
    capabilities: WorkspaceCapabilities;
    onSectionChange?: (section: WorkspaceSection) => void;
    onPrimaryBlockerChange?: (hasPrimaryBlocker: boolean) => void;
    initialViewMode?: 'list' | 'map';
    pagination?: AssetPaginationMeta;
    selectedAsset?: AssetViewModel | null;
}

/** List names for the sidebar's asset pages (`asset_scope`). */
export const LIST_TITLES: Record<string, string> = {
    fleet: 'Trucks and vehicles',
    equipment: 'Cranes and equipment',
};

export const QUEUE_TITLES: Record<string, string> = {
    fleet: 'Trucks & vehicles',
    equipment: 'Cranes & lifting equipment',
};

export const PERMIT_FILTER_ISSUE = {
    permit_expired: 'expired',
    permit_expiring: 'expiring',
    permit_missing: 'missing',
} as const satisfies Partial<Record<FleetTriageException, FleetPermitIssue>>;

interface FleetFilterUrlState {
    search: string;
    category: FleetCategoryFilter;
    view: FleetViewMode | null;
    freeFrom: string;
    freeUntil: string;
}

/** An open defect: once repaired and verified the unit is dispatchable again. */
export function hasDvirDefect(asset: AssetViewModel): boolean {
    return Boolean(
        needsAttention(asset) &&
        asset.latest_dvir &&
        (asset.latest_dvir.has_defects ||
            asset.latest_dvir.critical_defects_count > 0 ||
            asset.latest_dvir.status === 'critical_defect' ||
            asset.latest_dvir.status === 'defect_flagged'),
    );
}

/** Maintenance or a required permit falls due soon (FR-AST-007). */
export function isDueSoon(asset: AssetViewModel): boolean {
    return asset.next_pm_state === 'due_soon' || hasExpiringPermit(asset);
}

/** Cannot be dispatched for a reason other than being out on a job, as on the server. */
export function needsAttention(asset: AssetViewModel): boolean {
    return getFleetReadiness(asset).state === 'blocked';
}

export function readFleetFilterFromUrl(
    url: string | undefined,
): FleetFilterUrlState {
    if (!url) {
        return {
            search: '',
            category: 'all',
            view: null,
            freeFrom: '',
            freeUntil: '',
        };
    }

    try {
        const parsed = new URL(
            url,
            typeof window === 'undefined'
                ? 'http://localhost'
                : window.location.origin,
        );
        const category = parsed.searchParams.get('asset_category');
        const view = parsed.searchParams.get('asset_view');

        return {
            view:
                view === 'map' || view === 'list' || isFleetHistoryView(view)
                    ? view
                    : null,
            search: parsed.searchParams.get('asset_search') ?? '',
            category: FLEET_FILTER_VALUES.includes(
                category as FleetCategoryFilter,
            )
                ? (category as FleetCategoryFilter)
                : 'all',
            freeFrom: parsed.searchParams.get('asset_free_from') ?? '',
            freeUntil: parsed.searchParams.get('asset_free_until') ?? '',
        };
    } catch {
        return {
            search: '',
            category: 'all',
            view: null,
            freeFrom: '',
            freeUntil: '',
        };
    }
}
