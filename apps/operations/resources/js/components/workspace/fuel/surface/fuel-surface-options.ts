import type {
    FuelConfigViewModel,
    FuelRequestStatsViewModel,
    FuelRequestViewModel,
    PaginationMeta,
    ReportExportViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';
import type { FuelSourceFilter, FuelTab } from '../fuel-helpers';

export const TABS: Array<{ value: FuelTab; label: string; region: string }> = [
    { value: 'requests', label: 'Requests', region: 'Fuel requests' },
    { value: 'logs', label: 'Fuel logs', region: 'Fuel logs' },
    {
        value: 'consumption',
        label: 'Weekly summary',
        region: 'Fuel consumption',
    },
];

export const SOURCE_OPTIONS: readonly FuelSourceFilter[] = [
    'all',
    'petron_partner',
    'on_site_bowser',
    'other_retail',
];

export interface FuelSurfaceProps {
    requests: FuelRequestViewModel[];
    exports?: ReportExportViewModel[];
    capabilities: WorkspaceCapabilities;
    currentUserId?: number | null;
    total?: number;
    stats?: FuelRequestStatsViewModel;
    pagination?: PaginationMeta;
    fuelConfig?: FuelConfigViewModel;
    hasReportsNav?: boolean;
}
