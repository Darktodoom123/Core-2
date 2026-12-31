import { ActiveSosMark } from '@/components/sos/active-sos';
import { FleetQuickActionToolbar } from '@/components/workspace/fleet/fleet-quick-action-toolbar';
import type { FleetDetailPaneState } from './use-fleet-detail-pane';

export function FleetDetailHeader({ state }: { state: FleetDetailPaneState }) {
    const {
        asset,
        assetLocation,
        capabilities,
        onViewFullTracking,
        setShowDvirModal,
        setSelectedDvir,
        setShowStatusModal,
        setShowLockdownModal,
        setShowReleaseUnitLinkModal,
        setReleaseLinkReason,
        setReleaseLinkError,
        releaseUnitLinkTriggerRef,
        lockdownTriggerRef,
        assetCategoryLabel,
        nextStep,
        recordInspection,
        headingRef,
    } = state;

    return (
        <>
            {/* Side by side only when the actions leave the name room. */}
            <div className="flex flex-col items-stretch gap-4 @3xl:flex-row @3xl:items-start @3xl:justify-between">
                <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-ink-soft">
                        {assetCategoryLabel}
                        {asset.subtype ? ` · ${asset.subtype}` : ''}
                    </p>
                    <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                        <span className="text-2xl font-bold tracking-tight whitespace-nowrap text-ink tabular-nums">
                            {asset.code}
                        </span>
                        <h2
                            ref={headingRef}
                            tabIndex={-1}
                            className="min-w-0 rounded-sm text-base font-medium text-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        >
                            {asset.name}
                        </h2>
                    </div>

                    <ActiveSosMark
                        assetId={asset.id}
                        jobId={asset.dispatch_occupancy?.job.id}
                    />
                </div>

                <FleetQuickActionToolbar
                    asset={asset}
                    assetLocation={assetLocation}
                    capabilities={capabilities}
                    nextStep={nextStep}
                    onRecordInspection={recordInspection}
                    onOpenStatusChange={() => setShowStatusModal(true)}
                    onOpenLockdown={() => setShowLockdownModal(true)}
                    onOpenReleaseUnitLink={() => {
                        setReleaseLinkReason('');
                        setReleaseLinkError(null);
                        setShowReleaseUnitLinkModal(true);
                    }}
                    onViewFullTracking={onViewFullTracking}
                    onViewDvir={() => {
                        setSelectedDvir(asset.latest_dvir ?? null);
                        setShowDvirModal(true);
                    }}
                    lockdownTriggerRef={lockdownTriggerRef}
                    releaseUnitLinkTriggerRef={releaseUnitLinkTriggerRef}
                    className="w-full @3xl:w-auto @3xl:justify-end"
                />
            </div>
        </>
    );
}
