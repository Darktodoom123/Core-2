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
    if (!order.completed_at) {
        return false;
    }

    const completedAtMs = new Date(order.completed_at).getTime();
    const qualifyingInspection = [...(asset.inspections ?? [])]
        .sort(
            (a, b) =>
                new Date(b.completed_at ?? 0).getTime() -
                    new Date(a.completed_at ?? 0).getTime() || b.id - a.id,
        )
        .find(
            (inspection) =>
                inspection.result === 'passed' &&
                inspection.type === 'post_repair' &&
                Boolean(inspection.completed_at) &&
                new Date(inspection.completed_at!).getTime() >= completedAtMs,
        );

    if (!qualifyingInspection?.completed_at) {
        return false;
    }

    const verifiedAt = new Date(qualifyingInspection.completed_at).getTime();
    const hasSubsequentLegacyDefect = (asset.inspections ?? []).some(
        (inspection) =>
            inspection.result !== 'passed' &&
            Boolean(inspection.completed_at) &&
            (new Date(inspection.completed_at!).getTime() > verifiedAt ||
                (new Date(inspection.completed_at!).getTime() === verifiedAt &&
                    inspection.id > qualifyingInspection.id)),
    );
    const hasSubsequentDvirDefect = [
        ...(asset.dvir_inspections ?? []),
        ...(asset.latest_dvir ? [asset.latest_dvir] : []),
    ].some(
        (dvir) =>
            (dvir.has_defects || dvir.critical_defects_count > 0) &&
            Boolean(dvir.completed_at) &&
            new Date(dvir.completed_at!).getTime() > verifiedAt,
    );

    return !hasSubsequentLegacyDefect && !hasSubsequentDvirDefect;
}
