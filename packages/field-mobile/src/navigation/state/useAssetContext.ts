import { useCallback, useEffect, useMemo } from 'react';
import type { AppStateStatus } from 'react-native';
import { AppState } from 'react-native';
import type { SyncStatusValue } from '../../components/layout/sync-status-context';
import { useServerPostTrip } from '../../hooks/useServerPostTrip';
import {
    startBackgroundLocationUpdates,
    stopBackgroundLocationUpdates,
} from '../../native/backgroundLocationBridge';
import { walletAssets } from '../../screens/documents/document-catalog';
import { projectOutbox } from '../../services/outboxProjection';
import type { SosDeliveryState } from '../../types/index';
import type { AppNavigatorProps } from '../appNavigatorTypes';
import { statusBarAppearance } from '../status-bar-appearance';
import type { DutyStatusState } from './useDutyStatus';
import type { FieldStatusRefreshState } from './useFieldStatusRefresh';
import type { NavigatorCoreState } from './useNavigatorCore';
import type { OutboxSyncAndSosState } from './useOutboxSyncAndSos';
import type { TrackingAndAssignmentsState } from './useTrackingAndAssignments';
import type { UnitLocationAndSosState } from './useUnitLocationAndSos';

export function useAssetContext({
    onReady,
    user,
    status,
    isInitializing,
    apiClient,
    selectedAssetId,
    jobs,
    liveJobs,
    outboxCommands,
    hasJobsAnswer,
    isOnline,
    setProfileOutboxSheetOpen,
    locationSharingActive,
    setLocationSharingActive,
    setLocationTrackingError,
    setSosSheetOpen,
    activeSosIncident,
    sosResolvedPendingAck,
    sosClearedCommandId,
    sosConfiguration,
    isSosActivating,
    theme,
    activeAppView,
    postTripDoneFor,
    setPostTripDoneFor,
    shiftStartedAtIso,
    setDvirStatus,
    commandOutbox,
    locationService,
    unitLink,
    linkUnit,
    unlinkUnit,
    isUnitLinked,
    clearTrackingPause,
    getTrackingLocation,
    dvirTargetRef,
    refreshDvirStatus,
    syncQueue,
    linkedAssetCode,
    linkedAsset,
    activeJob,
    currentJob,
    activeTrackingJob,
    activeTrackingAssetId,
    handleLocationCaptureIssue,
}: AppNavigatorProps &
    NavigatorCoreState &
    UnitLocationAndSosState &
    FieldStatusRefreshState &
    OutboxSyncAndSosState &
    DutyStatusState &
    TrackingAndAssignmentsState) {
    // The unit comes from the same current job home shows: the opened live
    // job, otherwise the first live one (preferring the linked asset on multi-asset jobs).
    const currentAsset =
        currentJob?.asset_assignments?.find(
            (a) => a.operational_asset_id === selectedAssetId,
        ) ||
        (linkedAsset &&
        (!currentJob ||
            currentJob.asset_assignments?.some(
                (a) =>
                    a.operational_asset_id === linkedAsset.operational_asset_id,
            ))
            ? linkedAsset
            : null) ||
        currentJob?.asset_assignments?.[0] ||
        liveJobs[0]?.asset_assignments?.[0] ||
        null;
    // The real unit code, or empty when no unit is assigned.
    const resolvedAssetCode = currentAsset?.asset_code || '';
    const resolvedAssetName =
        currentAsset?.asset_name ||
        (activeJob?.asset_assignments && activeJob.asset_assignments.length > 1
            ? ''
            : liveJobs.length > 0
              ? 'Heavy Equipment Unit'
              : 'No Equipment Assigned');
    const resolvedOperatorName = user?.name || 'Field Operator';
    const resolvedJobReference = currentJob?.reference || 'NO-DISPATCH';

    const walletAssetCode = resolvedAssetCode;
    const dvirTargetAssetId =
        linkedAsset?.operational_asset_id ??
        unitLink?.assetId ??
        currentAsset?.operational_asset_id ??
        null;
    const dvirTargetAssetCode = linkedAssetCode || resolvedAssetCode || null;

    useEffect(() => {
        dvirTargetRef.current = {
            assetId: dvirTargetAssetId,
            assetCode: dvirTargetAssetCode,
            shiftStartedAt: shiftStartedAtIso,
        };
    }, [
        dvirTargetAssetCode,
        dvirTargetAssetId,
        shiftStartedAtIso,
        dvirTargetRef,
    ]);

    useEffect(() => {
        if (
            status !== 'authenticated' ||
            isOnline !== true ||
            (!dvirTargetAssetId && !dvirTargetAssetCode)
        ) {
            return;
        }

        queueMicrotask(() => void refreshDvirStatus());
    }, [
        dvirTargetAssetCode,
        dvirTargetAssetId,
        isOnline,
        refreshDvirStatus,
        shiftStartedAtIso,
        status,
    ]);

    const serverPostTripDone = useServerPostTrip({
        canFetch:
            activeAppView === 'hos' &&
            status === 'authenticated' &&
            isOnline === true,
        apiClient,
        assetId: linkedAsset?.operational_asset_id ?? unitLink?.assetId,
        assetCode: unitLink?.assetCode,
        shiftStartedAt: shiftStartedAtIso,
        linkedAt: unitLink?.linkedAt,
        outboxCommands,
    });
    const postTripDone =
        unitLink !== null &&
        (postTripDoneFor === unitLink.assetCode || serverPostTripDone);

    // The server needs the unit's id and job, found from the assigned jobs.
    const handleLinkUnit = (assetCode: string) => {
        const job =
            (currentJob?.asset_assignments?.some(
                (a) => a.asset_code === assetCode,
            )
                ? currentJob
                : undefined) ??
            jobs.find((candidate) =>
                candidate.asset_assignments?.some(
                    (a) => a.asset_code === assetCode,
                ),
            );
        const assignment = job?.asset_assignments?.find(
            (a) => a.asset_code === assetCode,
        );

        if (unitLink?.assetCode !== assetCode) {
            setDvirStatus('pending');
        }

        // A new link starts with tracking on.
        clearTrackingPause();
        linkUnit({
            assetCode,
            assetId: assignment?.operational_asset_id ?? null,
            assetName: assignment?.asset_name ?? null,
            jobId: job?.id ?? null,
        });
    };

    // One release for home and Hours of Service: unlink, pause telemetry, and flush immediately.
    const releaseUnit = () => {
        setPostTripDoneFor(null);
        setDvirStatus('pending');
        clearTrackingPause();
        setLocationSharingActive(false);
        setLocationTrackingError(null);
        locationService.stopAutoTracking();
        void stopBackgroundLocationUpdates().catch(() => undefined);

        const pausePromise =
            user && activeTrackingJob
                ? locationService
                      .pauseSharing(user, activeTrackingJob)
                      .catch(() => undefined)
                : Promise.resolve();

        void Promise.all([
            unlinkUnit().catch(() => undefined),
            pausePromise,
        ]).then(() => syncQueue(false));
    };

    // Documents follow the linked unit, not every unit on every job.
    const documentAssets = useMemo(
        () =>
            walletAssets(
                linkedAssetCode
                    ? {
                          assetCode: linkedAssetCode,
                          assetName: linkedAsset?.asset_name ?? undefined,
                      }
                    : null,
                { assetCode: walletAssetCode, assetName: resolvedAssetName },
            ),
        [linkedAssetCode, linkedAsset, walletAssetCode, resolvedAssetName],
    );

    useEffect(() => {
        if (
            !activeTrackingJob ||
            !user ||
            !isUnitLinked ||
            !getTrackingLocation ||
            !locationSharingActive ||
            !locationService.canShareLocation(user, activeTrackingJob)
        ) {
            locationService.stopAutoTracking();
            void stopBackgroundLocationUpdates().catch(() => undefined);

            return;
        }

        let disposed = false;
        const context = {
            actorId: user.id,
            jobId: activeTrackingJob.id,
            operationalAssetId: activeTrackingAssetId,
        };
        const startForegroundTracking = () => {
            if (!disposed) {
                locationService.startAutoTracking(
                    user,
                    activeTrackingJob,
                    getTrackingLocation,
                    activeTrackingAssetId,
                    15_000,
                    handleLocationCaptureIssue,
                );
            }
        };
        const syncBackgroundTracking = (nextState: AppStateStatus) => {
            if (disposed) {
                return;
            }

            if (nextState === 'active') {
                void stopBackgroundLocationUpdates().catch(() => undefined);
                startForegroundTracking();

                return;
            }

            locationService.stopAutoTracking();
            void startBackgroundLocationUpdates(context).catch(() => undefined);
        };

        if (AppState.currentState === 'active') {
            startForegroundTracking();
        } else {
            syncBackgroundTracking(AppState.currentState);
        }

        const subscription = AppState.addEventListener(
            'change',
            syncBackgroundTracking,
        );

        return () => {
            disposed = true;
            subscription.remove();
            locationService.stopAutoTracking();
            void stopBackgroundLocationUpdates().catch(() => undefined);
        };
    }, [
        activeTrackingJob,
        activeTrackingAssetId,
        getTrackingLocation,
        handleLocationCaptureIssue,
        locationService,
        locationSharingActive,
        isUnitLinked,
        user,
    ]);

    const handleGlobalSosHold = useCallback(() => {
        setSosSheetOpen(true);
    }, [setSosSheetOpen]);

    // Every tool screen's header shows this sync chip and opens Saved actions.
    const toolSyncStatus = useMemo<SyncStatusValue>(() => {
        const pill = projectOutbox(
            outboxCommands,
            isOnline,
            status === 'authenticated',
            undefined,
            commandOutbox.getLastSuccessfulSyncAt(),
        ).headerPill;

        return {
            label: pill.label,
            message: pill.message,
            tone: pill.tone,
            onOpen: () => setProfileOutboxSheetOpen(true),
        };
    }, [
        commandOutbox,
        isOnline,
        outboxCommands,
        status,
        setProfileOutboxSheetOpen,
    ]);

    // Ready means Home can show real work: signed out, offline (cached view),
    // or the first jobs answer is in. Until then the launch stays up.
    const isReady =
        !isInitializing &&
        (status !== 'authenticated' || isOnline === false || hasJobsAnswer);

    useEffect(() => {
        if (isReady) {
            onReady?.();
        }
    }, [isReady, onReady]);

    const latestSosCommand = outboxCommands
        .filter((command) => command.type === 'activate_sos')
        .sort((left, right) =>
            right.createdAt.localeCompare(left.createdAt),
        )[0];
    const pendingHosCommands = outboxCommands
        .filter(
            (command) =>
                (command.type === 'start_hos_shift' ||
                    command.type === 'change_hos_duty_status' ||
                    command.type === 'certify_hos_shift') &&
                (command.state === 'queued' ||
                    command.state === 'syncing' ||
                    command.state === 'failed'),
        )
        .sort(
            (left, right) =>
                left.createdAt.localeCompare(right.createdAt) ||
                left.id.localeCompare(right.id),
        );
    const pendingHosCommand = pendingHosCommands[pendingHosCommands.length - 1];
    const pendingHosState =
        pendingHosCommand?.state === 'queued' ||
        pendingHosCommand?.state === 'syncing' ||
        pendingHosCommand?.state === 'failed'
            ? pendingHosCommand.state
            : null;
    const sosDeliveryState: SosDeliveryState = activeSosIncident
        ? activeSosIncident.delivery_state
        : sosResolvedPendingAck
          ? 'resolved'
          : isSosActivating
            ? 'sending'
            : latestSosCommand?.state === 'completed'
              ? sosClearedCommandId === latestSosCommand.id
                  ? 'preparing'
                  : 'delivered'
              : latestSosCommand?.state === 'expired' ||
                  latestSosCommand?.error?.code === 'SOS_EXPIRED'
                ? 'expired'
                : latestSosCommand?.state === 'failed'
                  ? sosClearedCommandId === latestSosCommand.id
                      ? 'preparing'
                      : latestSosCommand.error?.code ===
                          'NETWORK_RETRY_SCHEDULED'
                        ? isOnline === false
                            ? 'not_delivered_offline'
                            : 'retrying'
                        : 'failed'
                  : latestSosCommand?.state === 'queued' ||
                      latestSosCommand?.state === 'syncing'
                    ? isOnline === false
                        ? 'not_delivered_offline'
                        : latestSosCommand?.error?.code ===
                            'NETWORK_RETRY_SCHEDULED'
                          ? 'retrying'
                          : 'sending'
                    : 'preparing';
    const preselectedRentalJob =
        activeJob?.source?.type === 'rental_reservation' ? activeJob : null;
    const emergencyActions =
        activeSosIncident?.available_actions ??
        (Array.isArray(sosConfiguration?.actions)
            ? sosConfiguration.actions
            : []);

    const statusBar = statusBarAppearance(theme);

    return {
        currentAsset,
        resolvedAssetCode,
        resolvedAssetName,
        resolvedOperatorName,
        resolvedJobReference,
        walletAssetCode,
        dvirTargetAssetId,
        dvirTargetAssetCode,
        serverPostTripDone,
        postTripDone,
        handleLinkUnit,
        releaseUnit,
        documentAssets,
        handleGlobalSosHold,
        toolSyncStatus,
        isReady,
        latestSosCommand,
        pendingHosCommands,
        pendingHosCommand,
        pendingHosState,
        sosDeliveryState,
        preselectedRentalJob,
        emergencyActions,
        statusBar,
    };
}

export type AssetContextState = ReturnType<typeof useAssetContext>;
