import React, { useMemo, useState } from 'react';
import {
    Modal,
    Pressable,
    StyleSheet,
    Text,
    Vibration,
    View,
} from 'react-native';
import { Icon } from '../../../components/common/Icon';
import {
    createSelectionStyles,
    SelectionCheck,
} from '../../../components/common/selection';
import {
    formatUpdateChannelLabel,
    getAppUpdateDiagnostics,
} from '../../../services/appUpdates';
import type { AppUpdateDiagnostics } from '../../../services/appUpdates';
import { appVersionLabel } from '../../../services/appVersion';
import { projectOutbox } from '../../../services/outboxProjection';
import { useTheme, useThemedStyles } from '../../../theme';
import type { ThemeColors } from '../../../theme';
import type { OutboxCommand } from '../../../types/index';

export interface SettingsSyncTabProps {
    isOnline?: boolean | null;
    isAuthenticated?: boolean;
    lastSuccessfulSyncAt?: string | null;
    queuedCount?: number;
    outboxCommands?: OutboxCommand[];
    /** Null while the device permission is still being checked. */
    pushNotificationsEnabled?: boolean | null;
    onSyncNow?: () => void;
    onOpenOutboxDetails?: () => void;
    onRequestPushPermissions?: () => void;
    onLogout?: () => void;
    updateDiagnostics?: AppUpdateDiagnostics | null;
    isCheckingForUpdate?: boolean;
    isDownloadingUpdate?: boolean;
    isUpdatePending?: boolean;
    updateStatusMessage?: string | null;
    onCheckForUpdates?: () => void;
    onApplyUpdate?: () => void;
}

