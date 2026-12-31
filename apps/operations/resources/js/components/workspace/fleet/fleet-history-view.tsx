import { SegmentedTabs } from '@/components/ui/surface';
import { FleetDefectCauses } from '@/components/workspace/fleet/fleet-defect-causes';
import { FleetDvirLog } from '@/components/workspace/fleet/fleet-dvir-log';
import {
    FleetInspectionLog,
    FleetMaintenanceLog,
} from '@/components/workspace/fleet/fleet-record-log';
import type {
    FleetDvirScope,
    FleetHistoryPeriod,
} from '@/components/workspace/fleet/use-fleet-dvir-log';

/** The Fleet `asset_view` values that show a fleet-wide history log. */
export const FLEET_HISTORY_VIEWS = [
    'dvir',
    'inspections',
    'maintenance',
] as const;
export type FleetHistoryTab = (typeof FLEET_HISTORY_VIEWS)[number];

export function isFleetHistoryView(value: unknown): value is FleetHistoryTab {
    return FLEET_HISTORY_VIEWS.includes(value as FleetHistoryTab);
}

interface FleetHistoryViewProps {
    tab: FleetHistoryTab;
    onTabChange: (tab: FleetHistoryTab) => void;
    initialScope: FleetDvirScope;
    onOpenAsset: (assetId: number) => void;
    /** Given by Reports: the days every log follows; `null` is every date. */
    period?: FleetHistoryPeriod;
}

/**
 * Fleet-wide history for vehicles, cranes and equipment: field DVIRs,
 * workshop inspections and maintenance work orders, each with asset filters
 * and a jump back to the asset's detail pane.
 */
export function FleetHistoryView({
    tab,
    onTabChange,
    initialScope,
    onOpenAsset,
    period,
}: FleetHistoryViewProps) {
    return (
        <div className="space-y-4">
            <SegmentedTabs<FleetHistoryTab>
                label="Fleet history"
                idPrefix="fleet-history"
                value={tab}
                onChange={onTabChange}
                options={[
                    { value: 'dvir', label: 'Field DVIRs' },
                    { value: 'inspections', label: 'Workshop inspections' },
                    { value: 'maintenance', label: 'Maintenance' },
                ]}
            />
            <div
                role="tabpanel"
                id={`fleet-history-panel-${tab}`}
                aria-labelledby={`fleet-history-tab-${tab}`}
            >
                {tab === 'dvir' ? (
                    <FleetDvirLog
                        initialScope={initialScope}
                        period={period}
                        onOpenAsset={onOpenAsset}
                        summary={(query, refreshKey) => (
                            <FleetDefectCauses
                                query={query}
                                refreshKey={refreshKey}
                            />
                        )}
                    />
                ) : tab === 'inspections' ? (
                    <FleetInspectionLog
                        initialScope={initialScope}
                        period={period}
                        onOpenAsset={onOpenAsset}
                    />
                ) : (
                    <FleetMaintenanceLog
                        initialScope={initialScope}
                        period={period}
                        onOpenAsset={onOpenAsset}
                    />
                )}
            </div>
        </div>
    );
}
