import { ArrowLeft } from 'lucide-react';
import { Button, InlineNotice, SectionCard } from '@/components/ui';
import { AssetTripHistorySection } from '@/components/workspace/fleet/asset-trip-history-section';
import { AssetUtilizationSection } from '@/components/workspace/fleet/asset-utilization-section';
import { DvirWalkaroundModal } from '@/components/workspace/fleet/dvir-walkaround-modal';
import { FleetBlockerStrip } from '@/components/workspace/fleet/fleet-blocker-strip';
import { FleetDocumentsSection } from '@/components/workspace/fleet/fleet-documents-section';
import { FleetDvirSection } from '@/components/workspace/fleet/fleet-dvir-section';
import { FleetInspectionsSection } from '@/components/workspace/fleet/fleet-inspections-section';
import { FleetMaintenanceSection } from '@/components/workspace/fleet/fleet-maintenance-section';
import { SafetyLockoutBanner } from '@/components/workspace/fleet/safety-lockout-banner';
import { FleetAssetProfile } from './detail-pane/fleet-asset-profile';
import { FleetCurrentOperation } from './detail-pane/fleet-current-operation';
import { FleetDetailDialogs } from './detail-pane/fleet-detail-dialogs';
import { FleetDetailHeader } from './detail-pane/fleet-detail-header';
import type { FleetDetailPaneProps } from './detail-pane/fleet-detail-pane-helpers';
import { FleetDetailTabs } from './detail-pane/fleet-detail-tabs';
import { FleetStatusPanel } from './detail-pane/fleet-status-panel';
import { useFleetDetailPane } from './detail-pane/use-fleet-detail-pane';

export type { FleetDetailPaneProps } from './detail-pane/fleet-detail-pane-helpers';

export function FleetDetailPane(props: FleetDetailPaneProps) {
    const state = useFleetDetailPane(props);
    const {
        asset,
        capabilities,
        onBackToList,
        activeTab,
        setActiveTab,
        inspectionRequest,
        setInspectionRequest,
        showDvirModal,
        setShowDvirModal,
        selectedDvir,
        setSelectedDvir,
        statusSuccessMessage,
        primaryBlockerAction,
    } = state;

    return (
        <SectionCard
            elevation={2}
            className="@container flex min-h-0 flex-col gap-4 p-4 md:p-5 lg:h-full lg:flex-1 lg:overflow-hidden [&>*]:shrink-0"
        >
            {onBackToList && (
                <div className="pb-2 lg:hidden">
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={onBackToList}
                        className="inline-flex items-center gap-1.5"
                    >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        Back to fleet list
                    </Button>
                </div>
            )}

            <FleetDetailHeader state={state} />

            <FleetBlockerStrip
                asset={asset}
                capabilities={capabilities}
                firstFixInHeader={primaryBlockerAction !== null}
                onOpenTab={setActiveTab}
                onRecordInspection={() => {
                    setActiveTab('inspections');
                    setInspectionRequest((count) => count + 1);
                }}
            />

            {statusSuccessMessage && activeTab !== 'status' && (
                <InlineNotice tone="success" title={statusSuccessMessage} />
            )}

            <FleetDetailDialogs state={state} />

            <FleetDetailTabs state={state} />

            <div
                className="min-h-0 space-y-6 pt-1 lg:flex-1 lg:shrink! lg:overflow-y-auto lg:overscroll-contain"
                role="region"
                aria-label="Asset detail content"
                tabIndex={0}
            >
                {/* Safety Lockout Alert Banner */}
                {asset.lockout?.is_locked_out && (
                    <SafetyLockoutBanner
                        lockout={asset.lockout}
                        assetId={asset.id}
                        assetCode={asset.code}
                        asset={asset}
                        canMaintain={capabilities.maintain_asset}
                        maintenanceWorkOrders={asset.maintenance_work_orders}
                    />
                )}

                {/* Overview */}
                <div
                    hidden={activeTab !== 'overview'}
                    role="tabpanel"
                    id={`asset-tabpanel-overview-${asset.id}`}
                    aria-labelledby={`asset-tab-overview-${asset.id}`}
                    className="space-y-8"
                >
                    <FleetCurrentOperation state={state} />

                    {capabilities.view_asset_reports && (
                        <AssetUtilizationSection key={asset.id} asset={asset} />
                    )}

                    <FleetAssetProfile state={state} />
                </div>

                <FleetStatusPanel state={state} />

                <div
                    hidden={activeTab !== 'inspections'}
                    role="tabpanel"
                    id={`asset-tabpanel-inspections-${asset.id}`}
                    aria-labelledby={`asset-tab-inspections-${asset.id}`}
                >
                    <FleetInspectionsSection
                        key={asset.id}
                        asset={asset}
                        canInspect={capabilities.inspect_asset}
                        openFormRequest={inspectionRequest}
                    />
                </div>

                <div
                    hidden={activeTab !== 'maintenance'}
                    role="tabpanel"
                    id={`asset-tabpanel-maintenance-${asset.id}`}
                    aria-labelledby={`asset-tab-maintenance-${asset.id}`}
                >
                    <FleetMaintenanceSection
                        asset={asset}
                        canMaintain={capabilities.maintain_asset}
                    />
                </div>

                <div
                    hidden={activeTab !== 'documents'}
                    role="tabpanel"
                    id={`asset-tabpanel-documents-${asset.id}`}
                    aria-labelledby={`asset-tab-documents-${asset.id}`}
                >
                    <FleetDocumentsSection
                        asset={asset}
                        canManage={capabilities.update_asset_status}
                    />
                </div>

                <div
                    hidden={activeTab !== 'dvir'}
                    role="tabpanel"
                    id={`asset-tabpanel-dvir-${asset.id}`}
                    aria-labelledby={`asset-tab-dvir-${asset.id}`}
                >
                    <FleetDvirSection
                        key={asset.id}
                        asset={asset}
                        onViewDvir={(dvir) => {
                            setSelectedDvir(dvir);
                            setShowDvirModal(true);
                        }}
                    />
                </div>

                {capabilities.view_tracking && (
                    <div
                        hidden={activeTab !== 'trips'}
                        role="tabpanel"
                        id={`asset-tabpanel-trips-${asset.id}`}
                        aria-labelledby={`asset-tab-trips-${asset.id}`}
                    >
                        {activeTab === 'trips' && (
                            <AssetTripHistorySection
                                key={asset.id}
                                asset={asset}
                            />
                        )}
                    </div>
                )}
            </div>

            {(selectedDvir || asset.latest_dvir) && (
                <DvirWalkaroundModal
                    isOpen={showDvirModal}
                    onClose={() => {
                        setShowDvirModal(false);
                        setSelectedDvir(null);
                    }}
                    dvir={(selectedDvir || asset.latest_dvir)!}
                    assetCode={asset.code}
                    assetName={asset.name}
                    isLockedOut={asset.lockout?.is_locked_out}
                    lockoutReason={asset.lockout?.lockout_reason}
                />
            )}
        </SectionCard>
    );
}
