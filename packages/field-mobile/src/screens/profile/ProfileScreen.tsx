import React, { useCallback, useEffect, useState } from 'react';
import {
    Pressable,
    RefreshControl,
    ScrollView,
    StyleSheet,
    Text,
    Vibration,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '../../components/common/Icon';
import { SkeletonList } from '../../components/common/skeleton-list';
import type { FieldApiClient } from '../../services/apiClient';
import type { AppUpdateDiagnostics } from '../../services/appUpdates';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import type { AccountDetailsResponse } from '../../types/account';
import type { OutboxCommand } from '../../types/index';
import { AccountUnavailable } from './components/AccountUnavailable';
import { ActivityTab } from './components/ActivityTab';
import { ConfirmPasswordModal } from './components/ConfirmPasswordModal';
import { EmailChangeModal } from './components/EmailChangeModal';
import { OtpSecurityModal } from './components/OtpSecurityModal';
import { ProfileInfoTab } from './components/ProfileInfoTab';
import { ProfileTabs } from './components/ProfileTabs';
import { SecurityTab } from './components/SecurityTab';
import { SettingsSyncTab } from './components/SettingsSyncTab';

// Shown instead of the raw network error, which means nothing to an operator.
const REFRESH_FAILED =
    "Couldn't refresh your account. Showing the details last loaded.";

export type ProfileTab = 'profile' | 'security' | 'activity' | 'settings';

export interface ProfileScreenProps {
    apiClient: FieldApiClient;
    initialAccountData?: AccountDetailsResponse | null;
    assignedAssetLabel?: string | null;
    isOnline?: boolean | null;
    queuedCount?: number;
    outboxCommands?: OutboxCommand[];
    /** Null while the device permission is still being checked. */
    pushNotificationsEnabled?: boolean | null;
    onRequestPushPermissions?: () => void;
    onSyncNow?: () => void;
    onOpenOutboxDetails?: () => void;
    onLogout?: () => void;
    onBack: () => void;
    initialTab?: ProfileTab;
    userName?: string | null;
    userRole?: string | null;
    isAuthenticated?: boolean;
    lastSuccessfulSyncAt?: string | null;
    updateDiagnostics?: AppUpdateDiagnostics | null;
    isCheckingForUpdate?: boolean;
    isDownloadingUpdate?: boolean;
    isUpdatePending?: boolean;
    updateStatusMessage?: string | null;
    onCheckForUpdates?: () => void;
    onApplyUpdate?: () => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
    apiClient,
    initialAccountData = null,
    assignedAssetLabel,
    isOnline = true,
    isAuthenticated = true,
    lastSuccessfulSyncAt,
    queuedCount = 0,
    outboxCommands,
    pushNotificationsEnabled = null,
    onRequestPushPermissions,
    onSyncNow,
    onOpenOutboxDetails,
    onLogout,
    onBack,
    initialTab = 'profile',
    userName,
    updateDiagnostics,
    isCheckingForUpdate = false,
    isDownloadingUpdate = false,
    isUpdatePending = false,
    updateStatusMessage,
    onCheckForUpdates,
    onApplyUpdate,
}) => {
    const { isDarkHud, theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const [activeTab, setActiveTab] = useState<ProfileTab>(initialTab);
    const [accountData, setAccountData] =
        useState<AccountDetailsResponse | null>(initialAccountData);
    const [isLoading, setIsLoading] = useState(!initialAccountData);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Modals
    const [emailModalVisible, setEmailModalVisible] = useState(false);
    const [otpModalVisible, setOtpModalVisible] = useState(false);
    const [otpAction, setOtpAction] = useState<'enable' | 'disable'>('enable');

    // Confirm password modal for revoking other sessions
    const [confirmModalVisible, setConfirmModalVisible] = useState(false);
    const [confirmModalError, setConfirmModalError] = useState<string | null>(
        null,
    );
    const [isRevokingOthers, setIsRevokingOthers] = useState(false);
    const [toastMessage, setToastMessage] = useState<string | null>(null);

    const showToast = (msg: string) => {
        setToastMessage(msg);
        setTimeout(() => setToastMessage(null), 3500);
    };

    const fetchAccountData = useCallback(async () => {
        try {
            const data = await apiClient.getAccountDetails();
            setAccountData(data);
            setError(null);
        } catch {
            setError(REFRESH_FAILED);
        } finally {
            setIsLoading(false);
            setRefreshing(false);
        }
    }, [apiClient]);

    useEffect(() => {
        let isMounted = true;

        apiClient
            .getAccountDetails()
            .then((data) => {
                if (isMounted) {
                    setAccountData(data);
                }
            })
            .catch(() => {
                if (isMounted) {
                    setError(REFRESH_FAILED);
                }
            })
            .finally(() => {
                if (isMounted) {
                    setIsLoading(false);
                    setRefreshing(false);
                }
            });

        return () => {
            isMounted = false;
        };
    }, [apiClient]);

    const handleRefresh = async () => {
        setRefreshing(true);
        setError(null);
        await fetchAccountData();
    };

    const handleConfirmRevokeOtherSessions = async (password: string) => {
        setIsRevokingOthers(true);
        setConfirmModalError(null);

        try {
            const res = await apiClient.revokeOtherSessions({
                currentPassword: password,
            });
            setConfirmModalVisible(false);
            setConfirmModalError(null);
            showToast(
                res.message || 'All other sessions have been signed out.',
            );
            void fetchAccountData();
        } catch (err: any) {
            setConfirmModalError(
                err.message ||
                    'The provided password does not match our records.',
            );
        } finally {
            setIsRevokingOthers(false);
        }
    };

    // Account tabs show only what the server returned. Without it they say
    // so; Settings (theme, sync, sign out) works without the account.
    const needsAccount = activeTab !== 'settings';
    const signedInAs = accountData?.profile.name || userName;

    const handleTabSwitch = (tab: ProfileTab) => {
        if (tab !== activeTab) {
            try {
                // Tactile selection feedback (Apple iOS / Linear HIG)
                // eslint-disable-next-line @typescript-eslint/no-require-imports
                const Haptics = require('expo-haptics');
                Haptics.selectionAsync?.();
            } catch {
                try {
                    Vibration.vibrate(8);
                } catch {
                    // Ignore in testing/unsupported environments
                }
            }

            setActiveTab(tab);
        }
    };

    // Bottom inset only: the navigator already pads for the status bar.
    return (
        <SafeAreaView
            edges={['bottom']}
            style={[styles.safeArea, isDarkHud && styles.darkSafeArea]}
            testID="profile-screen"
        >
            {/* Top Bar */}
            <View style={[styles.topBar]}>
                <Pressable
                    accessibilityLabel="Back"
                    accessibilityRole="button"
                    onPress={onBack}
                    style={({ pressed }) => [
                        styles.backBtn,
                        isDarkHud && styles.darkBackBtn,
                        pressed && styles.pressed,
                    ]}
                    testID="profile-screen-back"
                >
                    <Icon color={theme.textPrimary} name="back" size={24} />
                </Pressable>

                <View style={styles.topBarCenter}>
                    <Text
                        accessibilityRole="header"
                        style={[styles.screenTitle]}
                    >
                        Account & Security
                    </Text>
                    <Text style={[styles.screenSubtitle]}>
                        {signedInAs
                            ? `Signed in as ${signedInAs}`
                            : 'Your account'}
                    </Text>
                </View>

                <View
                    style={[
                        styles.statusPill,
                        isOnline === false
                            ? styles.statusPillOffline
                            : styles.statusPillOnline,
                    ]}
                    testID="profile-status-chip"
                >
                    <Text
                        style={[
                            styles.statusText,
                            isOnline === false
                                ? styles.statusTextOffline
                                : styles.statusTextOnline,
                        ]}
                    >
                        {isOnline === false ? 'Offline' : 'Online'}
                    </Text>
                </View>
            </View>

            <ProfileTabs active={activeTab} onChange={handleTabSwitch} />

            {/* Global Toast Alert Banner */}
            {toastMessage ? (
                <View style={styles.toastBanner}>
                    <Text style={styles.toastText}>{toastMessage}</Text>
                </View>
            ) : null}

            {/* Error Banner with Retry */}
            {/* Without account data the unavailable panel says it instead. */}
            {error && accountData ? (
                <View style={styles.errorBanner}>
                    <Text style={styles.errorBannerText}>{error}</Text>
                    <Pressable
                        accessibilityLabel="Retry loading profile"
                        onPress={fetchAccountData}
                        style={styles.retryBtn}
                    >
                        <Text style={styles.retryBtnText}>Retry</Text>
                    </Pressable>
                </View>
            ) : null}

            {/* Main Content Area */}
            {needsAccount && isLoading && !refreshing && !accountData ? (
                <View style={styles.loadingContainer}>
                    <SkeletonList
                        label="Loading your account"
                        rows={4}
                        testID="profile-loading"
                    />
                </View>
            ) : (
                <ScrollView
                    contentContainerStyle={styles.scrollContent}
                    refreshControl={
                        <RefreshControl
                            colors={[theme.brandAmber]}
                            onRefresh={handleRefresh}
                            refreshing={refreshing}
                            tintColor={theme.brandAmberText}
                        />
                    }
                    showsVerticalScrollIndicator={false}
                    testID="profile-screen-content"
                >
                    {needsAccount && !accountData ? (
                        <AccountUnavailable
                            isOnline={isOnline}
                            onRetry={handleRefresh}
                        />
                    ) : null}

                    {activeTab === 'profile' && accountData ? (
                        <ProfileInfoTab
                            apiClient={apiClient}
                            assignedAssetLabel={assignedAssetLabel}
                            isOnline={isOnline}
                            onEmailChangeClick={() =>
                                setEmailModalVisible(true)
                            }
                            onPhoneUpdated={(newPhone) => {
                                if (accountData) {
                                    setAccountData({
                                        ...accountData,
                                        profile: {
                                            ...accountData.profile,
                                            phone: newPhone,
                                        },
                                    });
                                }
                            }}
                            profile={accountData.profile}
                        />
                    ) : null}

                    {activeTab === 'security' && accountData ? (
                        <SecurityTab
                            apiClient={apiClient}
                            onOpenOtpModal={(action) => {
                                setOtpAction(action);
                                setOtpModalVisible(true);
                            }}
                            onSecurityUpdated={fetchAccountData}
                            role={accountData.profile.role}
                            security={accountData.security}
                            trustedDevices={accountData.trusted_devices ?? []}
                            userEmail={accountData.profile.email}
                        />
                    ) : null}

                    {activeTab === 'activity' && accountData ? (
                        <ActivityTab
                            apiClient={apiClient}
                            onRevokeOthersClick={() => {
                                setConfirmModalError(null);
                                setConfirmModalVisible(true);
                            }}
                            onSessionsUpdated={fetchAccountData}
                            recentActivity={accountData.recent_activity}
                            sessions={accountData.sessions ?? []}
                        />
                    ) : null}

                    {activeTab === 'settings' ? (
                        <SettingsSyncTab
                            isAuthenticated={isAuthenticated}
                            isCheckingForUpdate={isCheckingForUpdate}
                            isDownloadingUpdate={isDownloadingUpdate}
                            isOnline={isOnline}
                            isUpdatePending={isUpdatePending}
                            lastSuccessfulSyncAt={lastSuccessfulSyncAt}
                            onApplyUpdate={onApplyUpdate}
                            onCheckForUpdates={onCheckForUpdates}
                            onLogout={onLogout}
                            onOpenOutboxDetails={onOpenOutboxDetails}
                            onRequestPushPermissions={onRequestPushPermissions}
                            onSyncNow={onSyncNow}
                            outboxCommands={outboxCommands}
                            pushNotificationsEnabled={pushNotificationsEnabled}
                            queuedCount={queuedCount}
                            updateDiagnostics={updateDiagnostics}
                            updateStatusMessage={updateStatusMessage}
                        />
                    ) : null}
                </ScrollView>
            )}

            {/* Email Change Re-authentication & Verification Modal */}
            <EmailChangeModal
                apiClient={apiClient}
                currentEmail={accountData?.profile.email ?? ''}
                onClose={() => setEmailModalVisible(false)}
                onSuccess={(newEmail) => {
                    showToast('Email updated and verified successfully.');

                    if (accountData) {
                        setAccountData({
                            ...accountData,
                            profile: {
                                ...accountData.profile,
                                email: newEmail,
                            },
                        });
                    }
                }}
                visible={emailModalVisible}
            />

            {/* 2FA Enable/Disable OTP Wizard Modal */}
            <OtpSecurityModal
                action={otpAction}
                apiClient={apiClient}
                email={accountData?.profile.email}
                onClose={() => setOtpModalVisible(false)}
                onSuccess={(newStatus) => {
                    showToast(
                        newStatus
                            ? 'Two-factor authentication enabled successfully.'
                            : 'Two-factor authentication disabled.',
                    );

                    if (accountData) {
                        setAccountData({
                            ...accountData,
                            security: {
                                ...accountData.security,
                                email_otp_enabled: newStatus,
                            },
                        });
                    }
                }}
                visible={otpModalVisible}
            />

            {/* Confirm Password Modal for Revoking Other Sessions */}
            <ConfirmPasswordModal
                confirmLabel="Sign out everywhere else"
                description="Every other phone and browser signed in as you will be signed out. This phone stays signed in."
                errorMessage={confirmModalError}
                isDestructive={true}
                isLoading={isRevokingOthers}
                onClose={() => {
                    setConfirmModalError(null);
                    setConfirmModalVisible(false);
                }}
                onConfirm={handleConfirmRevokeOtherSessions}
                title="Sign out everywhere else?"
                visible={confirmModalVisible}
            />
        </SafeAreaView>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        // 28dp status chip: green online, orange offline.
        statusPill: {
            alignItems: 'center',
            borderRadius: 999,
            justifyContent: 'center',
            minHeight: 28,
            paddingHorizontal: 10,
        },
        statusPillOnline: {
            backgroundColor: theme.successEmeraldLight,
        },
        statusPillOffline: {
            backgroundColor: theme.warningOrangeLight,
        },
        statusText: {
            fontSize: 12,
            fontWeight: '700',
        },
        statusTextOnline: {
            color: theme.successEmeraldText,
        },
        statusTextOffline: {
            color: theme.warningOrangeText,
        },
        safeArea: {
            flex: 1,
            backgroundColor: theme.surfaceHighlight,
        },
        darkSafeArea: {
            backgroundColor: theme.canvas,
        },
        topBar: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 16,
            paddingVertical: 12,
            backgroundColor: theme.surface,
            borderBottomWidth: 1,
            borderBottomColor: theme.border,
        },
        // Frame 14: a plain back arrow, like every app bar.
        backBtn: {
            width: 48,
            height: 48,
            borderRadius: 24,
            justifyContent: 'center',
            alignItems: 'center',
        },
        darkBackBtn: {},
        topBarCenter: {
            flex: 1,
            marginHorizontal: 12,
        },
        screenTitle: {
            fontSize: 17,
            fontWeight: '800',
            color: theme.textPrimary,
            letterSpacing: -0.3,
        },
        screenSubtitle: {
            fontSize: 12,
            fontWeight: '500',
            color: theme.textSecondary,
        },
        toastBanner: {
            backgroundColor: theme.hudGlowEmerald,
            paddingVertical: 10,
            paddingHorizontal: 16,
            marginHorizontal: 16,
            marginTop: 10,
            borderRadius: 8,
        },
        toastText: {
            color: theme.surfaceDark,
            fontSize: 13,
            fontWeight: '600',
            textAlign: 'center',
        },
        errorBanner: {
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            backgroundColor: theme.hazardRedLight,
            paddingHorizontal: 14,
            paddingVertical: 10,
            marginHorizontal: 16,
            marginTop: 10,
            borderRadius: 8,
        },
        errorBannerText: {
            color: theme.hazardRedText,
            fontSize: 12,
            fontWeight: '600',
            flex: 1,
        },
        retryBtn: {
            minHeight: 48,
            paddingHorizontal: 12,
            paddingVertical: 8,
            justifyContent: 'center',
            alignItems: 'center',
            backgroundColor: theme.hazardRed,
            borderRadius: 6,
        },
        retryBtnText: {
            color: theme.textInverse,
            fontSize: 12,
            fontWeight: '700',
        },
        scrollContent: {
            padding: 16,
            gap: 16,
            paddingBottom: 40,
        },
        loadingContainer: {
            flex: 1,
            padding: 16,
        },
        loadingText: {
            fontSize: 14,
            color: theme.textSecondary,
        },
        pressed: {
            opacity: 0.75,
        },
    });
