import * as Updates from 'expo-updates';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type {
    AppUpdateCheckResult,
    AppUpdateDiagnostics,
    AppUpdateSafetyState,
} from '../services/appUpdates';
import {
    canPromptOrApplyUpdate,
    checkAndFetchAppUpdate,
    DEFAULT_UPDATE_CHECK_THROTTLE_MS,
    getAppUpdateDiagnostics,
    isAppUpdatesRuntimeEnabled,
    reloadAppToApplyUpdate,
    shortenUpdateId,
    shouldCheckForUpdate,
} from '../services/appUpdates';

export interface UseAppUpdatesOptions {
    isOnline: boolean;
    safetyState: AppUpdateSafetyState;
    throttleMs?: number;
}

export interface UseAppUpdatesResult {
    diagnostics: AppUpdateDiagnostics;
    isChecking: boolean;
    isDownloading: boolean;
    isUpdatePending: boolean;
    isBannerVisible: boolean;
    isDeferredBySafety: boolean;
    statusMessage: string | null;
    checkNow: () => Promise<AppUpdateCheckResult>;
    applyUpdate: () => Promise<boolean>;
    dismissBanner: () => void;
}

function normalizeOptionalString(value: unknown): string | null {
    if (typeof value !== 'string') {
        return null;
    }

    const trimmed = value.trim();

    return trimmed.length > 0 ? trimmed : null;
}

/**
 * Coordinates safe background OTA update checks, silent downloads, operator
 * safety gating, and explicit user-triggered reloads. Never reloads automatically.
 */
