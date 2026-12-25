import { useMemo, useRef, useState } from 'react';
import type { ScrollView } from 'react-native';
import {
    activeJobs,
    currentJobFor,
} from '../../components/cards/job-card/job-lifecycle';
import type { FieldNavItem } from '../../components/layout/field-bottom-nav';
import type { FieldScreen } from '../../components/layout/field-bottom-nav';
import type { SyncTone } from '../../components/layout/sync-chip';
import { useHosCompliance } from '../../hooks/useHosCompliance';
import { projectOutbox } from '../../services/outboxProjection';
import { useTheme } from '../../theme';
import type {
    DispatchJob,
    EquipmentHandoverClaimResponse,
    DutyStatus,
} from '../../types/index';
import type {
    AssignedJobsListScreenProps,
    TileId,
    TileItem,
} from './assigned-jobs-types';

export function useAssignedJobsScreen({
    jobs: allJobs = [],
    selectedJobId = null,
    outboxCommands = [],
    isLoading,
    isOnline = null,
    userName,
    userRole,
    shiftInfo = {
        status: 'on_shift',
        dutyStatus: 'operating',
        startedAt: '08:00 AM',
        hoursElapsed: 4,
    },
    locationSharingActive = true,
    lastServerViewAt = null,
    locationTrackingError = null,
    error,
    tapNotice = null,
    onDismissTapNotice,
    onSosHoldComplete,
    sosDisabled = false,
    onRefresh,
    onSelectJob,
    onAcceptAssignment,
    onRejectAssignment,
    onTransitionStatus,
    onChangeDutyStatus,
    onOpenDvir,
    onOpenHos,
    onOpenDocuments,
    onOpenVehicle,
    onOpenFuel,
    onOpenForms,
    onReleaseUnit,
    isUnitLinked,
    linkedAssetCode = null,
    linkedAssetName = null,
    onLinkUnit,
    dvirStatus,
    onRequestReplacement,
    canRequestReplacement = false,
    preTripDefectLockout = false,
    onOpenRental,
    onToggleLocationSharing,
    onLogout,
    onSyncNow,
    onRetryCommand,
    onDiscardCommand,
    onAcknowledgeUnresolved,
    onAcceptServerState,
    onRetryNewVersion,
    onReportDelay,
    weather,
    isLoadingWeather = false,
    weatherError,
    onRefreshWeather,
    apiClient,
    onOpenProfile,
    onOpenAccountSettings,
    lastSuccessfulSyncAt,
    isAuthenticated = true,
    onRecaptureAttachment,
}: AssignedJobsListScreenProps) {
    const { isDarkHud, theme } = useTheme();
    const [delayModalJob, setDelayModalJob] = useState<DispatchJob | null>(
        null,
    );
    const [notificationsSheetOpen, setNotificationsSheetOpen] = useState(false);
    const [outboxSheetOpen, setOutboxSheetOpen] = useState(false);
    const [decliningJob, setDecliningJob] = useState<DispatchJob | null>(null);
    const [dispatchIntakeOpen, setDispatchIntakeOpen] = useState(false);
    const [onSiteConfirmationOpen, setOnSiteConfirmationOpen] = useState(false);
    const [reliefHandoverOpen, setReliefHandoverOpen] = useState(false);
    const [reliefHandoverMode, setReliefHandoverMode] = useState<
        'outgoing_offer' | 'incoming_claim'
    >('outgoing_offer');
    const [replacementOpen, setReplacementOpen] = useState(false);
    const [replacementRequested, setReplacementRequested] = useState(false);
    const [defectFallbackModalOpen, setDefectFallbackModalOpen] =
        useState(false);
    const [isLinkedLocal, setIsLinkedLocal] = useState<boolean>(
        isUnitLinked ?? false,
    );
    const [activeNavItem, setActiveNavItem] = useState<FieldScreen>('today');
    const scrollViewRef = useRef<ScrollView>(null);

    const projection = useMemo(
        () =>
            projectOutbox(
                outboxCommands,
                isOnline,
                isAuthenticated,
                undefined,
                lastSuccessfulSyncAt,
            ),
        [outboxCommands, isOnline, isAuthenticated, lastSuccessfulSyncAt],
    );

    const queuedCount = outboxCommands.filter(
        (command) => command.state === 'queued',
    ).length;
    const syncingCount = outboxCommands.filter(
        (command) => command.state === 'syncing',
    ).length;
    const failedCount = outboxCommands.filter(
        (command) =>
            command.state === 'failed' || command.state === 'unresolved',
    ).length;
    const conflictCount = outboxCommands.filter(
        (command) => command.state === 'conflict',
    ).length;
    const failedCommands = outboxCommands.filter(
        (command) =>
            command.state === 'failed' || command.state === 'unresolved',
    );

    // Home works only with live jobs; finished ones belong to Dispatch history.
    const jobs = useMemo(() => activeJobs(allJobs), [allJobs]);
    const pendingResponseCount = jobs.filter(
        (job) => job.my_assignment?.response_status === 'pending',
    ).length;
    const syncAttentionCount = failedCount + conflictCount;
    // The bell counts only items for the operator from other people; sync
    // problems are shown once, in the status pill.
    const totalNotificationCount = pendingResponseCount;
    const hasOutboxActivity =
        syncAttentionCount > 0 || queuedCount > 0 || syncingCount > 0;

    const syncGuidance = projection.syncGuidance;
    const syncStatusLabel = projection.headerPill.label;
    const syncStatusMessage = projection.headerPill.message;
    const syncTone: SyncTone = projection.headerPill.tone;

    const [overriddenDutyStatus, setOverriddenDutyStatus] = useState<{
        propStatus?: DutyStatus;
        localStatus: DutyStatus;
    } | null>(null);

    const currentDuty: DutyStatus =
        overriddenDutyStatus &&
        overriddenDutyStatus.propStatus === shiftInfo.dutyStatus
            ? overriddenDutyStatus.localStatus
            : (shiftInfo.dutyStatus ?? 'operating');

    // Duty categories have their own colours; brand gold is never a duty.
    const getDutyColor = (duty: DutyStatus): string => {
        switch (duty) {
            case 'operating':
                return theme.dutyOnDuty;
            case 'driving':
                return theme.dutyDriving;
            case 'standby':
                return theme.dutyStandby;
            case 'on_break':
                return theme.successEmerald;
            default:
                return theme.textSecondary;
        }
    };

    const getDutyLabel = (duty: DutyStatus): string => {
        switch (duty) {
            case 'operating':
                return 'On duty · Crane operating';
            case 'driving':
                return 'On duty · Driving / transit';
            case 'standby':
                return 'On duty · Standby / delay';
            case 'on_break':
                return 'On break · Rest period';
            case 'off_duty':
                return 'Off duty · Shift complete';
            default:
                return 'On Duty';
        }
    };

    const getDutyBadge = (duty: DutyStatus): string => {
        switch (duty) {
            case 'operating':
                return 'OPR';
            case 'driving':
                return 'DRV';
            case 'standby':
                return 'SBY';
            case 'on_break':
                return 'BRK';
            case 'off_duty':
                return 'OFF';
            default:
                return 'ON';
        }
    };

    // Primary Active Vehicle & Dispatch
    const activeJob = currentJobFor(jobs, selectedJobId);
    const primaryAsset =
        (linkedAssetCode
            ? activeJob?.asset_assignments?.find(
                  (asset) => asset.asset_code === linkedAssetCode,
              )
            : null) ||
        activeJob?.asset_assignments?.[0] ||
        null;
    const isAssignmentPending =
        activeJob?.my_assignment?.response_status === 'pending';
    const canStartUnit =
        activeJob !== null &&
        (!activeJob.my_assignment ||
            activeJob.my_assignment.response_status === 'accepted');
    const isLinked = isUnitLinked !== undefined ? isUnitLinked : isLinkedLocal;
    // The real unit code, or empty. Callbacks and guards only ever see this.
    const assetCode =
        primaryAsset?.asset_code || (isLinked ? linkedAssetCode : '') || '';
    const effectiveAssetCode = assetCode;
    // Display text only; never sent anywhere as a unit code.
    const unitLabel = assetCode || (activeJob ? 'Assigned unit' : 'No unit');
    // No job and no linked unit: the shift has no unit at all.
    const hasNoUnit = !activeJob && !isLinked;
    const openReliefClaim = () => {
        setReliefHandoverMode('incoming_claim');
        setReliefHandoverOpen(true);
    };
    const currentDvirStatus = dvirStatus;
    const isDefectLockout =
        preTripDefectLockout ?? currentDvirStatus === 'defect';
    const hosCompliance = useHosCompliance(shiftInfo);
    const isDoleWarning = hosCompliance.isDoleWarning;
    const isDoleCapExceeded = hosCompliance.isDoleCapExceeded;
    // No shift, or no server totals yet, replace the hours on the Shift card.
    const shiftStatusNote =
        currentDuty === 'off_duty'
            ? 'No shift running'
            : hosCompliance.limitCounterHours === null
              ? 'Waiting for server totals'
              : null;

    // Only a claim the server accepted links the unit on this phone.
    const handleHandoverClaimed = (claim: EquipmentHandoverClaimResponse) => {
        setIsLinkedLocal(true);
        onLinkUnit?.(claim.asset_code);
        onRefresh?.();
    };

    // Launcher tiles are navigation, not status: identity is icon + label, and
    // state appears only as a badge (Docs/design/mobile.md, Home screen tiles).
    const DASHBOARD_TILES: TileItem[] = useMemo(
        () => [
            {
                id: 'fuel',
                title: 'Fuel',
                sublabel: 'Requests & Logs',
                iconName: 'fuel',
            },
            {
                id: 'hos',
                title: 'Hours of\nService',
                sublabel: 'Shift & Hours',
                iconName: 'clock',
            },
            {
                id: 'dvir',
                title: 'Vehicle\nInspection',
                sublabel: 'Pre & Post Trip',
                iconName: 'clipboard',
            },
            {
                id: 'documents',
                title: 'Documents',
                sublabel: 'Permits & Certs',
                iconName: 'document',
            },
            {
                id: 'vehicle',
                title: 'Machine\nProfile',
                sublabel: 'Specs & readiness',
                iconName: 'crane',
            },
            {
                id: 'forms',
                title: 'Dispatch',
                sublabel: 'Intake & Orders',
                iconName: 'file-text',
                // Only jobs waiting for the operator's reply, the same
                // count as the Respond tab; read aloud as "N pending".
                badgeCount:
                    pendingResponseCount > 0 ? pendingResponseCount : undefined,
            },
            {
                id: 'rental',
                title: 'Rental\nHandover',
                sublabel: 'Check-in / Out',
                iconName: 'truck',
            },
        ],
        [pendingResponseCount],
    );

    // Lifecycle actions lead the grid; Fuel is a full-width tile below it.
    const GRID_TILE_IDS: TileId[] = [
        'hos',
        'dvir',
        'forms',
        'documents',
        'vehicle',
        'rental',
    ];
    const tileById = (id: TileId): TileItem =>
        DASHBOARD_TILES.find((tile) => tile.id === id)!;
    const gridTiles = GRID_TILE_IDS.map(tileById);
    const fuelTile = tileById('fuel');

    const handleTilePress = (tileId: TileItem['id']) => {
        switch (tileId) {
            case 'fuel':
                onOpenFuel?.();
                break;
            case 'hos':
                onOpenHos?.();

                break;
            case 'dvir':
                onOpenDvir?.('pre_trip');
                break;
            case 'documents':
                onOpenDocuments?.();
                break;
            case 'vehicle':
                onOpenVehicle?.();
                break;
            case 'forms':
                setDispatchIntakeOpen(true);
                onOpenForms?.();
                break;
            case 'rental':
                onOpenRental?.();
                break;
        }
    };

    // Profile is its own screen, opened by the navigator.
    const handleOpenProfile = () => {
        (onOpenProfile ?? onOpenAccountSettings)?.();
    };

    const handleOpenNotifications = () => {
        setNotificationsSheetOpen(true);
    };

    const handleNavSelect = (item: FieldNavItem) => {
        if (item === 'profile') {
            handleOpenProfile();

            return;
        }

        // Already on Home, so the tab returns to the top.
        scrollViewRef.current?.scrollTo({ y: 0, animated: true });
        setActiveNavItem(item);
    };

    return {
        allJobs,
        selectedJobId,
        outboxCommands,
        isLoading,
        isOnline,
        userName,
        userRole,
        shiftInfo,
        locationSharingActive,
        lastServerViewAt,
        locationTrackingError,
        error,
        tapNotice,
        onDismissTapNotice,
        onSosHoldComplete,
        sosDisabled,
        onRefresh,
        onSelectJob,
        onAcceptAssignment,
        onRejectAssignment,
        onTransitionStatus,
        onChangeDutyStatus,
        onOpenDvir,
        onOpenHos,
        onOpenDocuments,
        onOpenVehicle,
        onOpenFuel,
        onOpenForms,
        onReleaseUnit,
        isUnitLinked,
        linkedAssetCode,
        linkedAssetName,
        onLinkUnit,
        dvirStatus,
        onRequestReplacement,
        canRequestReplacement,
        preTripDefectLockout,
        onOpenRental,
        onToggleLocationSharing,
        onLogout,
        onSyncNow,
        onRetryCommand,
        onDiscardCommand,
        onAcknowledgeUnresolved,
        onAcceptServerState,
        onRetryNewVersion,
        onReportDelay,
        weather,
        isLoadingWeather,
        weatherError,
        onRefreshWeather,
        apiClient,
        onOpenProfile,
        onOpenAccountSettings,
        lastSuccessfulSyncAt,
        isAuthenticated,
        onRecaptureAttachment,
        isDarkHud,
        theme,
        delayModalJob,
        setDelayModalJob,
        notificationsSheetOpen,
        setNotificationsSheetOpen,
        outboxSheetOpen,
        setOutboxSheetOpen,
        decliningJob,
        setDecliningJob,
        dispatchIntakeOpen,
        setDispatchIntakeOpen,
        onSiteConfirmationOpen,
        setOnSiteConfirmationOpen,
        reliefHandoverOpen,
        setReliefHandoverOpen,
        reliefHandoverMode,
        setReliefHandoverMode,
        replacementOpen,
        setReplacementOpen,
        replacementRequested,
        setReplacementRequested,
        defectFallbackModalOpen,
        setDefectFallbackModalOpen,
        isLinkedLocal,
        setIsLinkedLocal,
        activeNavItem,
        setActiveNavItem,
        scrollViewRef,
        projection,
        queuedCount,
        syncingCount,
        failedCount,
        conflictCount,
        failedCommands,
        jobs,
        pendingResponseCount,
        syncAttentionCount,
        totalNotificationCount,
        hasOutboxActivity,
        syncGuidance,
        syncStatusLabel,
        syncStatusMessage,
        syncTone,
        overriddenDutyStatus,
        setOverriddenDutyStatus,
        currentDuty,
        getDutyColor,
        getDutyLabel,
        getDutyBadge,
        activeJob,
        primaryAsset,
        isAssignmentPending,
        canStartUnit,
        isLinked,
        assetCode,
        effectiveAssetCode,
        unitLabel,
        hasNoUnit,
        openReliefClaim,
        currentDvirStatus,
        isDefectLockout,
        hosCompliance,
        isDoleWarning,
        isDoleCapExceeded,
        shiftStatusNote,
        handleHandoverClaimed,
        DASHBOARD_TILES,
        GRID_TILE_IDS,
        tileById,
        gridTiles,
        fuelTile,
        handleTilePress,
        handleOpenProfile,
        handleOpenNotifications,
        handleNavSelect,
    };
}

export type AssignedJobsScreenState = ReturnType<typeof useAssignedJobsScreen>;
