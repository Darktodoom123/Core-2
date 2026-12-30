import { ArrowLeft } from 'lucide-react';
import { Button, InlineNotice, SectionCard } from '@/components/ui';
import { AssetTripHistorySection } from '@/components/workspace/fleet/asset-trip-history-section';
import { DvirWalkaroundModal } from '@/components/workspace/fleet/dvir-walkaround-modal';
import { FleetBlockerStrip } from '@/components/workspace/fleet/fleet-blocker-strip';
import { FleetDocumentsSection } from '@/components/workspace/fleet/fleet-documents-section';
import { FleetDvirSection } from '@/components/workspace/fleet/fleet-dvir-section';
import { FleetFactGrid } from '@/components/workspace/fleet/fleet-fact-grid';
import { FleetInspectionsSection } from '@/components/workspace/fleet/fleet-inspections-section';
import { FleetMaintenanceSection } from '@/components/workspace/fleet/fleet-maintenance-section';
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
        openTab,
        recordInspection,
        inspectionRequest,
        inspectionType,
        showDvirModal,
        setShowDvirModal,
        selectedDvir,
        setSelectedDvir,
        statusSuccessMessage,
        nextStep,
        takeNextStep,
        nextStepRef,
        focusNextStep,
        canRelease,
        setReleaseDialogAssetId,
        location,
        place,
        canOpenWeeklyReport,
    } = state;

    return (
        <SectionCard
            elevation={2}
            className="@container flex min-h-0 flex-col p-0 lg:h-full lg:flex-1 lg:overflow-hidden"
        >
            <div className="flex shrink-0 flex-col gap-4 px-4 pt-4 md:px-5 md:pt-5">
                {onBackToList && (
                    <div className="lg:hidden">
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={onBackToList}
                            className="inline-flex items-center gap-1.5"
                        >
                            <ArrowLeft
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                            />
                            Back
                        </Button>
                    </div>
                )}

                <FleetDetailHeader state={state} />
            </div>
            <div
                className="flex min-h-0 flex-col gap-4 p-4 md:p-5 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain [&>*]:shrink-0"
                role="region"
                aria-label="Asset detail content"
                tabIndex={0}
            >
                <FleetBlockerStrip
                    asset={asset}
                    capabilities={capabilities}
                    nextStep={
                        nextStep && {
                            label: nextStep.label,
                            onClick: () => takeNextStep(nextStep),
                        }
                    }
                    nextStepRef={nextStepRef}
                    onRelease={
                        canRelease &&
                        asset.lockout?.is_locked_out &&
                        nextStep?.kind !== 'release'
                            ? () => setReleaseDialogAssetId(asset.id)
                            : undefined
                    }
                    onOpenTab={openTab}
                    onRecordInspection={recordInspection}
                />

                {statusSuccessMessage && activeTab !== 'status' && (
                    <InlineNotice tone="success" title={statusSuccessMessage} />
                )}

                <FleetFactGrid
                    asset={asset}
                    location={location}
                    place={place}
                    weeklyReportHref={
                        canOpenWeeklyReport
                            ? `/operations?view=reports&report=asset&asset_id=${asset.id}`
                            : null
                    }
                />

                <FleetDetailDialogs state={state} />

                <FleetDetailTabs state={state} />

                {/* Overview */}
                <div
                    hidden={activeTab !== 'overview'}
                    role="tabpanel"
                    id={`asset-tabpanel-overview-${asset.id}`}
                    aria-labelledby={`asset-tab-overview-${asset.id}`}
                    className="space-y-8"
                >
                    <FleetCurrentOperation state={state} />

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
                        openFormType={inspectionType}
                        isActive={activeTab === 'inspections'}
                        onSaved={focusNextStep}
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
                        onStepSaved={focusNextStep}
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