export const SettingsSyncTab: React.FC<SettingsSyncTabProps> = ({
    isOnline = true,
    isAuthenticated = true,
    lastSuccessfulSyncAt,
    queuedCount = 0,
    outboxCommands,
    pushNotificationsEnabled = null,
    onSyncNow,
    onOpenOutboxDetails,
    onRequestPushPermissions,
    onLogout,
    updateDiagnostics,
    isCheckingForUpdate = false,
    isDownloadingUpdate = false,
    isUpdatePending = false,
    updateStatusMessage = null,
    onCheckForUpdates,
    onApplyUpdate,
}) => {
    const { isDarkHud, setMode, theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const selection = useThemedStyles(createSelectionStyles);
    const [signOutModalVisible, setSignOutModalVisible] = useState(false);
    const resolvedUpdateDiagnostics = useMemo(
        () => updateDiagnostics ?? getAppUpdateDiagnostics(),
        [updateDiagnostics],
    );
    const isUpdateBusy = isCheckingForUpdate || isDownloadingUpdate;

    const projection = useMemo(
        () =>
            outboxCommands
                ? projectOutbox(
                      outboxCommands,
                      isOnline,
                      isAuthenticated,
                      undefined,
                      lastSuccessfulSyncAt,
                  )
                : null,
        [outboxCommands, isOnline, isAuthenticated, lastSuccessfulSyncAt],
    );

    const attentionCount = projection?.counts.attention ?? 0;
    const hasAttention = attentionCount > 0;
    const waitingCount = projection ? projection.counts.waiting : queuedCount;
    const submittingCount = projection?.counts.submitting ?? 0;
    const pendingCount = waitingCount + submittingCount;
    // Only actions that have not reached the server; synced ones are done.
    const unsyncedCount = projection
        ? pendingCount + attentionCount
        : queuedCount;

    let savedActionsText = 'All sent';

    if (!isAuthenticated) {
        savedActionsText = 'Sign in required to sync';
    } else if (hasAttention) {
        savedActionsText = `${attentionCount} action${attentionCount > 1 ? 's need' : ' needs'} attention`;
    } else if (submittingCount > 0) {
        savedActionsText = 'Sending to dispatch…';
    } else if (waitingCount > 0) {
        savedActionsText = 'Not sent yet';
    }

    const triggerHaptic = () => {
        try {
            Vibration.vibrate(8);
        } catch {
            // Safe fallback
        }
    };

    const chip = (
        label: string,
        tone: 'ok' | 'warn' | 'queued' | 'neutral',
    ) => (
        <View style={[styles.chip, styles[`${tone}Chip`]]}>
            <Text style={[styles.chipText, styles[`${tone}Text`]]}>
                {label}
            </Text>
        </View>
    );

    const themeOption = (
        value: 'light' | 'dark_hud',
        label: string,
        testID: string,
        a11y: string,
    ) => {
        const selected = value === 'dark_hud' ? isDarkHud : !isDarkHud;

        return (
            <Pressable
                accessibilityLabel={a11y}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => {
                    triggerHaptic();
                    setMode(value);
                }}
                style={({ pressed }) => [
                    styles.segment,
                    selected && selection.segmentSelected,
                    pressed && styles.pressed,
                ]}
                testID={testID}
            >
                {selected ? <SelectionCheck /> : null}
                <Text
                    style={[
                        styles.segmentText,
                        selected && selection.segmentTextSelected,
                    ]}
                >
                    {label}
                </Text>
            </Pressable>
        );
    };

    return (
        <View style={styles.container} testID="settings-sync-tab">
            <Text accessibilityRole="header" style={styles.heading}>
                Display
            </Text>
            <View style={styles.segments} testID="theme-selector-card">
                {themeOption(
                    'light',
                    'Daylight',
                    'theme-option-light',
                    'Daylight outdoor theme',
                )}
                {themeOption(
                    'dark_hud',
                    'Dark HUD',
                    'theme-option-dark',
                    'Dark HUD night theme',
                )}
            </View>
            <Text style={styles.caption}>
                Daylight for bright sun. Dark HUD for night and in the cab.
            </Text>

            <Text accessibilityRole="header" style={styles.heading}>
                Sync
            </Text>
            <View style={styles.surface}>
                <View style={styles.row}>
                    <View style={styles.iconCircle}>
                        <Icon
                            color={theme.textPrimary}
                            name="cloud"
                            size={20}
                        />
                    </View>
                    <View style={styles.flex}>
                        <Text style={styles.rowTitle}>Connection</Text>
                        <Text style={styles.secondary}>
                            {lastSuccessfulSyncAt
                                ? `Last synced ${syncedAgo(lastSuccessfulSyncAt)}`
                                : 'Not synced yet'}
                        </Text>
                    </View>
                    {isOnline === false
                        ? chip('Offline', 'warn')
                        : chip('Online', 'ok')}
                </View>

                <Pressable
                    accessibilityHint="Opens the saved actions sheet"
                    accessibilityLabel="View saved actions"
                    accessibilityRole="button"
                    disabled={!onOpenOutboxDetails}
                    onPress={onOpenOutboxDetails}
                    style={({ pressed }) => [
                        styles.row,
                        styles.divider,
                        pressed && styles.rowPressed,
                    ]}
                    testID="open-outbox-sheet-btn"
                >
                    <View style={styles.iconCircle}>
                        <Icon color={theme.textPrimary} name="sync" size={20} />
                    </View>
                    <View style={styles.flex}>
                        <Text style={styles.rowTitle}>Saved actions</Text>
                        <Text style={styles.secondary}>{savedActionsText}</Text>
                    </View>
                    {hasAttention || !isAuthenticated
                        ? chip('Needs attention', 'warn')
                        : pendingCount > 0
                          ? chip(`${pendingCount} waiting to sync`, 'queued')
                          : chip('Synced', 'ok')}
                </Pressable>
                {(projection
                    ? projection.canSyncNow || projection.isProcessing
                    : pendingCount > 0) &&
                isOnline !== false &&
                onSyncNow ? (
                    <View style={styles.inset}>
                        <Pressable
                            accessibilityLabel="Sync saved actions now"
                            accessibilityRole="button"
                            onPress={() => {
                                triggerHaptic();
                                onSyncNow();
                            }}
                            style={({ pressed }) => [
                                styles.primaryButton,
                                pressed && styles.pressed,
                            ]}
                            testID="sync-outbox-now-btn"
                        >
                            <Text style={styles.primaryButtonText}>
                                Sync now ({unsyncedCount})
                            </Text>
                        </Pressable>
                    </View>
                ) : hasAttention &&
                  !projection?.canSyncNow &&
                  onOpenOutboxDetails ? (
                    <View style={styles.inset}>
                        <Pressable
                            accessibilityLabel="Review saved actions"
                            accessibilityRole="button"
                            onPress={() => {
                                triggerHaptic();
                                onOpenOutboxDetails();
                            }}
                            style={({ pressed }) => [
                                styles.secondaryButton,
                                pressed && styles.pressed,
                            ]}
                            testID="review-outbox-attention-btn"
                        >
                            <Text style={styles.secondaryButtonText}>
                                Review saved actions
                            </Text>
                        </Pressable>
                    </View>
                ) : null}

                <View style={[styles.row, styles.divider]}>
                    <View style={styles.iconCircle}>
                        <Icon color={theme.textPrimary} name="bell" size={20} />
                    </View>
                    <Text style={[styles.rowTitle, styles.flex]}>
                        Push alerts
                    </Text>
                    {pushNotificationsEnabled === null
                        ? chip('Checking…', 'neutral')
                        : pushNotificationsEnabled
                          ? chip('Active', 'ok')
                          : chip('Disabled', 'warn')}
                </View>
                {pushNotificationsEnabled === false &&
                onRequestPushPermissions ? (
                    <View style={styles.inset}>
                        <Pressable
                            accessibilityLabel="Enable push notifications"
                            accessibilityRole="button"
                            onPress={() => {
                                triggerHaptic();
                                onRequestPushPermissions();
                            }}
                            style={({ pressed }) => [
                                styles.secondaryButton,
                                pressed && styles.pressed,
                            ]}
                            testID="enable-push-btn"
                        >
                            <Text style={styles.secondaryButtonText}>
                                Enable push alerts
                            </Text>
                        </Pressable>
                    </View>
                ) : null}

                <View style={[styles.row, styles.divider]}>
                    <View style={styles.iconCircle}>
                        <Icon
                            color={theme.textPrimary}
                            name="tablet"
                            size={20}
                        />
                    </View>
                    <View style={styles.flex}>
                        <Text style={styles.rowTitle}>Field app version</Text>
                        <Text
                            style={styles.secondary}
                            testID="app-update-channel-label"
                        >
                            {formatUpdateChannelLabel(
                                resolvedUpdateDiagnostics,
                            )}
                        </Text>
                    </View>
                    <Text style={styles.version}>{appVersionLabel()}</Text>
                </View>
                {resolvedUpdateDiagnostics.isEmergencyLaunch ? (
                    <View
                        style={styles.inset}
                        testID="app-update-emergency-badge"
                    >
                        <View style={styles.emergencyBanner}>
                            <Icon
                                color={theme.warningOrangeText}
                                name="alert-circle"
                                size={16}
                            />
                            <Text style={styles.emergencyBannerText}>
                                Fallback build active after an update error
                            </Text>
                        </View>
                    </View>
                ) : null}
                {updateStatusMessage ? (
                    <View style={styles.inset}>
                        <Text
                            accessibilityLiveRegion="polite"
                            style={styles.secondary}
                            testID="app-update-status-message"
                        >
                            {updateStatusMessage}
                        </Text>
                    </View>
                ) : null}
                {isUpdatePending && onApplyUpdate ? (
                    <View style={styles.inset}>
                        <Pressable
                            accessibilityLabel="Restart to update app"
                            accessibilityRole="button"
                            onPress={() => {
                                triggerHaptic();
                                onApplyUpdate();
                            }}
                            style={({ pressed }) => [
                                styles.primaryButton,
                                pressed && styles.pressed,
                            ]}
                            testID="settings-apply-update-btn"
                        >
                            <Text style={styles.primaryButtonText}>
                                Restart to update
                            </Text>
                        </Pressable>
                    </View>
                ) : onCheckForUpdates ? (
                    <View style={styles.inset}>
                        <Pressable
                            accessibilityLabel={
                                isDownloadingUpdate
                                    ? 'Downloading update'
                                    : isCheckingForUpdate
                                      ? 'Checking for updates'
                                      : 'Check for updates'
                            }
                            accessibilityRole="button"
                            accessibilityState={{
                                busy: isUpdateBusy,
                                disabled: isUpdateBusy,
                            }}
                            disabled={isUpdateBusy}
                            onPress={() => {
                                triggerHaptic();
                                onCheckForUpdates();
                            }}
                            style={({ pressed }) => [
                                styles.secondaryButton,
                                isUpdateBusy && styles.disabledButton,
                                pressed && styles.pressed,
                            ]}
                            testID="settings-check-updates-btn"
                        >
                            <Text style={styles.secondaryButtonText}>
                                {isDownloadingUpdate
                                    ? 'Downloading update…'
                                    : isCheckingForUpdate
                                      ? 'Checking for updates…'
                                      : 'Check for updates'}
                            </Text>
                        </Pressable>
                    </View>
                ) : null}
            </View>

            <Text accessibilityRole="header" style={styles.heading}>
                Account
            </Text>
            <View style={styles.surface}>
                <Pressable
                    accessibilityLabel="Start sign out"
                    accessibilityRole="button"
                    disabled={!onLogout}
                    onPress={() => {
                        triggerHaptic();
                        setSignOutModalVisible(true);
                    }}
                    style={({ pressed }) => [
                        styles.row,
                        pressed && styles.rowPressed,
                    ]}
                    testID="btn-sign-out"
                >
                    <View style={[styles.iconCircle, styles.dangerCircle]}>
                        <Icon
                            color={theme.hazardRedText}
                            name="log-out"
                            size={20}
                        />
                    </View>
                    <View style={styles.flex}>
                        <Text style={[styles.rowTitle, styles.danger]}>
                            Sign out
                        </Text>
                        <Text style={styles.secondary}>
                            End this field session on this phone
                        </Text>
                    </View>
                    <Icon
                        color={theme.textSecondary}
                        name="chevron-right"
                        size={20}
                    />
                </Pressable>
            </View>

            <Modal
                animationType="fade"
                onRequestClose={() => setSignOutModalVisible(false)}
                statusBarTranslucent
                transparent
                visible={signOutModalVisible}
            >
                <View
                    accessibilityViewIsModal
                    style={styles.modalOverlay}
                    testID="profile-sign-out-modal"
                >
                    <Pressable
                        accessibilityLabel="Dismiss sign out dialog"
                        onPress={() => setSignOutModalVisible(false)}
                        style={StyleSheet.absoluteFill}
                    />
                    <View style={styles.dialog}>
                        <Text
                            accessibilityRole="header"
                            style={styles.dialogTitle}
                        >
                            Sign out of the field app?
                        </Text>
                        <Text style={styles.dialogBody}>
                            {unsyncedCount > 0
                                ? `You have ${unsyncedCount} unsynced action(s) stored on this device. Signing out will pause syncing until you log back in.`
                                : 'You can sign back in when you need to access field work.'}
                        </Text>
                        <View style={styles.dialogActions}>
                            <Pressable
                                accessibilityLabel="Cancel sign out"
                                accessibilityRole="button"
                                onPress={() => setSignOutModalVisible(false)}
                                style={({ pressed }) => [
                                    styles.secondaryButton,
                                    styles.flex,
                                    pressed && styles.pressed,
                                ]}
                                testID="cancel-profile-sign-out"
                            >
                                <Text style={styles.secondaryButtonText}>
                                    Cancel
                                </Text>
                            </Pressable>
                            <Pressable
                                accessibilityLabel="Confirm sign out"
                                accessibilityRole="button"
                                onPress={() => {
                                    triggerHaptic();
                                    setSignOutModalVisible(false);
                                    onLogout?.();
                                }}
                                style={({ pressed }) => [
                                    styles.dangerButton,
                                    pressed && styles.pressed,
                                ]}
                                testID="confirm-profile-sign-out"
                            >
                                <Text style={styles.dangerButtonText}>
                                    Sign out
                                </Text>
                            </Pressable>
                        </View>
                    </View>
                </View>
            </Modal>
        </View>
    );
};

