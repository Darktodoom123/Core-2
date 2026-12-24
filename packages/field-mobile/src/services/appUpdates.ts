import type * as UpdatesType from 'expo-updates';

export const DEFAULT_UPDATE_CHECK_THROTTLE_MS = 15 * 60 * 1000;
export const CLIENT_VERSION_TAG_MAX_LENGTH = 32;

export interface AppUpdateDiagnostics {
    isEnabled: boolean;
    channel: string | null;
    updateId: string | null;
    shortUpdateId: string | null;
    runtimeVersion: string | null;
    isEmbeddedLaunch: boolean;
    isEmergencyLaunch: boolean;
    createdAt: Date | null;
}

export interface AppUpdateSafetyState {
    hasActiveSos: boolean;
    hasUnsavedForm: boolean;
    isOutboxSubmitting: boolean;
}

export interface ShouldCheckForUpdateOptions {
    isOnline: boolean;
    isEnabled: boolean;
    lastCheckedAt: number | null;
    now: number;
    throttleMs?: number;
}

export type AppUpdateCheckStatus =
    'disabled' | 'offline' | 'up_to_date' | 'downloaded' | 'error';

export interface AppUpdateCheckResult {
    status: AppUpdateCheckStatus;
    message: string;
    updateId?: string | null;
}

let updatesLoadFailed = false;

/**
 * Loads `expo-updates` lazily with a synchronous literal `require` so Metro
 * bundles it in native builds, Jest intercepts it with `jest.mock`, and plain
 * Node unit tests (`tsx --test`) cleanly fall back to `null`.
 */
export function loadUpdatesModule(): typeof UpdatesType | null {
    if (updatesLoadFailed) {
        return null;
    }

    try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        return require('expo-updates') as typeof UpdatesType;
    } catch {
        updatesLoadFailed = true;

        return null;
    }
}

export function isDevRuntime(): boolean {
    return typeof __DEV__ !== 'undefined' && Boolean(__DEV__);
}

export function isAppUpdatesRuntimeEnabled(
    updates: typeof UpdatesType | null = loadUpdatesModule(),
): boolean {
    return !isDevRuntime() && Boolean(updates?.isEnabled);
}

export function shortenUpdateId(updateId?: string | null): string | null {
    if (typeof updateId !== 'string') {
        return null;
    }

    const trimmed = updateId.trim();

    if (!trimmed) {
        return null;
    }

    return trimmed.slice(0, 8);
}

function normalizeString(value: unknown): string | null {
    if (typeof value !== 'string') {
        return null;
    }

    const trimmed = value.trim();

    return trimmed.length > 0 ? trimmed : null;
}

function normalizeDate(value: unknown): Date | null {
    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? null : value;
    }

    if (typeof value === 'string' && value.trim().length > 0) {
        const parsed = new Date(value);

        return Number.isNaN(parsed.getTime()) ? null : parsed;
    }

    return null;
}

/**
 * Reads runtime OTA update diagnostics from `expo-updates` without ever throwing,
 * even in dev builds, Jest tests, or plain Node test environments.
 */
export function getAppUpdateDiagnostics(): AppUpdateDiagnostics {
    const updates = loadUpdatesModule();

    if (!updates) {
        return {
            isEnabled: false,
            channel: null,
            updateId: null,
            shortUpdateId: null,
            runtimeVersion: null,
            isEmbeddedLaunch: true,
            isEmergencyLaunch: false,
            createdAt: null,
        };
    }

    try {
        const updateId = normalizeString(updates.updateId);

        return {
            isEnabled: Boolean(updates.isEnabled),
            channel: normalizeString(updates.channel),
            updateId,
            shortUpdateId: shortenUpdateId(updateId),
            runtimeVersion: normalizeString(updates.runtimeVersion),
            isEmbeddedLaunch:
                typeof updates.isEmbeddedLaunch === 'boolean'
                    ? updates.isEmbeddedLaunch
                    : true,
            isEmergencyLaunch: Boolean(updates.isEmergencyLaunch),
            createdAt: normalizeDate(updates.createdAt),
        };
    } catch {
        return {
            isEnabled: false,
            channel: null,
            updateId: null,
            shortUpdateId: null,
            runtimeVersion: null,
            isEmbeddedLaunch: true,
            isEmergencyLaunch: false,
            createdAt: null,
        };
    }
}

/**
 * Returns true ONLY when it is safe to show an update prompt or restart the app:
 * no active SOS emergency, no open unsaved inspection/handover form, and no
 * outbox command currently submitting.
 */
export function canPromptOrApplyUpdate(state: AppUpdateSafetyState): boolean {
    return (
        !state.hasActiveSos &&
        !state.hasUnsavedForm &&
        !state.isOutboxSubmitting
    );
}