export function useAppUpdates({
    isOnline,
    safetyState,
    throttleMs = DEFAULT_UPDATE_CHECK_THROTTLE_MS,
}: UseAppUpdatesOptions): UseAppUpdatesResult {
    const nativeUpdates = Updates.useUpdates();
    const [localIsChecking, setLocalIsChecking] = useState(false);
    const [localIsDownloading, setLocalIsDownloading] = useState(false);
    const [localUpdatePending, setLocalUpdatePending] = useState(false);
    const [localPendingUpdateId, setLocalPendingUpdateId] = useState<
        string | null
    >(null);
    const [statusMessage, setStatusMessage] = useState<string | null>(null);
    const [dismissedUpdateId, setDismissedUpdateId] = useState<string | null>(
        null,
    );

    const lastCheckedAtRef = useRef<number | null>(null);
    const inFlightCheckRef = useRef<Promise<AppUpdateCheckResult> | null>(null);
    const fetchedAvailableKeyRef = useRef<string | null>(null);
    const mountedRef = useRef(true);
    const isOnlineRef = useRef(isOnline);
    const safetyStateRef = useRef(safetyState);

    useEffect(() => {
        isOnlineRef.current = isOnline;
    }, [isOnline]);

    useEffect(() => {
        safetyStateRef.current = safetyState;
    }, [safetyState]);

    useEffect(() => {
        mountedRef.current = true;

        return () => {
            mountedRef.current = false;
        };
    }, []);

    const diagnostics = useMemo<AppUpdateDiagnostics>(() => {
        const base = getAppUpdateDiagnostics();
        const running = nativeUpdates?.currentlyRunning;
        const updateId =
            normalizeOptionalString(running?.updateId) ?? base.updateId;

        return {
            isEnabled: base.isEnabled,
            channel: normalizeOptionalString(running?.channel) ?? base.channel,
            updateId,
            shortUpdateId: shortenUpdateId(updateId),
            runtimeVersion:
                normalizeOptionalString(running?.runtimeVersion) ??
                base.runtimeVersion,
            isEmbeddedLaunch:
                typeof running?.isEmbeddedLaunch === 'boolean'
                    ? running.isEmbeddedLaunch
                    : base.isEmbeddedLaunch,
            isEmergencyLaunch:
                typeof running?.isEmergencyLaunch === 'boolean'
                    ? running.isEmergencyLaunch
                    : base.isEmergencyLaunch,
            createdAt:
                running?.createdAt instanceof Date &&
                !Number.isNaN(running.createdAt.getTime())
                    ? running.createdAt
                    : base.createdAt,
        };
    }, [nativeUpdates?.currentlyRunning]);

    const runUpdateCheck = useCallback(
        async (manual: boolean): Promise<AppUpdateCheckResult> => {
            if (inFlightCheckRef.current) {
                return inFlightCheckRef.current;
            }

            const runtimeEnabled = isAppUpdatesRuntimeEnabled(Updates);

            if (runtimeEnabled && isOnlineRef.current) {
                lastCheckedAtRef.current = Date.now();
            }

            if (mountedRef.current) {
                setLocalIsChecking(true);
                setLocalIsDownloading(false);
            }

            const task = checkAndFetchAppUpdate({
                isOnline: isOnlineRef.current,
                onPhaseChange: (phase) => {
                    if (!mountedRef.current) {
                        return;
                    }

                    setLocalIsChecking(phase === 'checking');
                    setLocalIsDownloading(phase === 'downloading');
                },
            })
                .then((result) => {
                    if (mountedRef.current) {
                        if (result.status === 'downloaded') {
                            setLocalUpdatePending(true);

                            if (result.updateId) {
                                setLocalPendingUpdateId(result.updateId);
                            }

                            setStatusMessage(result.message);
                        } else if (manual) {
                            setStatusMessage(result.message);
                        }
                    }

                    return result;
                })
                .finally(() => {
                    inFlightCheckRef.current = null;

                    if (mountedRef.current) {
                        setLocalIsChecking(false);
                        setLocalIsDownloading(false);
                    }
                });

            inFlightCheckRef.current = task;

            return task;
        },
        [],
    );

    const checkNow = useCallback(async (): Promise<AppUpdateCheckResult> => {
        return runUpdateCheck(true);
    }, [runUpdateCheck]);

    // Initial check when the device comes online and runtime updates are enabled.
    useEffect(() => {
        if (
            shouldCheckForUpdate({
                isOnline,
                isEnabled: isAppUpdatesRuntimeEnabled(Updates),
                lastCheckedAt: lastCheckedAtRef.current,
                now: Date.now(),
                throttleMs,
            })
        ) {
            void runUpdateCheck(false);
        }
    }, [isOnline, runUpdateCheck, throttleMs]);

    // Throttled check whenever the app returns to the foreground.
    useEffect(() => {
        const subscription = AppState.addEventListener(
            'change',
            (nextState) => {
                if (nextState !== 'active') {
                    return;
                }

                if (
                    shouldCheckForUpdate({
                        isOnline: isOnlineRef.current,
                        isEnabled: isAppUpdatesRuntimeEnabled(Updates),
                        lastCheckedAt: lastCheckedAtRef.current,
                        now: Date.now(),
                        throttleMs,
                    })
                ) {
                    void runUpdateCheck(false);
                }
            },
        );

        return () => {
            subscription.remove();
        };
    }, [runUpdateCheck, throttleMs]);

    // If native startup/background check already spotted an available update,
    // fetch it quietly in the background without ever reloading automatically.
    const availableUpdateKey =
        nativeUpdates?.availableUpdate?.updateId ??
        (nativeUpdates?.availableUpdate?.type === 'rollback'
            ? `rollback:${nativeUpdates.availableUpdate.createdAt?.getTime() ?? 'available'}`
            : nativeUpdates?.isUpdateAvailable
              ? 'available-update'
              : null);

    useEffect(() => {
        if (
            !nativeUpdates?.isUpdateAvailable ||
            nativeUpdates.isUpdatePending ||
            localUpdatePending ||
            nativeUpdates.isDownloading ||
            localIsDownloading ||
            !isOnline ||
            !isAppUpdatesRuntimeEnabled(Updates) ||
            !availableUpdateKey ||
            fetchedAvailableKeyRef.current === availableUpdateKey
        ) {
            return;
        }

        fetchedAvailableKeyRef.current = availableUpdateKey;
        setLocalIsDownloading(true);

        void Updates.fetchUpdateAsync()
            .then((fetchResult) => {
                if (!mountedRef.current) {
                    return;
                }

                if (fetchResult.isNew || fetchResult.isRollBackToEmbedded) {
                    setLocalUpdatePending(true);
                    const fetchedId =
                        fetchResult.manifest &&
                        'id' in fetchResult.manifest &&
                        typeof fetchResult.manifest.id === 'string'
                            ? fetchResult.manifest.id
                            : (nativeUpdates.availableUpdate?.updateId ?? null);

                    if (fetchedId) {
                        setLocalPendingUpdateId(fetchedId);
                    }

                    setStatusMessage(
                        'Update ready. Restart when convenient to apply the latest version.',
                    );
                }
            })
            .catch(() => {
                // Allow a later check to retry silently if the background fetch failed.
                fetchedAvailableKeyRef.current = null;
            })
            .finally(() => {
                if (mountedRef.current) {
                    setLocalIsDownloading(false);
                }
            });
    }, [
        availableUpdateKey,
        isOnline,
        localIsDownloading,
        localUpdatePending,
        nativeUpdates?.availableUpdate?.updateId,
        nativeUpdates?.isDownloading,
        nativeUpdates?.isUpdateAvailable,
        nativeUpdates?.isUpdatePending,
    ]);

    const isChecking = Boolean(nativeUpdates?.isChecking) || localIsChecking;
    const isDownloading =
        Boolean(nativeUpdates?.isDownloading) || localIsDownloading;
    const isUpdatePending =
        Boolean(nativeUpdates?.isUpdatePending) || localUpdatePending;

    const pendingUpdateKey =
        nativeUpdates?.downloadedUpdate?.updateId ??
        localPendingUpdateId ??
        (nativeUpdates?.downloadedUpdate?.type === 'rollback'
            ? `rollback:${nativeUpdates.downloadedUpdate.createdAt?.getTime() ?? 'pending'}`
            : isUpdatePending
              ? 'pending-update'
              : null);

    const isSafeToPromptOrApply = canPromptOrApplyUpdate(safetyState);
    const isDeferredBySafety = !isSafeToPromptOrApply;
    const isDismissed =
        pendingUpdateKey !== null && dismissedUpdateId === pendingUpdateKey;
    const isBannerVisible =
        isUpdatePending && isSafeToPromptOrApply && !isDismissed;

    const applyUpdate = useCallback(async (): Promise<boolean> => {
        if (!canPromptOrApplyUpdate(safetyStateRef.current)) {
            return false;
        }

        return reloadAppToApplyUpdate();
    }, []);

    const dismissBanner = useCallback(() => {
        if (pendingUpdateKey) {
            setDismissedUpdateId(pendingUpdateKey);
        }
    }, [pendingUpdateKey]);

    return {
        diagnostics,
        isChecking,
        isDownloading,
        isUpdatePending,
        isBannerVisible,
        isDeferredBySafety,
        statusMessage,
        checkNow,
        applyUpdate,
        dismissBanner,
    };
}
