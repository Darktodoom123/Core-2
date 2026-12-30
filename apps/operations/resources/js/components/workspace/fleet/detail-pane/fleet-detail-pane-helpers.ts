import { postRepairCheck } from '@/components/workspace/fleet/maintenance/post-repair-check';
import { formatDateTime, humanize } from '@/lib/formatters';
import type {
    AssetViewModel,
    LocationUpdateViewModel,
    MaintenanceWorkOrderViewModel,
    SosIncidentViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

export interface FleetDetailPaneProps {
    asset: AssetViewModel;
    assetLocation?: LocationUpdateViewModel | null;
    activeSosIncidents?: SosIncidentViewModel[];
    capabilities: WorkspaceCapabilities;
    onViewFullTracking?: () => void;
    onBackToList?: () => void;
    onPrimaryBlockerChange?: (hasPrimaryBlocker: boolean) => void;
}

export const DETAIL_TABS = [
    'overview',
    'status',
    'inspections',
    'maintenance',
    'documents',
    'dvir',
    'trips',
] as const;

export type DetailTab = (typeof DETAIL_TABS)[number];

export function formatDurationMinutes(
    minutes: number | null | undefined,
): string {
    if (
        minutes === null ||
        minutes === undefined ||
        !Number.isFinite(minutes)
    ) {
        return 'Unavailable';
    }

    const rounded = Math.max(0, Math.round(minutes));

    return `${Math.floor(rounded / 60)}h ${String(rounded % 60).padStart(2, '0')}m`;
}

export function formatRecordedAt(value: string | null | undefined): string {
    return value
        ? formatDateTime(value, 'Time unavailable')
        : 'Time unavailable';
}

export function inspectionResultLabel(result: string): string {
    return (
        {
            passed: 'Passed',
            conditional: 'Conditional',
            failed: 'Failed',
            defect_flagged: 'Defects identified',
            critical_defect: 'Critical defect',
        }[result] ?? humanize(result)
    );
}

export function isWorkOrderPostRepairVerified(
    order: MaintenanceWorkOrderViewModel,
    asset: AssetViewModel,
): boolean {
    return postRepairCheck(order, asset).state === 'verified';
}