/**
 * Throttle guard for automatic background OTA update checks.
 */
export function shouldCheckForUpdate({
    isOnline,
    isEnabled,
    lastCheckedAt,
    now,
    throttleMs = DEFAULT_UPDATE_CHECK_THROTTLE_MS,
}: ShouldCheckForUpdateOptions): boolean {
    if (!isOnline || !isEnabled) {
        return false;
    }

    if (lastCheckedAt === null) {
        return true;
    }

    return now - lastCheckedAt >= throttleMs;
}

/**
 * Formats a compact version tag guaranteed to fit within Laravel's
 * `RegisterDeviceTokenRequest` `max:32` validation rule (e.g., `1.1.0` when
 * embedded or `1.1.0+a1b2c3d4` when running an OTA update).
 */
export function buildClientVersionTag(
    appVersion?: string | null,
    updateId?: string | null,
): string | undefined {
    const version = normalizeString(appVersion);

    if (!version) {
        return undefined;
    }

    const shortId = shortenUpdateId(updateId);

    if (!shortId) {
        return version.slice(0, CLIENT_VERSION_TAG_MAX_LENGTH);
    }

    const suffix = `+${shortId}`;

    if (version.length + suffix.length <= CLIENT_VERSION_TAG_MAX_LENGTH) {
        return `${version}${suffix}`;
    }

    const maxVersionLength = CLIENT_VERSION_TAG_MAX_LENGTH - suffix.length;

    if (maxVersionLength > 0) {
        return `${version.slice(0, maxVersionLength)}${suffix}`;
    }

    return version.slice(0, CLIENT_VERSION_TAG_MAX_LENGTH);
}

/**
 * Formats an operator-friendly channel and bundle status line for Settings,
 * e.g. `production · a1b2c3d4`, `preview · Embedded build`, or `Embedded build`.
 */
export function formatUpdateChannelLabel(
    diagnostics: AppUpdateDiagnostics,
): string {
    const channel = normalizeString(diagnostics.channel);
    const shortId =
        normalizeString(diagnostics.shortUpdateId) ??
        shortenUpdateId(diagnostics.updateId);
    const bundleLabel =
        !diagnostics.isEmbeddedLaunch && shortId ? shortId : 'Embedded build';

    return channel ? `${channel} · ${bundleLabel}` : bundleLabel;
}

function extractManifestUpdateId(manifest: unknown): string | null {
    if (!manifest || typeof manifest !== 'object') {
        return null;
    }

    const rawId = (manifest as { id?: unknown }).id;

    return normalizeString(rawId);
}

/**
 * Checks for and downloads an OTA update quietly when updates are enabled and
 * the device is online. Never triggers a reload and never exposes raw native
 * error strings.
 */
export async function checkAndFetchAppUpdate({
    isOnline,
    onPhaseChange,
}: {
    isOnline: boolean;
    onPhaseChange?: (phase: 'checking' | 'downloading') => void;
}): Promise<AppUpdateCheckResult> {
    const updates = loadUpdatesModule();

    if (!isAppUpdatesRuntimeEnabled(updates) || !updates) {
        return {
            status: 'disabled',
            message: 'Automatic updates are unavailable in this build.',
        };
    }

    if (!isOnline) {
        return {
            status: 'offline',
            message: 'Connect to the internet to check for updates.',
        };
    }

    try {
        onPhaseChange?.('checking');
        const checkResult = await updates.checkForUpdateAsync();

        if (!checkResult.isAvailable && !checkResult.isRollBackToEmbedded) {
            return {
                status: 'up_to_date',
                message: 'You are on the latest version.',
            };
        }

        onPhaseChange?.('downloading');
        const fetchResult = await updates.fetchUpdateAsync();

        if (fetchResult.isNew || fetchResult.isRollBackToEmbedded) {
            const downloadedUpdateId = extractManifestUpdateId(
                fetchResult.manifest,
            );

            return {
                status: 'downloaded',
                message:
                    'Update ready. Restart when convenient to apply the latest version.',
                updateId: downloadedUpdateId,
            };
        }

        return {
            status: 'up_to_date',
            message: 'You are on the latest version.',
        };
    } catch {
        return {
            status: 'error',
            message: "Couldn't check for updates right now. Try again later.",
        };
    }
}

/**
 * Reloads the app bundle to apply a downloaded OTA update. Guarded against
 * development and disabled runtimes and never throws unhandled rejections.
 */
export async function reloadAppToApplyUpdate(): Promise<boolean> {
    const updates = loadUpdatesModule();

    if (!isAppUpdatesRuntimeEnabled(updates) || !updates) {
        return false;
    }

    try {
        await updates.reloadAsync();

        return true;
    } catch {
        return false;
    }
}
