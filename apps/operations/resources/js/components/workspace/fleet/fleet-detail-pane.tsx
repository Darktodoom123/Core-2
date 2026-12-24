import { router, usePage } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowLeft,
    CalendarClock,
    CheckCircle2,
    ClipboardCheck,
    ClipboardList,
    Clock3,
    ExternalLink,
    FileBarChart,
    FileText,
    Gauge,
    MapPin,
    Radio,
    Route,
    ShieldAlert,
    ShieldCheck,
    Wrench,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import React, { useEffect, useId, useRef, useState } from 'react';
import {
    BreakGlassDialog,
    Button,
    InlineNotice,
    Modal,
    SectionCard,
} from '@/components/ui';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { AssetTripHistorySection } from '@/components/workspace/fleet/asset-trip-history-section';
import { AssetUtilizationSection } from '@/components/workspace/fleet/asset-utilization-section';
import { DvirWalkaroundModal } from '@/components/workspace/fleet/dvir-walkaround-modal';
import { getFleetAssetCategoryLabel } from '@/components/workspace/fleet/fleet-asset-classification';
import { FleetBlockerStrip } from '@/components/workspace/fleet/fleet-blocker-strip';
import {
    FleetPill,
    FleetSectionHeader,
} from '@/components/workspace/fleet/fleet-detail-primitives';
import { getFleetDispatchabilityState } from '@/components/workspace/fleet/fleet-dispatchability';
import { FleetDocumentsSection } from '@/components/workspace/fleet/fleet-documents-section';
import { FleetDvirSection } from '@/components/workspace/fleet/fleet-dvir-section';
import { FleetInspectionsSection } from '@/components/workspace/fleet/fleet-inspections-section';
import {
    getFleetLocationFreshnessLabel,
    hasLocationCoordinates,
} from '@/components/workspace/fleet/fleet-location-labels';
import { FleetMaintenanceSection } from '@/components/workspace/fleet/fleet-maintenance-section';
import { FleetQuickActionToolbar } from '@/components/workspace/fleet/fleet-quick-action-toolbar';
import type { FleetPrimaryBlockerAction } from '@/components/workspace/fleet/fleet-quick-action-toolbar';
import { presentFleetSpecifications } from '@/components/workspace/fleet/fleet-specifications';
import {
    FleetStatusForm,
    FleetStatusModal,
} from '@/components/workspace/fleet/fleet-status-form';
import { HosDutyBadge } from '@/components/workspace/fleet/hos-duty-badge';
import { SafetyLockdownDialog } from '@/components/workspace/fleet/safety-lockdown-dialog';
import { SafetyLockoutBanner } from '@/components/workspace/fleet/safety-lockout-banner';
import { resolveAssetDisplayStatus } from '@/components/workspace/resource-schedule-status';
import { formatDate, formatDateTime, humanize } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import { usePreciseLocation } from '@/services/reverse-geocoder';
import type {
    AssetViewModel,
    DvirInspectionViewModel,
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

const DETAIL_TABS = [
    'overview',
    'status',
    'inspections',
    'maintenance',
    'documents',
    'dvir',
    'trips',
] as const;

type DetailTab = (typeof DETAIL_TABS)[number];

function formatDurationMinutes(minutes: number | null | undefined): string {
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

function formatRecordedAt(value: string | null | undefined): string {
    return value
        ? formatDateTime(value, 'Time unavailable')
        : 'Time unavailable';
}

function inspectionResultLabel(result: string): string {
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

function isWorkOrderPostRepairVerified(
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

export function FleetDetailPane({
    asset,
    assetLocation,
    activeSosIncidents,
    capabilities,
    onViewFullTracking,
    onBackToList,
    onPrimaryBlockerChange,
}: FleetDetailPaneProps) {
    const page = usePage<{
        navigation?: Array<{ id?: string; key?: string }>;
        auth?: { role?: string | null };
    }>();
    const navigationItems = page?.props?.navigation;
    const reportsInNavigation = Array.isArray(navigationItems)
        ? navigationItems.some(
              (item) => item.id === 'reports' || item.key === 'reports',
          )
        : page?.props?.auth?.role !== 'system_administrator';
    const canOpenWeeklyReport = Boolean(
        capabilities.view_asset_reports && reportsInNavigation,
    );
    const [activeTab, setActiveTab] = useState<DetailTab>('overview');
    const [inspectionRequest, setInspectionRequest] = useState(0);

    const [showDvirModal, setShowDvirModal] = useState(false);
    const [selectedDvir, setSelectedDvir] = useState<
        | NonNullable<AssetViewModel['latest_dvir']>
        | DvirInspectionViewModel
        | null
    >(null);
    const [showStatusModal, setShowStatusModal] = useState(false);
    const [statusSuccessMessage, setStatusSuccessMessage] = useState<
        string | null
    >(null);
    const [showLockdownModal, setShowLockdownModal] = useState(false);
    const [showReleaseUnitLinkModal, setShowReleaseUnitLinkModal] =
        useState(false);
    const [releaseLinkReason, setReleaseLinkReason] = useState('');
    const [releaseLinkError, setReleaseLinkError] = useState<string | null>(
        null,
    );
    const [releaseLinkBusy, setReleaseLinkBusy] = useState(false);
    const releaseLinkReasonId = useId();
    const releaseLinkErrorId = useId();
    const releaseLinkTextareaRef = useRef<HTMLTextAreaElement | null>(null);
    const releaseUnitLinkTriggerRef = useRef<HTMLButtonElement | null>(null);
    const [showOverrideReleaseModal, setShowOverrideReleaseModal] =
        useState(false);
    const [overrideReleaseBusy, setOverrideReleaseBusy] = useState(false);
    const [overrideReleaseError, setOverrideReleaseError] = useState<
        string | null
    >(null);
    const lockdownTriggerRef = useRef<HTMLButtonElement | null>(null);
    const tabRefs = useRef<
        Partial<Record<DetailTab, HTMLButtonElement | null>>
    >({});
    const tabListRef = useRef<HTMLDivElement | null>(null);

    const hasFreshLocation =
        assetLocation &&
        hasLocationCoordinates(assetLocation) &&
        assetLocation.freshness_status === 'fresh';
    const hasActiveSos =
        activeSosIncidents !== undefined
            ? activeSosIncidents.length > 0
            : undefined;
    const activeBlockingOrder =
        asset.maintenance_work_orders.find(
            (order) => order.dispatch_blocking && !order.released_at,
        ) ?? null;
    const blockingWorkOrderId =
        activeBlockingOrder?.id ??
        asset.lockout?.blocking_work_order_id ??
        null;
    const activeOrderVerified = activeBlockingOrder
        ? isWorkOrderPostRepairVerified(activeBlockingOrder, asset)
        : false;
    const canOverrideRelease = Boolean(
        capabilities.maintain_asset &&
        blockingWorkOrderId !== null &&
        (!activeBlockingOrder || !activeOrderVerified),
    );
    const dispatchabilityState = getFleetDispatchabilityState(asset);

    const primaryBlockerAction: FleetPrimaryBlockerAction | null = (() => {
        if (asset.is_dispatchable) {
            return null;
        }

        const blockers = asset.dispatchability?.blockers ?? [];
        const firstBlocker =
            blockers[0] ??
            (asset.permit_compliance?.blocks_dispatch
                ? {
                      code: 'permit',
                      label: 'Required permit is not valid',
                      detail: '',
                  }
                : null);

        if (!firstBlocker) {
            return null;
        }

        switch (firstBlocker.code) {
            case 'inspection':
                return capabilities.inspect_asset
                    ? {
                          label: 'Record inspection',
                          onClick: () => {
                              setActiveTab('inspections');
                              setInspectionRequest((count) => count + 1);
                          },
                      }
                    : null;
            case 'maintenance':
                if (!capabilities.maintain_asset) {
                    return null;
                }

                if (!activeBlockingOrder) {
                    return {
                        label: 'Open work order',
                        onClick: () => setActiveTab('maintenance'),
                    };
                }

                if (!activeBlockingOrder.completed_at) {
                    return {
                        label: 'Complete repair',
                        onClick: () => setActiveTab('maintenance'),
                    };
                }

                if (!activeOrderVerified) {
                    return capabilities.inspect_asset
                        ? {
                              label: 'Record post-repair inspection',
                              onClick: () => {
                                  setActiveTab('inspections');
                                  setInspectionRequest((count) => count + 1);
                              },
                          }
                        : {
                              label: 'Release to service',
                              onClick: () => setActiveTab('maintenance'),
                          };
                }

                return {
                    label: 'Release to service',
                    onClick: () => setActiveTab('maintenance'),
                };
            case 'preventive_maintenance':
                return {
                    label: 'View work orders',
                    onClick: () => setActiveTab('maintenance'),
                };
            case 'permit':
                return capabilities.update_asset_status
                    ? {
                          label: 'Add permit',
                          onClick: () => setActiveTab('documents'),
                      }
                    : null;
            default:
                return capabilities.update_asset_status
                    ? {
                          label: 'Change status',
                          onClick: () => setShowStatusModal(true),
                          opensStatusChange: true,
                      }
                    : null;
        }
    })();
    const assetCategoryLabel = getFleetAssetCategoryLabel(asset);
    const specificationPresentation = presentFleetSpecifications(
        asset.specifications,
    );
    const inspectionCount = asset.inspections_count ?? null;
    const dvirInspectionCount = asset.dvir_inspections_count ?? null;
    const maintenanceWorkOrdersCount =
        asset.maintenance_work_orders_count ?? null;
    const documentsCount = asset.documents_count ?? null;
    const preciseLocation = usePreciseLocation(assetLocation);
    const locationReportedAt =
        assetLocation?.captured_at ?? assetLocation?.received_at;
    const locationFreshnessLabel = assetLocation
        ? getFleetLocationFreshnessLabel(assetLocation)
        : null;
    const latestWorkshopCheck = asset.inspections.find(
        (inspection) => inspection.completed_at !== null,
    );
    const durationBreakdown: Array<[string, number | null | undefined]> =
        asset.hos
            ? [
                  ['Operating', asset.hos.operating_minutes],
                  ['Driving', asset.hos.driving_minutes],
                  ['Standby', asset.hos.standby_minutes],
                  ['Breaks', asset.hos.break_minutes],
              ]
            : [];
    const dutyHistory = asset.hos?.duty_history ?? [];
    const equipmentUsage = asset.hos?.equipment_usage ?? null;
    const recentDutyHistory = dutyHistory.slice(-6).reverse();
    const displayLocation = preciseLocation.startsWith('GPS ')
        ? 'Location unavailable'
        : preciseLocation;
    const detailTabs: Array<{
        id: DetailTab;
        icon: LucideIcon;
        label: string;
        fullLabel?: string;
        count: number | null;
        countTone?: 'danger';
    }> = [
        {
            id: 'overview',
            icon: Gauge,
            label: 'Overview',
            fullLabel: 'Overview & Specs',
            count: null,
        },
        {
            id: 'status',
            icon: ShieldCheck,
            label: 'Readiness',
            fullLabel: 'Readiness & Status',
            count: null,
        },
        {
            id: 'inspections',
            icon: ClipboardCheck,
            label: 'Inspections',
            count: inspectionCount,
        },
        {
            id: 'maintenance',
            icon: Wrench,
            label: 'Work orders',
            count: maintenanceWorkOrdersCount,
            countTone:
                asset.blocking_work_orders_count > 0 ? 'danger' : undefined,
        },
        {
            id: 'documents',
            icon: FileText,
            label: 'Permits',
            fullLabel: 'Permits & Compliance',
            count: documentsCount,
            countTone: asset.permit_compliance?.blocks_dispatch
                ? 'danger'
                : undefined,
        },
        {
            id: 'dvir',
            icon: ClipboardList,
            label: 'DVIR',
            count: dvirInspectionCount,
            countTone:
                (asset.latest_dvir?.critical_defects_count ?? 0) > 0
                    ? 'danger'
                    : undefined,
        },
        // Trip history reads tracking data, so it is shown only to users who may view tracking.
        ...(capabilities.view_tracking
            ? [
                  {
                      id: 'trips' as const,
                      icon: Route,
                      label: 'Trips',
                      fullLabel: 'Trip history',
                      count: null,
                  },
              ]
            : []),
    ];

    // Keep the selected tab visible when the bar scrolls on narrow panes.
    useEffect(() => {
        const handleHeaderInspection = () => {
            if (!capabilities.inspect_asset) {
                return;
            }

            setActiveTab('inspections');
            setInspectionRequest((count) => count + 1);
        };

        window.addEventListener(
            'core2:fleet-record-inspection',
            handleHeaderInspection,
        );

        return () =>
            window.removeEventListener(
                'core2:fleet-record-inspection',
                handleHeaderInspection,
            );
    }, [capabilities.inspect_asset]);

    const hasPrimaryBlocker = primaryBlockerAction !== null;

    useEffect(() => {
        onPrimaryBlockerChange?.(hasPrimaryBlocker);

        return () => onPrimaryBlockerChange?.(false);
    }, [hasPrimaryBlocker, onPrimaryBlockerChange]);

    useEffect(() => {
        const list = tabListRef.current;
        const tab = tabRefs.current[activeTab];

        if (!list || !tab) {
            return;
        }

        const tabStart = tab.offsetLeft - list.offsetLeft;
        const tabEnd = tabStart + tab.offsetWidth;

        if (tabStart < list.scrollLeft) {
            list.scrollTo({ left: tabStart - 16, behavior: 'smooth' });
        } else if (tabEnd > list.scrollLeft + list.clientWidth) {
            list.scrollTo({
                left: tabEnd - list.clientWidth + 16,
                behavior: 'smooth',
            });
        }
    }, [activeTab]);

    const handleCloseLockdownModal = () => {
        setShowLockdownModal(false);
        lockdownTriggerRef.current?.focus();
    };

    const handleCloseReleaseUnitLinkModal = () => {
        if (releaseLinkBusy) {
            return;
        }

        setShowReleaseUnitLinkModal(false);
        setReleaseLinkError(null);
        setReleaseLinkReason('');
        releaseUnitLinkTriggerRef.current?.focus();
    };

    const handleReleaseUnitLinkSubmit = (
        event: React.FormEvent<HTMLFormElement>,
    ) => {
        event.preventDefault();

        if (releaseLinkBusy) {
            return;
        }

        const trimmed = releaseLinkReason.trim();

        if (trimmed.length < 6) {
            setReleaseLinkError('Enter a reason of at least 6 characters.');
            releaseLinkTextareaRef.current?.focus();

            return;
        }

        setReleaseLinkBusy(true);
        setReleaseLinkError(null);
        router.post(
            `/operations/admin/assets/${asset.id}/release-unit-link`,
            { reason: trimmed },
            {
                preserveScroll: true,
                preserveState: true,
                onSuccess: () => {
                    setShowReleaseUnitLinkModal(false);
                    setReleaseLinkReason('');
                    setReleaseLinkError(null);
                    releaseUnitLinkTriggerRef.current?.focus();
                },
                onError: (errors) => {
                    const record = errors as Record<string, string | undefined>;
                    setReleaseLinkError(
                        record.reason ??
                            record.message ??
                            Object.values(record).find(Boolean) ??
                            'Could not force-release this unit link.',
                    );
                    releaseLinkTextareaRef.current?.focus();
                },
                onFinish: () => setReleaseLinkBusy(false),
            },
        );
    };

    const handleTabKeyDown = (
        event: ReactKeyboardEvent<HTMLButtonElement>,
        currentTab: DetailTab,
    ) => {
        // Only the tabs rendered for this user, so arrow keys never land on a hidden tab.
        const visibleTabIds = DETAIL_TABS.filter((id) =>
            detailTabs.some((tab) => tab.id === id),
        );
        const currentIndex = visibleTabIds.indexOf(currentTab);
        let nextIndex: number | null = null;

        if (event.key === 'ArrowRight') {
            nextIndex = (currentIndex + 1) % visibleTabIds.length;
        } else if (event.key === 'ArrowLeft') {
            nextIndex =
                (currentIndex - 1 + visibleTabIds.length) %
                visibleTabIds.length;
        } else if (event.key === 'Home') {
            nextIndex = 0;
        } else if (event.key === 'End') {
            nextIndex = visibleTabIds.length - 1;
        }

        if (nextIndex === null) {
            return;
        }

        event.preventDefault();
        const nextTab = visibleTabIds[nextIndex];
        setActiveTab(nextTab);
        tabRefs.current[nextTab]?.focus();
    };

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

            {showLockdownModal && (
                <SafetyLockdownDialog
                    asset={asset}
                    hasActiveSos={hasActiveSos}
                    onClose={handleCloseLockdownModal}
                />
            )}

            <Modal
                open={showReleaseUnitLinkModal}
                onClose={handleCloseReleaseUnitLinkModal}
                title={`Force-release unit link for ${asset.code}?`}
                description="Releases the operator's active physical unit link without modifying asset status or ending active dispatches. Recorded in the audit trail."
                size="sm"
                closeOnBackdrop={!releaseLinkBusy}
                closeOnEscape={!releaseLinkBusy}
                footer={
                    <div className="flex w-full justify-end gap-2">
                        <Button
                            type="button"
                            variant="secondary"
                            disabled={releaseLinkBusy}
                            onClick={handleCloseReleaseUnitLinkModal}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            form={`release-unit-link-form-${asset.id}`}
                            variant="primary"
                            disabled={releaseLinkBusy}
                        >
                            {releaseLinkBusy
                                ? 'Releasing…'
                                : 'Force-release unit link'}
                        </Button>
                    </div>
                }
            >
                <form
                    id={`release-unit-link-form-${asset.id}`}
                    onSubmit={handleReleaseUnitLinkSubmit}
                    noValidate
                    className="space-y-3"
                >
                    {asset.open_unit_link && (
                        <div className="rounded-lg border border-line bg-surface-subtle p-3 text-xs text-ink-soft">
                            <p className="font-semibold text-ink">
                                Linked operator:{' '}
                                {asset.open_unit_link.operator_name ??
                                    `Operator #${asset.open_unit_link.user_id}`}
                            </p>
                            <p className="mt-1">
                                Linked{' '}
                                {formatRecordedAt(
                                    asset.open_unit_link.linked_at,
                                )}
                                {asset.open_unit_link.dispatch_job_id !== null
                                    ? ` · Dispatch #${asset.open_unit_link.dispatch_job_id}`
                                    : ''}
                            </p>
                        </div>
                    )}
                    <div className="space-y-1.5">
                        <label
                            htmlFor={releaseLinkReasonId}
                            className="block text-xs font-semibold text-ink"
                        >
                            Reason (required, min 6 characters)
                        </label>
                        <textarea
                            ref={releaseLinkTextareaRef}
                            id={releaseLinkReasonId}
                            name="reason"
                            rows={3}
                            required
                            minLength={6}
                            maxLength={500}
                            value={releaseLinkReason}
                            aria-invalid={releaseLinkError ? 'true' : undefined}
                            aria-describedby={
                                releaseLinkError
                                    ? releaseLinkErrorId
                                    : undefined
                            }
                            onChange={(event) => {
                                setReleaseLinkReason(event.target.value);

                                if (releaseLinkError) {
                                    setReleaseLinkError(null);
                                }
                            }}
                            placeholder="Explain why this operator unit link is being released from the office…"
                            className="w-full rounded-lg border border-border-control bg-surface p-2.5 text-sm text-ink placeholder:text-ink-soft focus-visible:border-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        />
                        {releaseLinkError && (
                            <p
                                id={releaseLinkErrorId}
                                role="alert"
                                className="text-xs font-medium text-danger"
                            >
                                {releaseLinkError}
                            </p>
                        )}
                    </div>
                </form>
            </Modal>

            <FleetStatusModal
                key={`status-modal-${asset.id}`}
                asset={asset}
                open={showStatusModal}
                hasActiveSos={hasActiveSos}
                onClose={() => setShowStatusModal(false)}
                onSuccessMessage={setStatusSuccessMessage}
            />

            {showOverrideReleaseModal && blockingWorkOrderId !== null && (
                <BreakGlassDialog
                    open
                    onClose={() => {
                        if (!overrideReleaseBusy) {
                            setShowOverrideReleaseModal(false);
                        }
                    }}
                    title={`Release ${asset.code} without post-repair inspection?`}
                    consequence="This clears the dispatch lockout without a recorded passing post-repair inspection. Your user ID and justification are written to the audit log."
                    impactItems={[
                        `Releases blocking work order #${blockingWorkOrderId} with managerial override.`,
                        `Transitions ${asset.code} toward Ready for Service if no other blocking work orders remain.`,
                        'Audit trail records managerial_override and your reason.',
                    ]}
                    confirmIdentifier={asset.code}
                    identifierLabel={`Type ${asset.code} to confirm`}
                    reasonLabel="Override justification (required)"
                    safeLabel="Keep lockout active"
                    confirmLabel={
                        overrideReleaseBusy
                            ? 'Releasing…'
                            : `Release ${asset.code}`
                    }
                    auditNote="This is audited."
                    busy={overrideReleaseBusy}
                    serverError={overrideReleaseError}
                    hasActiveSos={hasActiveSos}
                    onConfirm={({ reason }) => {
                        if (overrideReleaseBusy) {
                            return;
                        }

                        setOverrideReleaseBusy(true);
                        setOverrideReleaseError(null);
                        router.post(
                            `/operations/maintenance/${blockingWorkOrderId}/release`,
                            {
                                work_performed: [
                                    'Managerial override release without post-repair inspection',
                                ],
                                parts: [],
                                managerial_override: true,
                                override_reason: reason,
                            },
                            {
                                preserveScroll: true,
                                preserveState: true,
                                onSuccess: () =>
                                    setShowOverrideReleaseModal(false),
                                onError: (errors) => {
                                    const record = errors as Record<
                                        string,
                                        string | undefined
                                    >;
                                    setOverrideReleaseError(
                                        record.override_reason ??
                                            record.maintenance ??
                                            record.message ??
                                            Object.values(record).find(
                                                Boolean,
                                            ) ??
                                            'Could not override post-repair release.',
                                    );
                                },
                                onFinish: () => setOverrideReleaseBusy(false),
                            },
                        );
                    }}
                />
            )}

            <div className="relative -mx-4 border-b border-line md:-mx-5">
                <div
                    ref={tabListRef}
                    className="flex min-w-0 scrollbar-none flex-nowrap gap-1 overflow-x-auto overscroll-x-contain [mask-image:linear-gradient(to_right,transparent,black_1rem,black_calc(100%-1rem),transparent)] px-4 md:px-5"
                    role="tablist"
                    aria-label="Asset detail sections"
                    aria-orientation="horizontal"
                >
                    {detailTabs.map((tab) => {
                        const selected = activeTab === tab.id;
                        const Icon = tab.icon;

                        return (
                            <button
                                key={tab.id}
                                type="button"
                                role="tab"
                                id={`asset-tab-${tab.id}-${asset.id}`}
                                aria-selected={selected}
                                tabIndex={selected ? 0 : -1}
                                ref={(element) => {
                                    tabRefs.current[tab.id] = element;
                                }}
                                onClick={() => setActiveTab(tab.id)}
                                onKeyDown={(event) =>
                                    handleTabKeyDown(event, tab.id)
                                }
                                className="relative flex min-h-11 shrink-0 items-center gap-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap text-ink-soft transition-colors after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:border-b-2 after:border-transparent after:content-[''] hover:text-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden focus-visible:ring-inset aria-selected:font-semibold aria-selected:text-ink aria-selected:after:border-brand"
                            >
                                <Icon
                                    className={cn(
                                        'h-4 w-4 shrink-0',
                                        selected ? 'text-ink' : 'text-ink-soft',
                                    )}
                                    aria-hidden="true"
                                />
                                {tab.fullLabel ? (
                                    <>
                                        <span className="@5xl:hidden">
                                            {tab.label}
                                        </span>
                                        <span className="hidden @5xl:inline">
                                            {tab.fullLabel}
                                        </span>
                                    </>
                                ) : (
                                    tab.label
                                )}
                                {tab.count !== null && (
                                    <span
                                        className={cn(
                                            'min-w-5 rounded-full px-1.5 py-0.5 text-center text-[11px] leading-none font-semibold tabular-nums',
                                            tab.countTone === 'danger'
                                                ? 'bg-danger-soft text-danger-strong'
                                                : tab.count > 0
                                                  ? 'bg-surface-subtle text-ink'
                                                  : 'bg-surface-subtle text-ink-soft',
                                        )}
                                    >
                                        {tab.count}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>
            </div>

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
                    <section
                        aria-labelledby={`current-operation-${asset.id}`}
                        className="space-y-4"
                    >
                        <FleetSectionHeader
                            id={`current-operation-${asset.id}`}
                            title="Current operation"
                            description="Accepted field activity and inspection context for this asset."
                            action={
                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-soft">
                                    <Clock3
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                    />
                                    {locationReportedAt
                                        ? `Last reported ${formatRecordedAt(locationReportedAt)}`
                                        : 'No accepted location update'}
                                </span>
                            }
                        />

                        <div className="grid overflow-hidden rounded-xl border border-line @xl:grid-cols-2 @xl:divide-x @xl:divide-line">
                            <div className="min-h-24 p-4">
                                <p className="text-xs font-semibold text-ink-soft">
                                    Operator
                                </p>
                                {asset.active_operator ? (
                                    <div className="mt-2 space-y-2">
                                        <p className="text-sm font-semibold text-ink">
                                            {asset.active_operator.name}
                                        </p>
                                        <p className="text-xs text-ink-soft">
                                            Shift started{' '}
                                            {formatRecordedAt(
                                                asset.active_operator
                                                    .shift_started_at,
                                            )}
                                        </p>
                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-soft">
                                            <span>
                                                {formatDurationMinutes(
                                                    asset.active_operator
                                                        .shift_duration_minutes,
                                                )}{' '}
                                                elapsed
                                            </span>
                                            <span
                                                className={cn(
                                                    'inline-flex items-center gap-1.5 font-medium',
                                                    assetLocation?.sharing_enabled ===
                                                        false
                                                        ? 'text-warning-strong'
                                                        : assetLocation?.freshness_status ===
                                                            'fresh'
                                                          ? 'text-success-strong'
                                                          : 'text-ink-soft',
                                                )}
                                            >
                                                <span
                                                    className={cn(
                                                        'h-1.5 w-1.5 rounded-full',
                                                        assetLocation?.sharing_enabled ===
                                                            false
                                                            ? 'bg-warning-strong'
                                                            : assetLocation?.freshness_status ===
                                                                'fresh'
                                                              ? 'bg-success-strong'
                                                              : 'bg-ink-soft/50',
                                                    )}
                                                    aria-hidden="true"
                                                />
                                                {assetLocation?.sharing_enabled ===
                                                false
                                                    ? 'Location sharing paused'
                                                    : locationReportedAt
                                                      ? `${locationFreshnessLabel ?? 'Location reported'} · ${formatRecordedAt(locationReportedAt)}`
                                                      : 'Location unavailable'}
                                            </span>
                                        </div>
                                        {asset.open_unit_link && (
                                            <p className="border-t border-line pt-2 text-xs text-ink-soft">
                                                Open unit link:{' '}
                                                <span className="font-medium text-ink">
                                                    {asset.open_unit_link
                                                        .operator_name ??
                                                        `Operator #${asset.open_unit_link.user_id}`}
                                                </span>{' '}
                                                · Linked{' '}
                                                {formatRecordedAt(
                                                    asset.open_unit_link
                                                        .linked_at,
                                                )}
                                                {asset.open_unit_link
                                                    .dispatch_job_id !== null
                                                    ? ` · Dispatch #${asset.open_unit_link.dispatch_job_id}`
                                                    : ''}
                                            </p>
                                        )}
                                    </div>
                                ) : asset.open_unit_link ? (
                                    <div className="mt-2 space-y-1.5">
                                        <p className="text-sm font-semibold text-ink">
                                            {asset.open_unit_link
                                                .operator_name ??
                                                `Operator #${asset.open_unit_link.user_id}`}
                                        </p>
                                        <p className="text-xs text-ink-soft">
                                            Unit link open · Linked{' '}
                                            {formatRecordedAt(
                                                asset.open_unit_link.linked_at,
                                            )}
                                            {asset.open_unit_link
                                                .dispatch_job_id !== null
                                                ? ` · Dispatch #${asset.open_unit_link.dispatch_job_id}`
                                                : ''}
                                        </p>
                                        <p className="text-xs text-warning-strong">
                                            No active shift running on this unit
                                            link. Release the link from the
                                            toolbar if the operator has left the
                                            unit.
                                        </p>
                                    </div>
                                ) : (
                                    <div className="mt-2 space-y-1">
                                        <p className="text-sm font-medium text-ink">
                                            No active operator
                                        </p>
                                        <p className="text-xs leading-5 text-ink-soft">
                                            Assignment and field duty are
                                            separate records.
                                        </p>
                                    </div>
                                )}
                            </div>

                            <div className="min-h-24 border-t border-line p-4 @xl:border-t-0">
                                <p className="text-xs font-semibold text-ink-soft">
                                    Duty
                                </p>
                                {asset.hos ? (
                                    <div className="mt-2 space-y-2">
                                        <HosDutyBadge hos={asset.hos} />
                                        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-ink-soft">
                                            <span>
                                                Status since{' '}
                                                {formatRecordedAt(
                                                    asset.hos
                                                        .current_duty_started_at,
                                                )}
                                            </span>
                                            <span>
                                                Accepted{' '}
                                                {formatRecordedAt(
                                                    asset.hos
                                                        .last_accepted_duty_at,
                                                )}
                                            </span>
                                        </div>
                                        <div className="grid grid-cols-2 gap-x-4 gap-y-1 border-t border-line pt-2 text-xs">
                                            <span>
                                                Shift elapsed{' '}
                                                <strong className="font-semibold text-ink">
                                                    {formatDurationMinutes(
                                                        asset.hos
                                                            .shift_elapsed_minutes,
                                                    )}
                                                </strong>
                                            </span>
                                            <span>
                                                Limit counter · operating +
                                                driving{' '}
                                                <strong className="font-semibold text-ink">
                                                    {asset.hos
                                                        .limit_counter_minutes ===
                                                        null ||
                                                    asset.hos
                                                        .limit_counter_minutes ===
                                                        undefined
                                                        ? 'Unavailable'
                                                        : formatDurationMinutes(
                                                              asset.hos
                                                                  .limit_counter_minutes,
                                                          )}
                                                </strong>
                                            </span>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="mt-2 space-y-1">
                                        <p className="text-sm font-medium text-ink">
                                            No active duty
                                        </p>
                                        <p className="text-xs leading-5 text-ink-soft">
                                            Hours unavailable until a
                                            server-accepted shift begins.
                                        </p>
                                    </div>
                                )}
                            </div>
                        </div>

                        {asset.hos && (
                            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line text-xs @xl:grid-cols-4">
                                {durationBreakdown.map(([label, minutes]) => (
                                    <div
                                        key={label}
                                        className="bg-surface px-4 py-3"
                                    >
                                        <p className="text-ink-soft">{label}</p>
                                        <p className="mt-1 text-sm font-semibold text-ink tabular-nums">
                                            {formatDurationMinutes(minutes)}
                                        </p>
                                    </div>
                                ))}
                            </div>
                        )}

                        {asset.hos && (
                            <div className="grid gap-4 border-b border-line pb-6 @2xl:grid-cols-[minmax(0,1.25fr)_minmax(16rem,0.75fr)]">
                                <section
                                    aria-labelledby={`duty-history-heading-${asset.id}`}
                                    className="min-w-0"
                                >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div>
                                            <h4
                                                id={`duty-history-heading-${asset.id}`}
                                                className="text-xs font-semibold text-ink-soft"
                                            >
                                                Duty history
                                            </h4>
                                            <p className="mt-1 text-xs leading-5 text-ink-soft">
                                                Server-accepted transitions
                                                only.
                                            </p>
                                        </div>
                                        {dutyHistory.length > 6 && (
                                            <span className="text-xs text-ink-soft">
                                                Showing latest 6
                                            </span>
                                        )}
                                    </div>
                                    {recentDutyHistory.length > 0 ? (
                                        <ol className="mt-3 divide-y divide-line overflow-hidden rounded-lg border border-line">
                                            {recentDutyHistory.map((log) => (
                                                <li
                                                    key={log.id}
                                                    className="space-y-1.5 bg-surface-subtle/40 px-3 py-3 text-xs"
                                                >
                                                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                                                        <span className="font-semibold text-ink">
                                                            {log.previous_duty_status_label
                                                                ? `${log.previous_duty_status_label} → `
                                                                : ''}
                                                            {log.new_duty_status_label ??
                                                                humanize(
                                                                    log.new_duty_status,
                                                                )}
                                                        </span>
                                                        <span className="text-ink-soft tabular-nums">
                                                            {formatDurationMinutes(
                                                                log.duration_minutes,
                                                            )}
                                                        </span>
                                                    </div>
                                                    <p className="text-ink-soft">
                                                        Occurred{' '}
                                                        {formatRecordedAt(
                                                            log.occurred_at,
                                                        )}
                                                        {' · Server accepted '}
                                                        {formatRecordedAt(
                                                            log.accepted_at,
                                                        )}
                                                    </p>
                                                    <p className="flex flex-wrap gap-x-3 gap-y-1 text-ink-soft">
                                                        <span>
                                                            Equipment:{' '}
                                                            {log.equipment_code ??
                                                                'Not linked'}
                                                        </span>
                                                        <span>
                                                            {log.location_label ??
                                                                (log.location_freshness ===
                                                                'last_known'
                                                                    ? 'Last known location'
                                                                    : log.location_freshness ===
                                                                        'unavailable'
                                                                      ? 'Location unavailable'
                                                                      : 'GPS position')}
                                                        </span>
                                                    </p>
                                                    {log.location_observed_at && (
                                                        <p className="text-ink-soft">
                                                            Location observed{' '}
                                                            {formatRecordedAt(
                                                                log.location_observed_at,
                                                            )}
                                                        </p>
                                                    )}
                                                </li>
                                            ))}
                                        </ol>
                                    ) : (
                                        <p className="mt-3 rounded-lg border border-line bg-surface-subtle/40 px-3 py-3 text-xs leading-5 text-ink-soft">
                                            No accepted duty transitions are
                                            available for this operation.
                                        </p>
                                    )}
                                </section>

                                <section
                                    aria-labelledby={`equipment-usage-heading-${asset.id}`}
                                    className="min-w-0 border-t border-line pt-4 @2xl:border-t-0 @2xl:border-l @2xl:pt-0 @2xl:pl-4"
                                >
                                    <h4
                                        id={`equipment-usage-heading-${asset.id}`}
                                        className="text-xs font-semibold text-ink-soft"
                                    >
                                        Equipment time
                                    </h4>
                                    <p className="mt-1 text-xs leading-5 text-ink-soft">
                                        Kept separate from operator HOS and the
                                        official meter.
                                    </p>
                                    <p className="mt-3 text-sm font-semibold text-ink tabular-nums">
                                        Estimated usage:{' '}
                                        {equipmentUsage?.policy_applied &&
                                        equipmentUsage.estimated_minutes !==
                                            null &&
                                        equipmentUsage.estimated_minutes !==
                                            undefined
                                            ? formatDurationMinutes(
                                                  equipmentUsage.estimated_minutes,
                                              )
                                            : 'No usage policy configured'}
                                    </p>
                                    <p className="mt-1 text-xs leading-5 text-ink-soft">
                                        {equipmentUsage?.source ??
                                            'Accepted linked intervals only'}
                                    </p>
                                    {equipmentUsage && (
                                        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs text-ink-soft">
                                            <span>
                                                Operating{' '}
                                                <strong className="font-semibold text-ink">
                                                    {formatDurationMinutes(
                                                        equipmentUsage.operating_minutes,
                                                    )}
                                                </strong>
                                            </span>
                                            <span>
                                                Driving{' '}
                                                <strong className="font-semibold text-ink">
                                                    {formatDurationMinutes(
                                                        equipmentUsage.driving_minutes,
                                                    )}
                                                </strong>
                                            </span>
                                            <span>
                                                Standby{' '}
                                                <strong className="font-semibold text-ink">
                                                    {formatDurationMinutes(
                                                        equipmentUsage.standby_minutes,
                                                    )}
                                                </strong>
                                            </span>
                                            <span>
                                                Break{' '}
                                                <strong className="font-semibold text-ink">
                                                    {formatDurationMinutes(
                                                        equipmentUsage.break_minutes,
                                                    )}
                                                </strong>
                                            </span>
                                        </div>
                                    )}
                                </section>
                            </div>
                        )}

                        <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-xs font-semibold text-ink-soft">
                                    Latest inspections
                                </p>
                                <button
                                    type="button"
                                    className="inline-flex min-h-7 items-center rounded-xs text-xs font-semibold text-brand-link underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
                                    onClick={() => setActiveTab('inspections')}
                                    aria-controls={`asset-tabpanel-inspections-${asset.id}`}
                                >
                                    View inspections →
                                </button>
                            </div>
                            <div className="grid gap-3 @lg:grid-cols-2">
                                <div className="rounded-xl border border-line bg-surface-subtle/40 p-4">
                                    <div className="flex items-center justify-between gap-2">
                                        <p className="text-xs font-semibold text-ink-soft">
                                            Field DVIR
                                        </p>
                                        <button
                                            type="button"
                                            className="inline-flex min-h-7 items-center rounded-xs text-xs font-semibold text-brand-link underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
                                            onClick={() => setActiveTab('dvir')}
                                        >
                                            View DVIR →
                                        </button>
                                    </div>
                                    {asset.latest_dvir ? (
                                        <>
                                            <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-ink">
                                                {asset.latest_dvir.status ===
                                                'passed' ? (
                                                    <CheckCircle2
                                                        className="h-3.5 w-3.5 text-success-strong"
                                                        aria-hidden="true"
                                                    />
                                                ) : (
                                                    <AlertTriangle
                                                        className="h-3.5 w-3.5 text-warning-strong"
                                                        aria-hidden="true"
                                                    />
                                                )}
                                                {inspectionResultLabel(
                                                    asset.latest_dvir.status,
                                                )}
                                            </p>
                                            <p className="mt-1 text-xs text-ink-soft">
                                                Completed{' '}
                                                {formatRecordedAt(
                                                    asset.latest_dvir
                                                        .completed_at,
                                                )}
                                            </p>
                                        </>
                                    ) : (
                                        <p className="mt-1 text-sm font-medium text-ink">
                                            No submission received
                                        </p>
                                    )}
                                </div>
                                <div className="rounded-xl border border-line bg-surface-subtle/40 p-4">
                                    <p className="text-xs font-semibold text-ink-soft">
                                        Workshop check
                                    </p>
                                    {latestWorkshopCheck ? (
                                        <>
                                            <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-ink">
                                                {latestWorkshopCheck.result ===
                                                'passed' ? (
                                                    <CheckCircle2
                                                        className="h-3.5 w-3.5 text-success-strong"
                                                        aria-hidden="true"
                                                    />
                                                ) : (
                                                    <AlertTriangle
                                                        className="h-3.5 w-3.5 text-warning-strong"
                                                        aria-hidden="true"
                                                    />
                                                )}
                                                {inspectionResultLabel(
                                                    latestWorkshopCheck.result,
                                                )}
                                            </p>
                                            <p className="mt-1 text-xs text-ink-soft">
                                                Completed{' '}
                                                {formatRecordedAt(
                                                    latestWorkshopCheck.completed_at,
                                                )}
                                            </p>
                                        </>
                                    ) : (
                                        <p className="mt-1 text-sm font-medium text-ink">
                                            No check recorded
                                        </p>
                                    )}
                                </div>
                            </div>
                        </div>
                    </section>

                    {capabilities.view_asset_reports && (
                        <AssetUtilizationSection key={asset.id} asset={asset} />
                    )}

                    <section className="space-y-3 border-t border-line pt-6">
                        <FleetSectionHeader
                            title="Asset profile"
                            description="Registered identity, serial number, purchase date, asset type, capacity, and current readings."
                        />

                        <dl className="grid grid-cols-2 gap-x-5 @2xl:grid-cols-3">
                            <div className="border-b border-line py-4">
                                <dt className="text-xs font-semibold text-ink-soft">
                                    Asset type
                                </dt>
                                <dd className="mt-1">
                                    <span className="block text-base font-semibold text-ink">
                                        {assetCategoryLabel}
                                    </span>
                                    <p className="mt-1 text-xs text-ink-soft">
                                        {asset.subtype ??
                                            'Subtype not recorded'}
                                    </p>
                                </dd>
                            </div>
                            <div className="border-b border-line py-4">
                                <dt className="text-xs font-semibold text-ink-soft">
                                    Registration number
                                </dt>
                                <dd className="mt-1 text-base font-semibold text-ink tabular-nums">
                                    {asset.registration_number ?? 'N/A'}
                                </dd>
                            </div>
                            <div className="border-b border-line py-4">
                                <dt className="text-xs font-semibold text-ink-soft">
                                    Serial number
                                </dt>
                                <dd className="mt-1 text-base font-semibold text-ink tabular-nums">
                                    {asset.serial_number ?? 'Not recorded'}
                                </dd>
                            </div>
                            <div className="border-b border-line py-4">
                                <dt className="text-xs font-semibold text-ink-soft">
                                    Purchase date
                                </dt>
                                <dd className="mt-1 text-base font-semibold text-ink tabular-nums">
                                    {formatDate(
                                        asset.purchase_date
                                            ? `${asset.purchase_date}T00:00:00`
                                            : null,
                                        'Not recorded',
                                    )}
                                </dd>
                            </div>
                            <div className="border-b border-line py-4">
                                <dt className="text-xs font-semibold text-ink-soft">
                                    Manufacturer &amp; model
                                </dt>
                                <dd className="mt-1 text-base font-semibold text-ink">
                                    {asset.manufacturer ?? 'N/A'}
                                    {asset.model ? ` ${asset.model}` : ''}
                                </dd>
                            </div>
                            <div className="border-b border-line py-4">
                                <dt className="text-xs font-semibold text-ink-soft">
                                    Rated capacity / bucket
                                </dt>
                                <dd className="mt-1 text-base font-semibold text-ink tabular-nums">
                                    {asset.rated_capacity
                                        ? `${asset.rated_capacity}${asset.capacity_unit ? ` ${asset.capacity_unit.replace('m3', 'm³')}` : ''}`
                                        : 'Not recorded'}
                                </dd>
                            </div>
                            <div className="border-b border-line py-4">
                                <dt className="text-xs font-semibold text-ink-soft">
                                    Official equipment meter
                                </dt>
                                <dd className="mt-1">
                                    <span className="block text-base font-semibold text-ink tabular-nums">
                                        {asset.meter_value !== null &&
                                        asset.meter_value !== undefined &&
                                        asset.meter_value !== ''
                                            ? `${asset.meter_value} (${asset.meter_type ?? 'units'})`
                                            : 'N/A'}
                                    </span>
                                    <p className="mt-1 text-xs text-ink-soft">
                                        Authorized meter or telemetry workflow
                                    </p>
                                </dd>
                            </div>
                            <div className="border-b border-line py-4">
                                <dt className="text-xs font-semibold text-ink-soft">
                                    Safety blocks
                                </dt>
                                <dd className="mt-1 text-base font-semibold">
                                    {asset.blocking_work_orders_count > 0 ? (
                                        <span className="text-danger">
                                            <span className="tabular-nums">
                                                {
                                                    asset.blocking_work_orders_count
                                                }
                                            </span>{' '}
                                            {asset.blocking_work_orders_count ===
                                            1
                                                ? 'open order'
                                                : 'open orders'}
                                        </span>
                                    ) : (
                                        <span className="text-success-strong">
                                            None
                                        </span>
                                    )}
                                </dd>
                            </div>
                        </dl>
                    </section>

                    {(specificationPresentation.groups.length > 0 ||
                        specificationPresentation.sources.length > 0 ||
                        specificationPresentation.notes.length > 0) && (
                        <section className="space-y-5 border-t border-line pt-6">
                            <FleetSectionHeader
                                title="Specifications & references"
                                description="Operator-facing values are grouped below; source and availability notes are kept in the reference panel."
                            />

                            {specificationPresentation.groups.length > 0 && (
                                <div className="space-y-5">
                                    {specificationPresentation.groups.map(
                                        (group) => (
                                            <div key={group.key}>
                                                <h4 className="text-sm font-semibold text-ink">
                                                    {group.label}
                                                </h4>
                                                <dl className="mt-2 grid gap-x-6 @xl:grid-cols-2">
                                                    {group.items.map((item) => (
                                                        <div
                                                            key={item.key}
                                                            className="flex min-h-12 items-center justify-between gap-4 border-b border-line py-3"
                                                        >
                                                            <dt className="text-sm font-medium text-ink">
                                                                {item.label}
                                                            </dt>
                                                            <dd className="max-w-[60%] text-right text-sm font-medium text-ink-soft tabular-nums">
                                                                {item.value}
                                                            </dd>
                                                        </div>
                                                    ))}
                                                </dl>
                                            </div>
                                        ),
                                    )}
                                </div>
                            )}

                            {specificationPresentation.notes.length > 0 && (
                                <div className="rounded-lg border border-warning/30 bg-warning-soft/50 p-4">
                                    <h4 className="text-sm font-semibold text-ink">
                                        Reference notes
                                    </h4>
                                    <ul className="mt-2 space-y-1.5 text-xs leading-5 text-ink-soft">
                                        {specificationPresentation.notes.map(
                                            (note) => (
                                                <li key={note}>{note}</li>
                                            ),
                                        )}
                                    </ul>
                                </div>
                            )}

                            {specificationPresentation.sources.length > 0 && (
                                <div className="border-t border-line pt-4">
                                    <h4 className="text-sm font-semibold text-ink">
                                        Source references
                                    </h4>
                                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                                        {specificationPresentation.sources.map(
                                            (source) => (
                                                <a
                                                    key={source.url}
                                                    href={source.url}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="group flex min-w-0 items-start justify-between gap-3 rounded-lg border border-line bg-surface-subtle/50 px-3 py-2.5 text-sm transition-colors hover:border-line-strong hover:bg-surface-subtle focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                                >
                                                    <span className="min-w-0">
                                                        <span className="block truncate font-semibold text-ink">
                                                            {source.label}
                                                        </span>
                                                        <span className="mt-0.5 block text-xs text-ink-soft">
                                                            {source.reviewedOn
                                                                ? `Reviewed ${source.reviewedOn}`
                                                                : 'Open reference'}
                                                        </span>
                                                    </span>
                                                    <ExternalLink
                                                        className="mt-0.5 h-4 w-4 shrink-0 text-ink-soft transition-colors group-hover:text-ink"
                                                        aria-hidden="true"
                                                    />
                                                </a>
                                            ),
                                        )}
                                    </div>
                                    <p className="mt-3 text-xs leading-5 text-ink-soft">
                                        These links are public catalogue or
                                        manufacturer references. They describe
                                        the model and published capacity; they
                                        do not by themselves confirm current
                                        physical inventory or safe lift
                                        configuration.
                                    </p>
                                </div>
                            )}
                        </section>
                    )}
                </div>

                <div
                    hidden={activeTab !== 'status'}
                    role="tabpanel"
                    id={`asset-tabpanel-status-${asset.id}`}
                    aria-labelledby={`asset-tab-status-${asset.id}`}
                    className="grid gap-8 @lg:grid-cols-[minmax(0,1.15fr)_minmax(20rem,0.85fr)] @lg:gap-10"
                >
                    <section
                        aria-labelledby={`asset-readiness-heading-${asset.id}`}
                        className="space-y-5"
                    >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                                <h3
                                    id={`asset-readiness-heading-${asset.id}`}
                                    className="text-base font-semibold text-ink"
                                >
                                    Dispatch readiness
                                </h3>
                                <p className="mt-1 text-sm text-ink-soft">
                                    Can this asset be assigned right now?
                                </p>
                            </div>
                            <div
                                className={cn(
                                    'flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5',
                                    asset.is_dispatchable
                                        ? 'border-line bg-surface-subtle text-ink'
                                        : 'border-warning/30 bg-warning-soft text-warning-strong',
                                )}
                                role="status"
                            >
                                {asset.is_dispatchable ? (
                                    <ShieldCheck
                                        className="h-4 w-4 shrink-0 text-success-strong"
                                        aria-hidden="true"
                                    />
                                ) : (
                                    <AlertTriangle
                                        className="h-4 w-4 shrink-0"
                                        aria-hidden="true"
                                    />
                                )}
                                <div>
                                    <span className="block text-sm font-semibold">
                                        {asset.is_dispatchable
                                            ? 'Dispatchable'
                                            : 'Dispatch blocked'}
                                    </span>
                                    <span className="block text-xs text-current/75">
                                        {asset.is_dispatchable
                                            ? 'Ready for assignment'
                                            : 'Resolve blockers first'}
                                    </span>
                                </div>
                            </div>
                        </div>

                        <dl className="grid overflow-hidden rounded-xl border border-line text-sm @lg:grid-cols-2 @lg:divide-x @lg:divide-line">
                            <div className="p-4">
                                <dt className="text-xs font-semibold text-ink-soft">
                                    Operational status
                                </dt>
                                <dd className="mt-2">
                                    <CanonicalStatusBadge
                                        status={asset.status}
                                        variant="soft"
                                        size="md"
                                        presentation="pill"
                                    />
                                </dd>
                                <p className="mt-1 text-xs text-ink-soft">
                                    Recorded asset state
                                </p>
                            </div>
                            <div className="border-t border-line p-4 @lg:border-t-0">
                                <dt className="text-xs font-semibold text-ink-soft">
                                    Dispatchability
                                </dt>
                                <dd
                                    className={cn(
                                        'mt-2 text-base font-semibold',
                                        asset.is_dispatchable
                                            ? 'text-success-strong'
                                            : 'text-warning-strong',
                                    )}
                                >
                                    {asset.is_dispatchable
                                        ? 'Dispatchable'
                                        : 'Not dispatchable'}
                                </dd>
                                <p className="mt-1 text-xs text-ink-soft">
                                    Based on current status and blockers
                                </p>
                            </div>
                        </dl>

                        {!asset.is_dispatchable && (
                            <div
                                role="status"
                                className="rounded-xl border border-warning/30 bg-warning-soft/60 p-4 text-sm text-warning-strong"
                            >
                                <div className="flex items-start gap-2">
                                    <AlertTriangle
                                        className="mt-0.5 h-4 w-4 shrink-0"
                                        aria-hidden="true"
                                    />
                                    <div className="min-w-0">
                                        <p className="font-semibold text-ink">
                                            Resolve before assignment
                                        </p>
                                        <p className="mt-0.5 text-xs leading-5">
                                            The following conditions currently
                                            prevent dispatch.
                                        </p>
                                        {asset.dispatchability?.blockers
                                            ?.length ? (
                                            <ul className="mt-3 space-y-2 border-t border-warning/20 pt-3 text-xs leading-5">
                                                {asset.dispatchability.blockers.map(
                                                    (blocker) => (
                                                        <li
                                                            key={blocker.code}
                                                            className="flex items-start gap-2"
                                                        >
                                                            <span
                                                                className="mt-2 h-1 w-1 shrink-0 rounded-full bg-current"
                                                                aria-hidden="true"
                                                            />
                                                            <span>
                                                                <span className="font-semibold text-ink">
                                                                    {
                                                                        blocker.label
                                                                    }
                                                                    :
                                                                </span>{' '}
                                                                {blocker.detail}
                                                            </span>
                                                        </li>
                                                    ),
                                                )}
                                            </ul>
                                        ) : (
                                            <p className="mt-3 text-xs leading-5">
                                                The current data does not
                                                include a specific
                                                dispatchability reason.
                                            </p>
                                        )}
                                    </div>
                                </div>
                            </div>
                        )}

                        <div className="rounded-xl border border-line p-4">
                            <div className="flex items-center gap-2">
                                <Clock3
                                    className="h-4 w-4 text-ink-soft"
                                    aria-hidden="true"
                                />
                                <h4 className="text-sm font-semibold text-ink">
                                    Last recorded status change
                                </h4>
                            </div>
                            {asset.latest_status_change ? (
                                <div className="mt-2 space-y-1 text-sm">
                                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-ink">
                                        <span className="font-semibold">
                                            {asset.latest_status_change
                                                .from_status
                                                ? humanize(
                                                      asset.latest_status_change
                                                          .from_status,
                                                  )
                                                : 'Status'}
                                        </span>
                                        <span
                                            className="text-ink-soft"
                                            aria-hidden="true"
                                        >
                                            →
                                        </span>
                                        <span className="font-semibold">
                                            {asset.latest_status_change
                                                .to_status
                                                ? humanize(
                                                      asset.latest_status_change
                                                          .to_status,
                                                  )
                                                : 'Status not recorded'}
                                        </span>
                                        <span className="text-xs text-ink-soft">
                                            {formatDateTime(
                                                asset.latest_status_change
                                                    .occurred_at,
                                                'Time not recorded',
                                            )}
                                        </span>
                                    </p>
                                    {(asset.latest_status_change.actor ||
                                        asset.latest_status_change.reason) && (
                                        <p className="text-xs leading-5 text-ink-soft">
                                            {asset.latest_status_change.actor
                                                ? `Recorded by ${asset.latest_status_change.actor.name}`
                                                : 'Recorded actor not available'}
                                            {asset.latest_status_change.reason
                                                ? ` · ${asset.latest_status_change.reason}`
                                                : ''}
                                        </p>
                                    )}
                                </div>
                            ) : (
                                <p className="mt-2 text-xs leading-5 text-ink-soft">
                                    No recorded status-change metadata is
                                    available for this asset.
                                </p>
                            )}
                        </div>
                    </section>

                    <FleetStatusForm
                        key={asset.id}
                        asset={asset}
                        canUpdate={capabilities.update_asset_status}
                        onOpenStatusModal={() => setShowStatusModal(true)}
                        statusSuccessMessage={statusSuccessMessage}
                        hideTrigger
                    />
                </div>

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
