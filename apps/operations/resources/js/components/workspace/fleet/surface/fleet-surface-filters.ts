import { FLEET_FILTER_VALUES } from '@/components/workspace/fleet/fleet-helpers';
import type { FleetViewMode } from '@/components/workspace/fleet/fleet-helpers';
import { isFleetHistoryView } from '@/components/workspace/fleet/fleet-history-view';
import type { FleetPermitIssue } from '@/components/workspace/fleet/fleet-permit-status';
import { getFleetPermitIssue } from '@/components/workspace/fleet/fleet-permit-status';
import type { FleetCategoryFilter } from '@/components/workspace/fleet/fleet-queue';
import type { FleetTriageException } from '@/components/workspace/fleet/fleet-triage-bar';
import type {
    AssetViewModel,
    LocationUpdateViewModel,
    PaginationMeta,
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
    pagination?: PaginationMeta;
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

/** The exception menu's filters, plus the "Needs attention" chip. */
export type FleetAttentionFilter = FleetTriageException | 'needs_attention';

interface FleetFilterUrlState {
    search: string;
    category: FleetCategoryFilter;
    view: FleetViewMode | null;
    freeFrom: string;
    freeUntil: string;
}

export function hasDvirDefect(asset: AssetViewModel): boolean {
    return Boolean(
        asset.latest_dvir &&
        (asset.latest_dvir.has_defects ||
            asset.latest_dvir.critical_defects_count > 0 ||
            asset.latest_dvir.status === 'critical_defect' ||
            asset.latest_dvir.status === 'defect_flagged'),
    );
}

/** Anything a manager should act on before this asset can work. */
export function needsAttention(
    asset: AssetViewModel,
    isStale: boolean,
): boolean {
    const permitIssue = getFleetPermitIssue(asset);
    const status = asset.status?.value;

    return Boolean(
        asset.lockout?.is_locked_out ||
        status === 'under_inspection' ||
        status === 'under_maintenance' ||
        asset.blocking_work_orders_count > 0 ||
        hasDvirDefect(asset) ||
        isStale ||
        permitIssue === 'expired' ||
        permitIssue === 'expiring' ||
        asset.permit_compliance?.blocks_dispatch,
    );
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
