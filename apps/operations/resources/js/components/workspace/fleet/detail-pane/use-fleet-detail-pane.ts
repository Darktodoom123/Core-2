import { router, usePage } from '@inertiajs/react';
import {
    ClipboardCheck,
    ClipboardList,
    FileText,
    Gauge,
    Route,
    ShieldCheck,
    Wrench,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import type React from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { getFleetAssetCategoryLabel } from '@/components/workspace/fleet/fleet-asset-classification';
import { getFleetDispatchabilityState } from '@/components/workspace/fleet/fleet-dispatchability';
import {
    getFleetLocationFreshnessLabel,
    hasLocationCoordinates,
} from '@/components/workspace/fleet/fleet-location-labels';
import type { FleetPrimaryBlockerAction } from '@/components/workspace/fleet/fleet-quick-action-toolbar';
import { presentFleetSpecifications } from '@/components/workspace/fleet/fleet-specifications';
import { usePreciseLocation } from '@/services/reverse-geocoder';
import type {
    AssetViewModel,
    DvirInspectionViewModel,
} from '@/types/workspace';
import {
    DETAIL_TABS,
    isWorkOrderPostRepairVerified,
} from './fleet-detail-pane-helpers';
import type {
    DetailTab,
    FleetDetailPaneProps,
} from './fleet-detail-pane-helpers';

export function useFleetDetailPane({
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

    return {
        asset,
        assetLocation,
        activeSosIncidents,
        capabilities,
        onViewFullTracking,
        onBackToList,
        onPrimaryBlockerChange,
        page,
        navigationItems,
        reportsInNavigation,
        canOpenWeeklyReport,
        activeTab,
        setActiveTab,
        inspectionRequest,
        setInspectionRequest,
        showDvirModal,
        setShowDvirModal,
        selectedDvir,
        setSelectedDvir,
        showStatusModal,
        setShowStatusModal,
        statusSuccessMessage,
        setStatusSuccessMessage,
        showLockdownModal,
        setShowLockdownModal,
        showReleaseUnitLinkModal,
        setShowReleaseUnitLinkModal,
        releaseLinkReason,
        setReleaseLinkReason,
        releaseLinkError,
        setReleaseLinkError,
        releaseLinkBusy,
        setReleaseLinkBusy,
        releaseLinkReasonId,
        releaseLinkErrorId,
        releaseLinkTextareaRef,
        releaseUnitLinkTriggerRef,
        showOverrideReleaseModal,
        setShowOverrideReleaseModal,
        overrideReleaseBusy,
        setOverrideReleaseBusy,
        overrideReleaseError,
        setOverrideReleaseError,
        lockdownTriggerRef,
        tabRefs,
        tabListRef,
        hasFreshLocation,
        hasActiveSos,
        activeBlockingOrder,
        blockingWorkOrderId,
        activeOrderVerified,
        canOverrideRelease,
        dispatchabilityState,
        primaryBlockerAction,
        assetCategoryLabel,
        specificationPresentation,
        inspectionCount,
        dvirInspectionCount,
        maintenanceWorkOrdersCount,
        documentsCount,
        preciseLocation,
        locationReportedAt,
        locationFreshnessLabel,
        latestWorkshopCheck,
        durationBreakdown,
        dutyHistory,
        equipmentUsage,
        recentDutyHistory,
        displayLocation,
        detailTabs,
        hasPrimaryBlocker,
        handleCloseLockdownModal,
        handleCloseReleaseUnitLinkModal,
        handleReleaseUnitLinkSubmit,
        handleTabKeyDown,
    };
}

export type FleetDetailPaneState = ReturnType<typeof useFleetDetailPane>;
