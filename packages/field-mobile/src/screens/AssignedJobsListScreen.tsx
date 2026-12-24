import React, { useMemo, useRef, useState } from 'react';
import {
    Pressable,
    RefreshControl,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import { FailedCommandsList } from '../components/cards/FailedCommandsList';
import {
    activeJobs,
    currentJobFor,
} from '../components/cards/job-card/job-lifecycle';
import { Icon } from '../components/common/Icon';
import { AssignmentSummaryCard } from '../components/home/assignment-summary-card';
import { DoleLimitBanner } from '../components/home/dole-limit-banner';
import { HomeSection } from '../components/home/home-section';
import { HomeTopBar } from '../components/home/home-top-bar';
import { LastSentNote } from '../components/home/last-sent-note';
import { NoUnitCard } from '../components/home/no-unit-card';
import { ShiftCard } from '../components/home/shift-card';
import { TapNoticeBanner } from '../components/home/tap-notice-banner';
import { UnitActions } from '../components/home/unit-actions';
import type { DvirReadinessStatus } from '../components/home/unit-card';
import { UnitCard } from '../components/home/unit-card';
import { WeatherRow } from '../components/home/weather-row';
import { FieldBottomNav } from '../components/layout/field-bottom-nav';
import type { FieldNavItem } from '../components/layout/field-bottom-nav';
import type { FieldScreen } from '../components/layout/field-bottom-nav';
import type { HomeTile } from '../components/layout/home-tile-grid';
import { HomeTileGrid } from '../components/layout/home-tile-grid';
import type { SyncTone } from '../components/layout/sync-chip';
import { colors, shadows } from '../components/nativeStyles';
import { SyncStatusPanel } from '../components/panels/sync-status-panel';
import { DeclineReasonSheet } from '../components/sheets/DeclineReasonSheet';
import { DispatchIntakeSheet } from '../components/sheets/DispatchIntakeSheet';
import { NotificationsSheet } from '../components/sheets/notifications-sheet';
import { OnSiteConfirmationModal } from '../components/sheets/OnSiteConfirmationModal';
import { OutboxStatusSheet } from '../components/sheets/OutboxStatusSheet';
import { PreTripDefectFallbackModal } from '../components/sheets/PreTripDefectFallbackModal';
import { ReliefHandoverModal } from '../components/sheets/ReliefHandoverModal';
import { ReplacementRequestSheet } from '../components/sheets/replacement-request/replacement-request-sheet';
import { ReportDelayModal } from '../components/sheets/ReportDelayModal';
import { isFetchError } from '../connectivity/networkMonitor';
import { useHosCompliance } from '../hooks/useHosCompliance';
import type { FieldApiClient } from '../services/apiClient';
import type { TapNotice } from '../services/notification-tap-notice';
import { projectOutbox } from '../services/outboxProjection';
import { useTheme } from '../theme';
import type {
    DispatchJob,
    EquipmentHandoverClaimResponse,
    DispatchStatus,
    DutyStatus,
    OutboxCommand,
    ReportDelayPayload,
    ShiftInfo,
    StandbyReason,
    WeatherTelemetry,
} from '../types/index';
import { DOLE_CAP_HOURS, formatHoursMinutes } from './hos/hos-constants';

export interface AssignedJobsListScreenProps {
    jobs: DispatchJob[];
    selectedJobId?: number | null;
    outboxCommands: OutboxCommand[];
    isLoading: boolean;
    isOnline?: boolean | null;
    userName?: string | null;
    userRole?: string | null;
    shiftInfo?: ShiftInfo;
    locationSharingActive?: boolean;
    /** Set while home shows a saved view after an offline start. */
    lastServerViewAt?: string | null;
    locationTrackingError?: string | null;
    error?: string | null;
    /** Why a tapped notification could not open its job. */
    tapNotice?: TapNotice | null;
    onDismissTapNotice?: () => void;
    onSosHoldComplete: () => void;
    sosDisabled?: boolean;
    onRefresh: () => void;
    onSelectJob?: (jobId: number) => void;
    onAcceptAssignment?: (
        jobId: number,
        assignmentId: number,
        version: number,
    ) => void;
    onRejectAssignment?: (
        jobId: number,
        assignmentId: number,
        reason: string,
        version: number,
    ) => void;
    onTransitionStatus?: (
        jobId: number,
        nextStatus: DispatchStatus,
        version: number,
    ) => void;
    onChangeDutyStatus?: (
        dutyStatus: DutyStatus,
        standbyReason?: StandbyReason,
        remarks?: string,
    ) => void;
    onOpenDvir?: (mode?: 'pre_trip' | 'post_trip') => void;
    onOpenHos?: () => void;
    onOpenDocuments?: () => void;
    onOpenVehicle?: () => void;
    onOpenFuel?: () => void;
    onOpenForms?: () => void;
    onReleaseUnit?: (assetCode: string) => void;
    isUnitLinked?: boolean;
    linkedAssetCode?: string | null;
    linkedAssetName?: string | null;
    onLinkUnit?: (assetCode: string) => void;
    dvirStatus?: DvirReadinessStatus | 'passed';
    /** Asks dispatch for a replacement; the phone never switches units itself. */
    onRequestReplacement?: (note: string) => void;
    /** False when there is no job to send a replacement request with. */
    canRequestReplacement?: boolean;
    preTripDefectLockout?: boolean;
    onOpenRental?: () => void;
    onToggleLocationSharing?: () => void;
    onLogout?: () => void;
    onSyncNow?: () => void;
    onRetryCommand?: (commandId: string) => void;
    onDiscardCommand?: (commandId: string) => void;
    onAcknowledgeUnresolved?: (commandId: string) => void;
    onAcceptServerState?: (commandId: string) => void;
    onRetryNewVersion?: (commandId: string, newVersion: number) => void;
    onReportDelay?: (
        jobId: number,
        payload: ReportDelayPayload,
    ) => Promise<void> | void;
    weather?: WeatherTelemetry | null;
    isLoadingWeather?: boolean;
    weatherError?: string | null;
    onRefreshWeather?: () => void;
    apiClient?: FieldApiClient;
    onOpenProfile?: () => void;
    onOpenAccountSettings?: () => void;
    lastSuccessfulSyncAt?: string | null;
    isAuthenticated?: boolean;
    onRecaptureAttachment?: (commandId: string, oldUri: string) => void;
}

type TileId =
    'hos' | 'dvir' | 'documents' | 'vehicle' | 'fuel' | 'forms' | 'rental';

type TileItem = HomeTile<TileId>;

export const AssignedJobsListScreen: React.FC<AssignedJobsListScreenProps> = ({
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
}) => {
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

    return (
        <View style={[styles.screenRoot, isDarkHud && styles.darkScreenRoot]}>
            <HomeTopBar
                contextLabel={`${effectiveAssetCode || 'No unit'} · ${activeJob?.reference ?? 'No job'}`}
                notificationCount={totalNotificationCount}
                onOpenNotifications={handleOpenNotifications}
                onOpenSyncSheet={() => setOutboxSheetOpen(true)}
                syncLabel={syncStatusLabel}
                syncMessage={syncStatusMessage}
                syncTone={syncTone}
            />
            {tapNotice ? (
                <TapNoticeBanner
                    apiClient={apiClient}
                    notice={tapNotice}
                    onDismiss={() => onDismissTapNotice?.()}
                    onOpenDispatch={() => {
                        onDismissTapNotice?.();
                        setDispatchIntakeOpen(true);
                    }}
                />
            ) : null}
            {/* DOLE 10-Hour Shift Limit Compliance Warning / Hard Stop Banner */}
            {isDoleWarning || isDoleCapExceeded ? (
                <DoleLimitBanner
                    isCapReached={Boolean(isDoleCapExceeded)}
                    onPressHandover={() => {
                        setReliefHandoverMode('outgoing_offer');
                        setReliefHandoverOpen(true);
                    }}
                />
            ) : null}
            <ScrollView
                ref={scrollViewRef}
                contentInsetAdjustmentBehavior="automatic"
                contentContainerStyle={styles.content}
                refreshControl={
                    <RefreshControl
                        colors={[colors.primary]}
                        onRefresh={onRefresh}
                        refreshing={isLoading}
                        tintColor={colors.amber}
                    />
                }
                style={styles.scrollView}
                testID="refresh-control"
            >
                {lastServerViewAt ? (
                    <LastSentNote savedAt={lastServerViewAt} />
                ) : null}

                {locationTrackingError ? (
                    <View
                        accessibilityRole="alert"
                        style={[
                            styles.errorBox,
                            isDarkHud && styles.darkErrorBox,
                        ]}
                        testID="location-tracking-error"
                    >
                        <Icon
                            color={isDarkHud ? '#FCA5A5' : colors.red}
                            name="alert"
                            size={16}
                        />
                        <Text
                            style={[
                                styles.errorText,
                                isDarkHud && styles.darkErrorText,
                            ]}
                        >
                            {locationTrackingError}
                        </Text>
                    </View>
                ) : null}

                {/* DOLE 4.5-Hour Continuous Operation Rest Prompter Banner */}
                {hosCompliance.breakSuggestion ? (
                    <View
                        accessibilityRole="alert"
                        style={[
                            styles.doleContinuousRestBanner,
                            hosCompliance.isContinuousRestRequired &&
                                styles.doleContinuousRestRequiredBanner,
                            isDarkHud && styles.darkDoleContinuousRestBanner,
                        ]}
                        testID="dole-continuous-rest-banner"
                    >
                        <View style={styles.doleContinuousRestContent}>
                            <View style={styles.doleContinuousRestHeader}>
                                <Icon
                                    color={
                                        hosCompliance.isContinuousRestRequired
                                            ? isDarkHud
                                                ? '#F59E0B'
                                                : '#B45309'
                                            : isDarkHud
                                              ? '#38BDF8'
                                              : '#0284C7'
                                    }
                                    name="clock"
                                    size={18}
                                />
                                <Text
                                    style={[
                                        styles.doleContinuousRestTitle,
                                        isDarkHud &&
                                            styles.darkDoleContinuousRestTitle,
                                    ]}
                                >
                                    {hosCompliance.breakSuggestion.title}
                                </Text>
                                <View
                                    style={[
                                        styles.continuousPill,
                                        isDarkHud && styles.darkContinuousPill,
                                    ]}
                                    testID="dole-continuous-counter-pill"
                                >
                                    <Text
                                        style={[
                                            styles.continuousPillText,
                                            isDarkHud &&
                                                styles.darkContinuousPillText,
                                        ]}
                                    >
                                        {hosCompliance.continuousCounterLabel}
                                    </Text>
                                </View>
                            </View>
                            <Text
                                style={[
                                    styles.doleContinuousRestMessage,
                                    isDarkHud &&
                                        styles.darkDoleContinuousRestMessage,
                                ]}
                            >
                                {hosCompliance.breakSuggestion.message}
                            </Text>
                        </View>
                        <Pressable
                            accessibilityLabel={
                                hosCompliance.breakSuggestion.actionLabel
                            }
                            accessibilityRole="button"
                            onPress={() => {
                                if (onChangeDutyStatus) {
                                    onChangeDutyStatus('on_break');
                                } else {
                                    onOpenHos?.();
                                }
                            }}
                            style={({ pressed }) => [
                                styles.doleContinuousRestBtn,
                                isDarkHud && styles.darkDoleContinuousRestBtn,
                                pressed && styles.pressed,
                            ]}
                            testID="dole-continuous-break-btn"
                        >
                            <Text
                                style={[
                                    styles.doleContinuousRestBtnText,
                                    isDarkHud &&
                                        styles.darkDoleContinuousRestBtnText,
                                ]}
                            >
                                {hosCompliance.breakSuggestion.actionLabel}
                            </Text>
                        </Pressable>
                    </View>
                ) : null}

                <HomeSection
                    actionAccessibilityHint={
                        !hasNoUnit && !isDefectLockout && !isLinked
                            ? 'Opens the relief handover to take over a running unit'
                            : undefined
                    }
                    actionAccessibilityLabel={
                        !hasNoUnit && !isDefectLockout && !isLinked
                            ? effectiveAssetCode
                                ? `Claim equipment handover for ${effectiveAssetCode}`
                                : 'Claim equipment handover for relief'
                            : undefined
                    }
                    actionLabel={
                        !hasNoUnit && !isDefectLockout && !isLinked
                            ? 'Relief handover'
                            : undefined
                    }
                    actionTestID={
                        !hasNoUnit && !isDefectLockout && !isLinked
                            ? 'incoming-handover-claim-btn'
                            : undefined
                    }
                    onPressAction={
                        !hasNoUnit && !isDefectLockout && !isLinked
                            ? openReliefClaim
                            : undefined
                    }
                    testID="home-unit-section"
                    title="Your unit"
                >
                    {/* Assigned Vehicle & Rigging Hero Card */}
                    {hasNoUnit && !isDefectLockout ? (
                        <NoUnitCard onClaimRelief={openReliefClaim} />
                    ) : (
                        <UnitCard
                            assetCode={effectiveAssetCode || unitLabel}
                            assetName={
                                primaryAsset?.asset_name ||
                                (isLinked && linkedAssetName
                                    ? linkedAssetName
                                    : null) ||
                                (activeJob
                                    ? 'Assigned unit'
                                    : isLinked
                                      ? 'Linked unit'
                                      : 'No unit assigned')
                            }
                            dvirStatus={
                                isDefectLockout
                                    ? 'defect'
                                    : currentDvirStatus === 'cleared' ||
                                        currentDvirStatus === 'passed'
                                      ? 'cleared'
                                      : 'pending'
                            }
                            engineHours={primaryAsset?.engine_hours ?? null}
                            onPress={onOpenVehicle}
                            ratedCapacity={
                                primaryAsset?.rated_capacity || undefined
                            }
                        >
                            {isDefectLockout ? null : (
                                <UnitActions
                                    assetCode={effectiveAssetCode}
                                    assignmentPending={isAssignmentPending}
                                    canStartUnit={canStartUnit}
                                    hasWork={jobs.length > 0}
                                    hideReliefAction={!isLinked}
                                    locationSharing={Boolean(
                                        locationSharingActive,
                                    )}
                                    onClaimRelief={openReliefClaim}
                                    onPostTrip={() => onOpenDvir?.('post_trip')}
                                    onReleaseUnit={() => {
                                        setIsLinkedLocal(false);
                                        onReleaseUnit?.(effectiveAssetCode);
                                    }}
                                    onStartPreTrip={() =>
                                        onOpenDvir?.('pre_trip')
                                    }
                                    onStartUnit={() =>
                                        setOnSiteConfirmationOpen(true)
                                    }
                                    onToggleLocationSharing={
                                        onToggleLocationSharing
                                    }
                                    stage={
                                        !isLinked
                                            ? 'not_started'
                                            : currentDvirStatus === 'cleared' ||
                                                currentDvirStatus === 'passed'
                                              ? 'in_service'
                                              : 'pre_trip_due'
                                    }
                                    unitLabel={unitLabel}
                                />
                            )}
                        </UnitCard>
                    )}

                    {/* Safety lockout: the defect fallback stays under the card. */}
                    {isDefectLockout ? (
                        <View
                            style={[
                                styles.defectLockoutBanner,
                                isDarkHud && styles.darkDefectLockoutBanner,
                            ]}
                            testID="pre-trip-defect-lockout-banner"
                        >
                            <Pressable
                                accessibilityLabel="View safety lockout fallback details"
                                accessibilityRole="button"
                                onPress={() => setDefectFallbackModalOpen(true)}
                                style={styles.defectLockoutHeaderRow}
                                testID="view-defect-lockout-details-btn"
                            >
                                <View style={styles.defectLockoutBadge}>
                                    <Icon
                                        color="#FFFFFF"
                                        name="alert"
                                        size={14}
                                    />
                                    <Text style={styles.defectLockoutBadgeText}>
                                        SAFETY LOCKOUT
                                    </Text>
                                </View>
                                <Text
                                    style={[
                                        styles.defectUnitCode,
                                        isDarkHud && styles.darkDefectUnitCode,
                                    ]}
                                >
                                    {unitLabel}
                                </Text>
                            </Pressable>
                            <Text
                                style={[
                                    styles.defectLockoutNotice,
                                    isDarkHud && styles.darkDefectLockoutNotice,
                                ]}
                            >
                                {replacementRequested
                                    ? 'Replacement requested. You stay on this unit until dispatch reassigns your job.'
                                    : 'Your pre-trip inspection reported a defect. You remain On Duty.'}
                            </Text>
                            <View style={styles.fallbackActionsRow}>
                                <Pressable
                                    accessibilityLabel="Ask dispatch for a replacement unit"
                                    accessibilityRole="button"
                                    onPress={() => setReplacementOpen(true)}
                                    style={({ pressed }) => [
                                        styles.fallbackSwapBtn,
                                        isDarkHud && styles.darkFallbackSwapBtn,
                                        pressed && styles.pressed,
                                    ]}
                                    testID="home-request-replacement-btn"
                                >
                                    <Icon
                                        color="#FFFFFF"
                                        name="message"
                                        size={14}
                                    />
                                    <Text style={styles.fallbackSwapBtnText}>
                                        Ask for replacement
                                    </Text>
                                </Pressable>
                                <Pressable
                                    accessibilityLabel="Switch to standby and await dispatch"
                                    accessibilityRole="button"
                                    onPress={() => {
                                        setOverriddenDutyStatus({
                                            propStatus: shiftInfo.dutyStatus,
                                            localStatus: 'standby',
                                        });
                                        onChangeDutyStatus?.(
                                            'standby',
                                            'inspection_hold',
                                            'Pre-trip DVIR defect lockout',
                                        );
                                    }}
                                    style={({ pressed }) => [
                                        styles.fallbackStandbyBtn,
                                        isDarkHud &&
                                            styles.darkFallbackStandbyBtn,
                                        pressed && styles.pressed,
                                    ]}
                                    testID="fallback-standby-btn"
                                >
                                    <Icon
                                        color={
                                            isDarkHud ? '#FFBF00' : '#806000'
                                        }
                                        name="clock"
                                        size={14}
                                    />
                                    <Text
                                        style={[
                                            styles.fallbackStandbyBtnText,
                                            isDarkHud &&
                                                styles.darkFallbackStandbyBtnText,
                                        ]}
                                    >
                                        Standby / Await Dispatch
                                    </Text>
                                </Pressable>
                            </View>
                        </View>
                    ) : null}
                </HomeSection>

                <HomeSection testID="home-shift-section" title="Shift">
                    <ShiftCard
                        capHours={DOLE_CAP_HOURS}
                        dutyBadge={getDutyBadge(currentDuty)}
                        dutyColor={getDutyColor(currentDuty)}
                        dutyLabel={getDutyLabel(currentDuty)}
                        hoursLabel={formatHoursMinutes(
                            hosCompliance.limitCounterHours ?? 0,
                        )}
                        onOpenHos={() => onOpenHos?.()}
                        progress={
                            (hosCompliance.limitCounterHours ?? 0) /
                            DOLE_CAP_HOURS
                        }
                        startedAt={shiftInfo?.startedAt ?? null}
                        statusNote={shiftStatusNote}
                        tone={
                            isDoleCapExceeded
                                ? 'cap'
                                : isDoleWarning
                                  ? 'warning'
                                  : 'normal'
                        }
                    >
                        <WeatherRow
                            canUseCurrentLocation={Boolean(isUnitLinked)}
                            hasNoUnit={hasNoUnit}
                            error={weatherError}
                            isLoading={isLoadingWeather}
                            onRefresh={onRefreshWeather}
                            weather={weather}
                        />
                    </ShiftCard>
                </HomeSection>

                {/* The next job comes before the tiles: it is used more than any tile. */}
                {activeNavItem === 'today' || activeNavItem === 'profile' ? (
                    <AssignmentSummaryCard
                        isLoading={isLoading}
                        jobs={jobs}
                        onOpenJob={(job) => {
                            onSelectJob?.(job.id);
                            setDispatchIntakeOpen(true);
                        }}
                        onViewOrders={() => setDispatchIntakeOpen(true)}
                    />
                ) : null}

                <HomeSection testID="home-tools-section" title="Tools">
                    <HomeTileGrid
                        onPressTile={handleTilePress}
                        tiles={gridTiles}
                        wideTile={fuelTile}
                    />
                </HomeSection>

                {activeNavItem === 'today' || activeNavItem === 'profile' ? (
                    <>
                        {/* Hidden/accessible outbox container to keep the main Today dashboard clean */}
                        <View style={styles.accessibleOutbox}>
                            <SyncStatusPanel
                                conflictCount={conflictCount}
                                failedCount={failedCount}
                                isOnline={isOnline}
                                onOpenDetails={() => setOutboxSheetOpen(true)}
                                onSyncNow={onSyncNow}
                                queuedCount={queuedCount}
                                showDetails={hasOutboxActivity}
                                syncGuidance={syncGuidance}
                                syncingCount={syncingCount}
                            />

                            <FailedCommandsList
                                failedCommands={failedCommands}
                                onDiscardCommand={onDiscardCommand}
                                onRetryCommand={onRetryCommand}
                            />
                        </View>

                        {error && isOnline !== false && !isFetchError(error) ? (
                            <View style={styles.errorBox}>
                                <Icon
                                    name="alert"
                                    size={16}
                                    color={colors.red}
                                />
                                <Text
                                    accessible
                                    accessibilityLiveRegion="assertive"
                                    accessibilityRole="alert"
                                    style={styles.errorText}
                                >
                                    {error}
                                </Text>
                            </View>
                        ) : null}
                    </>
                ) : null}
            </ScrollView>

            <FieldBottomNav
                activeItem={activeNavItem}
                onSosHoldComplete={onSosHoldComplete}
                sosDisabled={sosDisabled}
                onSelect={handleNavSelect}
            />

            {/* Dispatch Focused Assignment Intake Sheet */}
            <DispatchIntakeSheet
                apiClient={apiClient}
                conflictedCommands={outboxCommands.filter(
                    (command) => command.state === 'conflict',
                )}
                isLoading={isLoading}
                jobs={allJobs}
                onAcceptAssignment={onAcceptAssignment}
                onAcceptServerState={onAcceptServerState}
                onClose={() => setDispatchIntakeOpen(false)}
                onRejectAssignment={onRejectAssignment}
                onReportDelay={(jobToDelay) => {
                    setDispatchIntakeOpen(false);
                    setDelayModalJob(jobToDelay);
                }}
                onRetryNewVersion={onRetryNewVersion}
                onSelectJob={(jobId) => {
                    onSelectJob?.(jobId);
                    setDispatchIntakeOpen(false);
                }}
                onTransitionStatus={onTransitionStatus}
                outboxCommands={outboxCommands}
                unitCode={effectiveAssetCode || undefined}
                visible={dispatchIntakeOpen}
            />

            <NotificationsSheet
                includeSyncItems={false}
                conflictCount={conflictCount}
                failedCommands={failedCommands}
                failedCount={failedCount}
                isOnline={isOnline}
                onAcceptJob={(jobId) => {
                    const targetJob = allJobs.find((j) => j.id === jobId);

                    if (targetJob?.my_assignment?.id && onAcceptAssignment) {
                        onAcceptAssignment(
                            targetJob.id,
                            targetJob.my_assignment.id,
                            targetJob.version,
                        );
                    } else {
                        onSelectJob?.(jobId);
                    }

                    setNotificationsSheetOpen(false);
                }}
                onClose={() => setNotificationsSheetOpen(false)}
                onDeclineJob={(jobId) => {
                    const targetJob = allJobs.find((j) => j.id === jobId);

                    // Asks for the reason first; nothing is sent until then.
                    if (targetJob?.my_assignment?.id && onRejectAssignment) {
                        setDecliningJob(targetJob);
                    }

                    setNotificationsSheetOpen(false);
                }}
                onDiscardCommand={onDiscardCommand}
                onRetryCommand={onRetryCommand}
                onSyncNow={onSyncNow}
                pendingJobs={jobs.filter(
                    (j) => j.my_assignment?.response_status === 'pending',
                )}
                pendingResponseCount={pendingResponseCount}
                queuedCount={queuedCount}
                visible={notificationsSheetOpen}
            />

            <DeclineReasonSheet
                jobReference={decliningJob?.reference}
                onCancel={() => setDecliningJob(null)}
                onConfirm={(reason) => {
                    const assignmentId = decliningJob?.my_assignment?.id;

                    if (decliningJob && assignmentId) {
                        onRejectAssignment?.(
                            decliningJob.id,
                            assignmentId,
                            reason,
                            decliningJob.version,
                        );
                    }

                    setDecliningJob(null);
                }}
                visible={decliningJob !== null}
            />

            <OutboxStatusSheet
                commands={outboxCommands}
                isAuthenticated={isAuthenticated}
                isOnline={isOnline}
                lastSuccessfulSyncAt={lastSuccessfulSyncAt}
                onAcceptServerState={onAcceptServerState}
                onAcknowledgeUnresolved={onAcknowledgeUnresolved}
                onClose={() => setOutboxSheetOpen(false)}
                onDiscardCommand={onDiscardCommand}
                onRecaptureAttachment={onRecaptureAttachment}
                onRetryCommand={onRetryCommand}
                onRetryNewVersion={onRetryNewVersion}
                onSignIn={onLogout}
                onSyncNow={onSyncNow}
                userName={userName}
                userRole={userRole}
                visible={outboxSheetOpen}
            />

            {/* On-Site Confirmation Modal */}
            <OnSiteConfirmationModal
                assetCode={effectiveAssetCode || undefined}
                onCancel={() => setOnSiteConfirmationOpen(false)}
                onConfirm={() => {
                    setOnSiteConfirmationOpen(false);
                    setIsLinkedLocal(true);
                    onLinkUnit?.(effectiveAssetCode);

                    if (onToggleLocationSharing && !locationSharingActive) {
                        onToggleLocationSharing();
                    }
                }}
                visible={onSiteConfirmationOpen}
            />

            {/* Smart Dual Hot-Seating Relief Handover Modal */}
            <ReliefHandoverModal
                apiClient={apiClient}
                assetCode={effectiveAssetCode}
                isOnline={isOnline}
                jobId={activeJob?.id ?? null}
                jobReference={activeJob?.reference}
                mode={reliefHandoverMode}
                onClaimed={handleHandoverClaimed}
                onClose={() => setReliefHandoverOpen(false)}
                visible={reliefHandoverOpen}
            />

            <ReplacementRequestSheet
                assetCode={effectiveAssetCode}
                canSend={canRequestReplacement}
                jobReference={activeJob?.reference}
                onClose={() => setReplacementOpen(false)}
                onSend={(note) => {
                    setDefectFallbackModalOpen(false);
                    setReplacementRequested(true);
                    onRequestReplacement?.(note);
                }}
                visible={replacementOpen}
            />

            {/* Pre-Trip Defect Fallback Modal */}
            <PreTripDefectFallbackModal
                assetCode={effectiveAssetCode || undefined}
                onClose={() => setDefectFallbackModalOpen(false)}
                onStandby={() => {
                    setDefectFallbackModalOpen(false);
                    setOverriddenDutyStatus({
                        propStatus: shiftInfo.dutyStatus,
                        localStatus: 'standby',
                    });
                    onChangeDutyStatus?.(
                        'standby',
                        'inspection_hold',
                        'Pre-trip DVIR defect lockout',
                    );
                }}
                onRequestReplacement={() => {
                    setDefectFallbackModalOpen(false);
                    setReplacementOpen(true);
                }}
                visible={defectFallbackModalOpen}
            />

            {/* Operational Delay Reporting Modal */}
            {delayModalJob ? (
                <ReportDelayModal
                    job={delayModalJob}
                    onClose={() => setDelayModalJob(null)}
                    onNavigateDvir={onOpenDvir}
                    onSubmit={async (payload) => {
                        await onReportDelay?.(delayModalJob.id, payload);
                        setDelayModalJob(null);
                    }}
                    visible={!!delayModalJob}
                />
            ) : null}
        </View>
    );
};

const styles = StyleSheet.create({
    screenRoot: {
        backgroundColor: colors.background,
        flex: 1,
    },
    darkScreenRoot: {
        backgroundColor: '#090D16',
    },
    scrollView: {
        flex: 1,
    },
    content: {
        alignSelf: 'center',
        maxWidth: 720,
        padding: 16,
        paddingBottom: 20,
        width: '100%',
    },
    errorBox: {
        alignItems: 'center',
        backgroundColor: colors.redSoft,
        borderColor: colors.redBorder,
        borderRadius: 12,
        borderWidth: 1,
        flexDirection: 'row',
        gap: 8,
        marginBottom: 16,
        padding: 12,
    },
    errorText: {
        color: colors.red,
        flex: 1,
        fontSize: 14,
        lineHeight: 20,
    },
    darkErrorBox: {
        backgroundColor: 'rgba(127, 29, 29, 0.28)',
        borderColor: '#7F1D1D',
    },
    darkErrorText: {
        color: '#FCA5A5',
    },
    pressed: {
        opacity: 0.78,
        transform: [{ scale: 0.985 }],
    },
    doleContinuousRestBanner: {
        backgroundColor: '#FEF3C7',
        borderColor: '#F59E0B',
        borderRadius: 12,
        borderWidth: 1.5,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 14,
        paddingVertical: 10,
        marginBottom: 12,
        gap: 10,
        ...shadows.sm,
    },
    doleContinuousRestRequiredBanner: {
        backgroundColor: '#FFFBEB',
        borderColor: '#D97706',
    },
    darkDoleContinuousRestBanner: {
        backgroundColor: '#1E293B',
        borderColor: '#F59E0B',
    },
    doleContinuousRestContent: {
        flex: 1,
        gap: 4,
    },
    doleContinuousRestHeader: {
        alignItems: 'center',
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 6,
    },
    doleContinuousRestTitle: {
        color: '#92400E',
        fontSize: 12,
        fontWeight: '800',
        letterSpacing: 0.2,
    },
    darkDoleContinuousRestTitle: {
        color: '#FBBF24',
    },
    continuousPill: {
        backgroundColor: '#FDE68A',
        borderColor: '#F59E0B',
        borderRadius: 6,
        borderWidth: 1,
        paddingHorizontal: 6,
        paddingVertical: 2,
    },
    darkContinuousPill: {
        backgroundColor: 'rgba(245, 158, 11, 0.2)',
        borderColor: '#F59E0B',
    },
    continuousPillText: {
        color: '#78350F',
        fontFamily: 'monospace',
        fontSize: 12,
        fontWeight: '800',
    },
    darkContinuousPillText: {
        color: '#FDE68A',
    },
    doleContinuousRestMessage: {
        color: '#92400E',
        fontSize: 12,
        fontWeight: '600',
        lineHeight: 16,
    },
    darkDoleContinuousRestMessage: {
        color: '#FCD34D',
    },
    doleContinuousRestBtn: {
        backgroundColor: '#D97706',
        borderRadius: 8,
        minHeight: 48,
        paddingHorizontal: 12,
        paddingVertical: 6,
        justifyContent: 'center',
        alignItems: 'center',
    },
    darkDoleContinuousRestBtn: {
        backgroundColor: '#F59E0B',
    },
    doleContinuousRestBtnText: {
        color: '#FFFFFF',
        fontSize: 12,
        fontWeight: '800',
    },
    darkDoleContinuousRestBtnText: {
        color: '#0F172A',
    },
    // State 2: DVIR Pending Banner
    // State 3: Operating Mode Container
    // State 4: Defect Lockout Banner
    defectLockoutBanner: {
        backgroundColor: '#FEF2F2',
        borderColor: '#EF4444',
        borderWidth: 1.5,
        borderRadius: 14,
        padding: 16,
        marginBottom: 14,
        marginTop: 6,
        ...shadows.sm,
    },
    darkDefectLockoutBanner: {
        backgroundColor: '#451A1A30',
        borderColor: '#DC2626',
    },
    defectLockoutHeaderRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 8,
    },
    defectLockoutBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: '#DC2626',
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 8,
    },
    defectLockoutBadgeText: {
        fontSize: 12,
        fontWeight: '800',
        color: '#FFFFFF',
        letterSpacing: 0.5,
    },
    defectUnitCode: {
        fontSize: 13,
        fontWeight: '800',
        color: '#991B1B',
    },
    darkDefectUnitCode: {
        color: '#F87171',
    },
    defectLockoutNotice: {
        fontSize: 13,
        lineHeight: 18,
        color: '#7F1D1D',
        marginBottom: 12,
    },
    darkDefectLockoutNotice: {
        color: '#FECACA',
    },
    fallbackActionsRow: {
        flexDirection: 'row',
        gap: 10,
    },
    fallbackSwapBtn: {
        flex: 1.2,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        backgroundColor: '#2563EB',
        minHeight: 48,
        paddingVertical: 12,
        paddingHorizontal: 10,
        borderRadius: 8,
        ...shadows.sm,
    },
    darkFallbackSwapBtn: {
        backgroundColor: '#3B82F6',
    },
    fallbackSwapBtnText: {
        color: '#FFFFFF',
        fontSize: 12,
        fontWeight: '700',
    },
    fallbackStandbyBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        backgroundColor: '#FFF3C4',
        borderColor: '#FFBF00',
        borderWidth: 1,
        minHeight: 48,
        paddingVertical: 12,
        paddingHorizontal: 10,
        borderRadius: 8,
    },
    darkFallbackStandbyBtn: {
        backgroundColor: '#33280025',
        borderColor: '#FFBF00',
    },
    fallbackStandbyBtnText: {
        color: '#806000',
        fontSize: 12,
        fontWeight: '700',
    },
    darkFallbackStandbyBtnText: {
        color: '#FFBF00',
    },
    accessibleOutbox: {
        height: 1,
        opacity: 0.01,
        overflow: 'hidden',
    },
});
