import {
    CalendarClock,
    FileBarChart,
    MapPin,
    Radio,
    ShieldAlert,
    ShieldCheck,
    Wrench,
} from 'lucide-react';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { FleetPill } from '@/components/workspace/fleet/fleet-detail-primitives';
import {
    getFleetLocationFreshnessLabel,
    hasLocationCoordinates,
} from '@/components/workspace/fleet/fleet-location-labels';
import { FleetQuickActionToolbar } from '@/components/workspace/fleet/fleet-quick-action-toolbar';
import { resolveAssetDisplayStatus } from '@/components/workspace/resource-schedule-status';
import { formatDateTime } from '@/lib/formatters';
import type { FleetDetailPaneState } from './use-fleet-detail-pane';

export function FleetDetailHeader({ state }: { state: FleetDetailPaneState }) {
    const {
        asset,
        assetLocation,
        capabilities,
        onViewFullTracking,
        canOpenWeeklyReport,
        setActiveTab,
        setShowDvirModal,
        setSelectedDvir,
        setShowStatusModal,
        setShowLockdownModal,
        setShowReleaseUnitLinkModal,
        setReleaseLinkReason,
        setReleaseLinkError,
        releaseUnitLinkTriggerRef,
        setShowOverrideReleaseModal,
        setOverrideReleaseError,
        lockdownTriggerRef,
        hasFreshLocation,
        canOverrideRelease,
        dispatchabilityState,
        primaryBlockerAction,
        assetCategoryLabel,
        displayLocation,
    } = state;

    return (
        <>
            {/* Side by side only when the actions leave the name and position room. */}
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
                        <h2 className="min-w-0 text-base font-medium text-ink-soft">
                            {asset.name}
                        </h2>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                        <CanonicalStatusBadge
                            status={resolveAssetDisplayStatus(asset)}
                            variant="soft"
                            size="sm"
                            presentation="pill"
                        />
                        {asset.dispatch_occupancy && (
                            <FleetPill
                                tone={
                                    asset.dispatch_occupancy.state ===
                                    'tentative'
                                        ? 'warning'
                                        : 'brand'
                                }
                                icon={CalendarClock}
                            >
                                {asset.dispatch_occupancy.job.reference} ·{' '}
                                {asset.dispatch_occupancy.job.status.label} ·{' '}
                                {formatDateTime(
                                    asset.dispatch_occupancy.job
                                        .scheduled_start,
                                )}
                                {asset.dispatch_occupancy.open_jobs_count > 1
                                    ? ` (+${asset.dispatch_occupancy.open_jobs_count - 1} more)`
                                    : ''}
                            </FleetPill>
                        )}
                        {dispatchabilityState === 'ready' ? (
                            <FleetPill tone="success" icon={ShieldCheck}>
                                Ready for dispatch
                            </FleetPill>
                        ) : dispatchabilityState === 'blocking_work_orders' ? (
                            <FleetPill tone="danger" icon={Wrench}>
                                {asset.blocking_work_orders_count} blocking work
                                order
                                {asset.blocking_work_orders_count > 1
                                    ? 's'
                                    : ''}
                            </FleetPill>
                        ) : dispatchabilityState ===
                          'preventive_maintenance_overdue' ? (
                            <FleetPill tone="warning" icon={CalendarClock}>
                                Preventive maintenance overdue
                            </FleetPill>
                        ) : dispatchabilityState === 'inspection_required' ? (
                            <FleetPill tone="warning" icon={ShieldAlert}>
                                Inspection required before dispatch
                            </FleetPill>
                        ) : null}
                        {assetLocation &&
                            (hasFreshLocation ? (
                                <FleetPill tone="success" icon={Radio}>
                                    {getFleetLocationFreshnessLabel(
                                        assetLocation,
                                    )}
                                </FleetPill>
                            ) : (
                                <FleetPill tone="neutral" dot>
                                    {getFleetLocationFreshnessLabel(
                                        assetLocation,
                                    )}
                                </FleetPill>
                            ))}
                    </div>

                    <p className="mt-3 flex min-w-0 items-start gap-1.5 text-sm text-ink-soft">
                        <MapPin
                            className="mt-0.5 h-4 w-4 shrink-0 text-ink-soft"
                            aria-hidden="true"
                        />
                        {assetLocation &&
                        hasLocationCoordinates(assetLocation) ? (
                            <span className="min-w-0">
                                <span className="text-ink-soft">
                                    {hasFreshLocation
                                        ? 'Current position'
                                        : 'Last known location'}
                                    :{' '}
                                </span>
                                <span className="font-medium text-ink">
                                    {displayLocation}
                                </span>
                            </span>
                        ) : (
                            <span className="min-w-0">
                                <span className="sr-only">Location: </span>
                                <span className="font-medium text-ink">
                                    {assetLocation?.recorded_location ??
                                        asset.location ??
                                        'Location not recorded'}
                                </span>
                            </span>
                        )}
                    </p>

                    {canOpenWeeklyReport && (
                        <a
                            href={`/operations?view=reports&report=asset&asset_id=${asset.id}`}
                            className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-ink underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden lg:min-h-0"
                        >
                            <FileBarChart
                                className="h-4 w-4"
                                aria-hidden="true"
                            />
                            Weekly report: fuel, personnel &amp; jobs
                        </a>
                    )}
                </div>

                <FleetQuickActionToolbar
                    asset={asset}
                    assetLocation={assetLocation}
                    capabilities={capabilities}
                    primaryBlockerAction={primaryBlockerAction}
                    canOverrideRelease={canOverrideRelease}
                    onSelectTab={setActiveTab}
                    onOpenStatusChange={() => setShowStatusModal(true)}
                    onOpenLockdown={() => setShowLockdownModal(true)}
                    onOpenReleaseUnitLink={() => {
                        setReleaseLinkReason('');
                        setReleaseLinkError(null);
                        setShowReleaseUnitLinkModal(true);
                    }}
                    onOpenOverrideRelease={() => {
                        setOverrideReleaseError(null);
                        setShowOverrideReleaseModal(true);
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