/** "2 min ago", "3 h ago", or the date for older syncs. */
function syncedAgo(iso: string): string {
    const time = new Date(iso).getTime();

    if (Number.isNaN(time)) {
        return 'earlier';
    }

    const minutes = Math.max(0, Math.round((Date.now() - time) / 60_000));

    if (minutes < 1) {
        return 'just now';
    }

    if (minutes < 60) {
        return `${minutes} min ago`;
    }

    const hours = Math.round(minutes / 60);

    if (hours < 24) {
        return `${hours} h ago`;
    }

    return new Date(iso).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
    });
}

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        container: {
            gap: 8,
        },
        flex: {
            flex: 1,
            minWidth: 0,
        },
        heading: {
            color: theme.textSecondary,
            fontSize: 14,
            fontWeight: '700',
            marginTop: 16,
        },
        segments: {
            flexDirection: 'row',
            gap: 8,
        },
        segment: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            flex: 1,
            flexDirection: 'row',
            gap: 8,
            justifyContent: 'center',
            minHeight: 56,
        },
        segmentText: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        caption: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 20,
        },
        surface: {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: 12,
            borderWidth: 1,
            overflow: 'hidden',
        },
        row: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 16,
            minHeight: 64,
            paddingHorizontal: 16,
            paddingVertical: 12,
        },
        rowPressed: {
            backgroundColor: theme.surfaceHighlight,
        },
        divider: {
            borderTopColor: theme.border,
            borderTopWidth: 1,
        },
        inset: {
            paddingBottom: 12,
            paddingHorizontal: 16,
        },
        iconCircle: {
            alignItems: 'center',
            backgroundColor: theme.borderSubtle,
            borderRadius: 20,
            height: 40,
            justifyContent: 'center',
            width: 40,
        },
        dangerCircle: {
            backgroundColor: theme.hazardRedLight,
        },
        rowTitle: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        danger: {
            color: theme.hazardRedText,
        },
        secondary: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 19,
        },
        version: {
            color: theme.textSecondary,
            fontSize: 14,
            fontWeight: '500',
        },
        emergencyBanner: {
            alignItems: 'center',
            backgroundColor: theme.warningOrangeLight,
            borderColor: theme.warningOrange,
            borderRadius: 8,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 8,
            paddingHorizontal: 12,
            paddingVertical: 8,
        },
        emergencyBannerText: {
            color: theme.warningOrangeText,
            flex: 1,
            fontSize: 13,
            fontWeight: '500',
            lineHeight: 18,
        },
        disabledButton: {
            opacity: 0.6,
        },
        chip: {
            alignItems: 'center',
            borderRadius: 999,
            justifyContent: 'center',
            minHeight: 28,
            paddingHorizontal: 10,
        },
        chipText: {
            fontSize: 12,
            fontWeight: '700',
        },
        okChip: { backgroundColor: theme.successEmeraldLight },
        okText: { color: theme.successEmeraldText },
        warnChip: { backgroundColor: theme.warningOrangeLight },
        warnText: { color: theme.warningOrangeText },
        queuedChip: { backgroundColor: theme.actionCobaltLight },
        queuedText: {
            color:
                theme.mode === 'dark_hud'
                    ? theme.textPrimary
                    : theme.actionCobalt,
        },
        neutralChip: { backgroundColor: theme.surfaceHighlight },
        neutralText: { color: theme.textSecondary },
        primaryButton: {
            alignItems: 'center',
            backgroundColor: theme.brandAmber,
            borderRadius: 12,
            justifyContent: 'center',
            minHeight: 56,
        },
        primaryButtonText: {
            color: theme.surfaceDark,
            fontSize: 16,
            fontWeight: '700',
        },
        secondaryButton: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            justifyContent: 'center',
            minHeight: 48,
        },
        secondaryButtonText: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        dangerButton: {
            alignItems: 'center',
            backgroundColor: theme.hazardRed,
            borderRadius: 12,
            flex: 1,
            justifyContent: 'center',
            minHeight: 48,
        },
        dangerButtonText: {
            color: theme.textInverse,
            fontSize: 16,
            fontWeight: '700',
        },
        pressed: {
            opacity: 0.85,
        },
        modalOverlay: {
            alignItems: 'center',
            backgroundColor: `${theme.surfaceDark}B8`,
            flex: 1,
            justifyContent: 'center',
            padding: 24,
        },
        dialog: {
            backgroundColor: theme.surface,
            borderRadius: 16,
            gap: 12,
            maxWidth: 420,
            padding: 20,
            width: '100%',
        },
        dialogTitle: {
            color: theme.textPrimary,
            fontSize: 18,
            fontWeight: '700',
        },
        dialogBody: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 20,
        },
        dialogActions: {
            flexDirection: 'row',
            gap: 12,
            marginTop: 8,
        },
    });
