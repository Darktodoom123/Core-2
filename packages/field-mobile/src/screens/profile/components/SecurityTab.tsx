import React, { useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Pressable,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import { Icon } from '../../../components/common/Icon';
import type { FieldApiClient } from '../../../services/apiClient';
import { useTheme, useThemedStyles } from '../../../theme';
import type { ThemeColors } from '../../../theme';
import type {
    SecuritySettingsData,
    TrustedDeviceItem,
} from '../../../types/account';
import { getPlatformIcon, PasswordField, Requirement } from './security-parts';

const MIN_PASSWORD_LENGTH = 12;

export interface SecurityTabProps {
    security: SecuritySettingsData;
    trustedDevices: TrustedDeviceItem[];
    role?: string | null;
    userEmail?: string;
    apiClient: FieldApiClient;
    onSecurityUpdated: () => void;
    onOpenOtpModal: (action: 'enable' | 'disable') => void;
}

export const SecurityTab: React.FC<SecurityTabProps> = ({
    security,
    trustedDevices,
    role,
    userEmail,
    apiClient,
    onSecurityUpdated,
    onOpenOtpModal,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const isSystemAdmin = role === 'system_administrator';

    // Password form state
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
    const [passwordFeedback, setPasswordFeedback] = useState<{
        type: 'success' | 'error';
        message: string;
    } | null>(null);

    // Device actions state
    const [processingDeviceId, setProcessingDeviceId] = useState<string | null>(
        null,
    );
    const [isRevokingAllDevices, setIsRevokingAllDevices] = useState(false);
    const [deviceFeedback, setDeviceFeedback] = useState<string | null>(null);

    // Real-time password complexity checklist
    // Matches the server's production rule (Password::min(12)).
    const hasMinLength = newPassword.length >= MIN_PASSWORD_LENGTH;
    const hasUppercase = /[A-Z]/.test(newPassword);
    const hasLowercase = /[a-z]/.test(newPassword);
    const hasNumber = /[0-9]/.test(newPassword);
    const hasSymbol = /[^A-Za-z0-9]/.test(newPassword);
    const passwordsMatch = Boolean(
        newPassword && newPassword === confirmPassword,
    );
    const isPasswordValid =
        hasMinLength &&
        hasUppercase &&
        hasLowercase &&
        hasNumber &&
        hasSymbol &&
        passwordsMatch;

    const complexityScore =
        (hasMinLength ? 1 : 0) +
        (hasUppercase ? 1 : 0) +
        (hasLowercase ? 1 : 0) +
        (hasNumber ? 1 : 0) +
        (hasSymbol ? 1 : 0) +
        (passwordsMatch ? 1 : 0);

    const getStrengthDetails = () => {
        if (!newPassword) {
            return {
                label: 'None',
                color: theme.textMuted,
                percent: 0,
            };
        }

        if (complexityScore <= 2) {
            return {
                label: 'Weak',
                color: theme.hazardRed,
                percent: Math.max(16, (complexityScore / 6) * 100),
            };
        }

        if (complexityScore <= 4) {
            return {
                label: 'Fair',
                // A caution, so the warning family, never brand gold.
                color: theme.warningOrange,
                percent: (complexityScore / 6) * 100,
            };
        }

        if (complexityScore === 5) {
            return {
                label: 'Strong',
                color: theme.successEmerald,
                percent: (complexityScore / 6) * 100,
            };
        }

        return {
            label: 'Excellent',
            color: theme.successEmeraldText,
            percent: 100,
        };
    };
    const strength = getStrengthDetails();

    const handlePasswordSubmit = async () => {
        if (!currentPassword.trim()) {
            setPasswordFeedback({
                type: 'error',
                message: 'Current password is required',
            });

            return;
        }

        if (!isPasswordValid) {
            setPasswordFeedback({
                type: 'error',
                message: 'Please satisfy all password complexity rules',
            });

            return;
        }

        setIsUpdatingPassword(true);
        setPasswordFeedback(null);

        try {
            const res = await apiClient.updatePassword({
                currentPassword: currentPassword.trim(),
                newPassword: newPassword.trim(),
                confirmation: confirmPassword.trim(),
            });

            setCurrentPassword('');
            setNewPassword('');
            setConfirmPassword('');
            setPasswordFeedback({
                type: 'success',
                message:
                    res.message ||
                    'Password updated successfully. Other web sessions and device trust have been revoked.',
            });
            onSecurityUpdated();
        } catch (err: any) {
            setPasswordFeedback({
                type: 'error',
                message: err.message || 'Failed to update password',
            });
        } finally {
            setIsUpdatingPassword(false);
        }
    };

    const executeRevokeDevice = async (deviceId: string) => {
        setProcessingDeviceId(deviceId);
        setDeviceFeedback(null);

        try {
            await apiClient.revokeTrustedDevice(deviceId);
            setDeviceFeedback('Trusted device revoked successfully.');
            setTimeout(() => setDeviceFeedback(null), 3000);
            onSecurityUpdated();
        } catch (err: any) {
            setDeviceFeedback(err.message || 'Failed to revoke device.');
        } finally {
            setProcessingDeviceId(null);
        }
    };

    const handleRevokeDevice = (deviceId: string, deviceLabel?: string) => {
        Alert.alert(
            'Revoke Trusted Device',
            `Are you sure you want to revoke trust for ${deviceLabel || 'this device'}?`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Revoke',
                    style: 'destructive',
                    onPress: () => void executeRevokeDevice(deviceId),
                },
            ],
        );
    };

    const executeReportLostDevice = async (deviceId: string) => {
        setProcessingDeviceId(deviceId);
        setDeviceFeedback(null);

        try {
            await apiClient.markDeviceLost(deviceId);
            setDeviceFeedback('Device reported lost and all access revoked.');
            setTimeout(() => setDeviceFeedback(null), 3000);
            onSecurityUpdated();
        } catch (err: any) {
            setDeviceFeedback(err.message || 'Failed to report device lost.');
        } finally {
            setProcessingDeviceId(null);
        }
    };

    const handleReportLostDevice = (deviceId: string, deviceLabel?: string) => {
        Alert.alert(
            'Report Device Lost',
            `Reporting ${deviceLabel || 'this device'} lost will immediately terminate its active sessions and revoke device trust. Continue?`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Report Lost',
                    style: 'destructive',
                    onPress: () => void executeReportLostDevice(deviceId),
                },
            ],
        );
    };

    const executeRevokeAllDevices = async () => {
        setIsRevokingAllDevices(true);
        setDeviceFeedback(null);

        try {
            await apiClient.revokeAllTrustedDevices();
            setDeviceFeedback('All trusted devices have been revoked.');
            setTimeout(() => setDeviceFeedback(null), 3000);
            onSecurityUpdated();
        } catch (err: any) {
            setDeviceFeedback(err.message || 'Failed to revoke all devices.');
        } finally {
            setIsRevokingAllDevices(false);
        }
    };

    const handleRevokeAllDevices = () => {
        Alert.alert(
            'Revoke All Trusted Devices',
            'Are you sure you want to revoke trust for all registered devices? Any device without an active session will require re-verification.',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Revoke All',
                    style: 'destructive',
                    onPress: () => void executeRevokeAllDevices(),
                },
            ],
        );
    };

    const otpOn = security.email_otp_enabled;
    const otpLocked = isSystemAdmin && otpOn;
    const canSavePassword =
        !isUpdatingPassword &&
        isPasswordValid &&
        Boolean(currentPassword.trim());

    return (
        <View style={styles.container} testID="security-tab">
            <Text accessibilityRole="header" style={styles.heading}>
                Two-factor sign-in
            </Text>
            <View style={styles.surface}>
                <View style={styles.row}>
                    <View style={styles.iconCircle}>
                        <Icon
                            color={theme.textPrimary}
                            name={otpOn ? 'shield-check' : 'shield'}
                            size={20}
                        />
                    </View>
                    <View style={styles.flex}>
                        <Text style={styles.rowTitle}>
                            Two-factor authentication
                        </Text>
                        <Text style={styles.secondary}>
                            {security.has_verified_email
                                ? userEmail
                                    ? `Codes go to ${userEmail}`
                                    : 'Codes go to your verified email'
                                : 'A 6-digit code is emailed when you sign in on a new device.'}
                        </Text>
                    </View>
                    <View
                        style={[
                            styles.chip,
                            otpOn ? styles.okChip : styles.neutralChip,
                        ]}
                    >
                        <Text
                            style={[
                                styles.chipText,
                                otpOn ? styles.okText : styles.neutralText,
                            ]}
                        >
                            {otpOn ? 'On' : 'Off'}
                        </Text>
                    </View>
                </View>
                <Pressable
                    accessibilityLabel={
                        otpLocked
                            ? 'Two-factor sign-in is required for system administrators'
                            : otpOn
                              ? 'Turn off two-factor sign-in'
                              : 'Turn on two-factor sign-in'
                    }
                    accessibilityRole="button"
                    accessibilityState={{ disabled: otpLocked }}
                    disabled={otpLocked}
                    onPress={() => onOpenOtpModal(otpOn ? 'disable' : 'enable')}
                    style={({ pressed }) => [
                        styles.actionRow,
                        styles.divider,
                        otpLocked && styles.disabled,
                        pressed && styles.rowPressed,
                    ]}
                    testID="btn-toggle-2fa"
                >
                    <Text style={styles.rowTitle}>
                        {otpLocked
                            ? 'Enforced'
                            : otpOn
                              ? 'Turn off two-factor sign-in'
                              : 'Turn on two-factor sign-in'}
                    </Text>
                </Pressable>
            </View>
            {otpLocked ? (
                <Text style={styles.caption} testID="admin-2fa-policy-notice">
                    Mandatory for System Administrators by organizational
                    policy.
                </Text>
            ) : null}

            <Text accessibilityRole="header" style={styles.heading}>
                Change password
            </Text>
            <View style={[styles.surface, styles.padded]}>
                {passwordFeedback ? (
                    <View
                        style={[
                            styles.feedback,
                            passwordFeedback.type === 'success'
                                ? styles.feedbackSuccess
                                : styles.feedbackError,
                        ]}
                    >
                        <Text
                            style={[
                                styles.feedbackText,
                                passwordFeedback.type === 'success'
                                    ? styles.okText
                                    : styles.badText,
                            ]}
                        >
                            {passwordFeedback.message}
                        </Text>
                    </View>
                ) : null}
                <PasswordField
                    label="Current password"
                    onChange={setCurrentPassword}
                    placeholder="Enter current password"
                    testID="input-current-password"
                    value={currentPassword}
                />
                <PasswordField
                    label="New password"
                    onChange={setNewPassword}
                    placeholder="Enter new password"
                    testID="input-new-password"
                    value={newPassword}
                />
                <PasswordField
                    label="Confirm new password"
                    onChange={setConfirmPassword}
                    placeholder="Re-enter new password"
                    testID="input-confirm-password"
                    value={confirmPassword}
                />
                {newPassword ? (
                    <View style={styles.strength}>
                        <View style={styles.strengthHeader}>
                            <Text style={styles.label}>Strength</Text>
                            <Text
                                style={[
                                    styles.strengthValue,
                                    { color: strength.color },
                                ]}
                            >
                                {strength.label}
                            </Text>
                        </View>
                        <View style={styles.track}>
                            <View
                                style={[
                                    styles.fill,
                                    {
                                        backgroundColor: strength.color,
                                        width: `${strength.percent}%`,
                                    },
                                ]}
                            />
                        </View>
                    </View>
                ) : null}
                <Text style={styles.label}>Your new password needs</Text>
                <View style={styles.requirements}>
                    <Requirement
                        label={`${MIN_PASSWORD_LENGTH}+ characters`}
                        met={hasMinLength}
                    />
                    <Requirement label="Uppercase letter" met={hasUppercase} />
                    <Requirement label="Lowercase letter" met={hasLowercase} />
                    <Requirement label="Number (0–9)" met={hasNumber} />
                    <Requirement label="Symbol (!@#$)" met={hasSymbol} />
                    <Requirement
                        label="Both passwords match"
                        met={passwordsMatch}
                    />
                </View>
                <Pressable
                    accessibilityLabel="Save new password"
                    accessibilityRole="button"
                    accessibilityState={{ disabled: !canSavePassword }}
                    disabled={!canSavePassword}
                    onPress={handlePasswordSubmit}
                    style={({ pressed }) => [
                        styles.primary,
                        !canSavePassword && styles.disabled,
                        pressed && styles.pressed,
                    ]}
                    testID="btn-update-password"
                >
                    {isUpdatingPassword ? (
                        <ActivityIndicator
                            color={theme.surfaceDark}
                            size="small"
                        />
                    ) : (
                        <Text style={styles.primaryText}>Update password</Text>
                    )}
                </Pressable>
            </View>

            <Text accessibilityRole="header" style={styles.heading}>
                {`Trusted devices (${trustedDevices.length})`}
            </Text>
            {deviceFeedback ? (
                <View style={[styles.feedback, styles.feedbackSuccess]}>
                    <Text style={[styles.feedbackText, styles.okText]}>
                        {deviceFeedback}
                    </Text>
                </View>
            ) : null}
            <View style={styles.surface}>
                {trustedDevices.length === 0 ? (
                    <Text style={styles.empty}>
                        No trusted devices currently registered.
                    </Text>
                ) : (
                    trustedDevices.map((device, index) => {
                        const isProcessing = processingDeviceId === device.id;

                        return (
                            <View
                                key={device.id}
                                style={[
                                    styles.device,
                                    index > 0 && styles.divider,
                                ]}
                                testID={`device-item-${device.id}`}
                            >
                                <View style={styles.deviceTop}>
                                    <View style={styles.iconCircle}>
                                        <Icon
                                            color={theme.textPrimary}
                                            name={getPlatformIcon(
                                                device.platform,
                                            )}
                                            size={20}
                                        />
                                    </View>
                                    <View style={styles.flex}>
                                        <Text style={styles.rowTitle}>
                                            {device.device_label}
                                        </Text>
                                        <Text style={styles.secondary}>
                                            {[device.platform, device.location]
                                                .filter(Boolean)
                                                .join(' · ')}
                                        </Text>
                                        <Text style={styles.secondary}>
                                            {`Active ${device.last_used_human} · Trust ends ${device.expires_human}`}
                                        </Text>
                                    </View>
                                </View>
                                <View style={styles.deviceActions}>
                                    <Pressable
                                        accessibilityLabel={`Revoke ${device.device_label}`}
                                        accessibilityRole="button"
                                        disabled={isProcessing}
                                        onPress={() =>
                                            handleRevokeDevice(
                                                device.id,
                                                device.device_label,
                                            )
                                        }
                                        style={({ pressed }) => [
                                            styles.textButton,
                                            pressed && styles.pressed,
                                        ]}
                                        testID={`revoke-device-${device.id}`}
                                    >
                                        {isProcessing ? (
                                            <ActivityIndicator
                                                color={theme.textSecondary}
                                                size="small"
                                            />
                                        ) : (
                                            <Text style={styles.textButtonText}>
                                                Revoke trust
                                            </Text>
                                        )}
                                    </Pressable>
                                    <Pressable
                                        accessibilityLabel={`Report ${device.device_label} lost`}
                                        accessibilityRole="button"
                                        disabled={isProcessing}
                                        onPress={() =>
                                            handleReportLostDevice(
                                                device.id,
                                                device.device_label,
                                            )
                                        }
                                        style={({ pressed }) => [
                                            styles.textButton,
                                            pressed && styles.pressed,
                                        ]}
                                        testID={`report-lost-${device.id}`}
                                    >
                                        <Text style={styles.dangerText}>
                                            Report lost
                                        </Text>
                                    </Pressable>
                                </View>
                            </View>
                        );
                    })
                )}
            </View>
            {trustedDevices.length > 0 ? (
                <Pressable
                    accessibilityLabel="Revoke all trusted devices"
                    accessibilityRole="button"
                    disabled={isRevokingAllDevices}
                    onPress={handleRevokeAllDevices}
                    style={({ pressed }) => [
                        styles.revokeAll,
                        pressed && styles.pressed,
                    ]}
                    testID="revoke-all-devices-btn"
                >
                    <Text style={styles.dangerText}>Revoke all</Text>
                </Pressable>
            ) : null}
        </View>
    );
};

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
        caption: {
            color: theme.textSecondary,
            fontSize: 12,
        },
        surface: {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: 12,
            borderWidth: 1,
            overflow: 'hidden',
        },
        padded: {
            gap: 16,
            padding: 16,
        },
        row: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 16,
            minHeight: 72,
            paddingHorizontal: 16,
            paddingVertical: 12,
        },
        actionRow: {
            justifyContent: 'center',
            minHeight: 56,
            paddingHorizontal: 16,
        },
        rowPressed: {
            backgroundColor: theme.surfaceHighlight,
        },
        divider: {
            borderTopColor: theme.border,
            borderTopWidth: 1,
        },
        iconCircle: {
            alignItems: 'center',
            backgroundColor: theme.borderSubtle,
            borderRadius: 20,
            height: 40,
            justifyContent: 'center',
            width: 40,
        },
        rowTitle: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        secondary: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 19,
        },
        label: {
            color: theme.textPrimary,
            fontSize: 14,
            fontWeight: '500',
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
        neutralChip: { backgroundColor: theme.surfaceHighlight },
        neutralText: { color: theme.textSecondary },
        badText: { color: theme.hazardRedText },
        feedback: {
            borderRadius: 12,
            borderWidth: 1,
            padding: 12,
        },
        feedbackSuccess: {
            backgroundColor: theme.successEmeraldLight,
            borderColor: theme.successEmerald,
        },
        feedbackError: {
            backgroundColor: theme.hazardRedLight,
            borderColor: theme.hazardRed,
        },
        feedbackText: {
            fontSize: 14,
            fontWeight: '500',
        },
        strength: {
            gap: 8,
        },
        strengthHeader: {
            flexDirection: 'row',
            justifyContent: 'space-between',
        },
        strengthValue: {
            fontSize: 14,
            fontWeight: '700',
        },
        track: {
            backgroundColor: theme.border,
            borderRadius: 3,
            height: 6,
            overflow: 'hidden',
        },
        fill: {
            height: '100%',
        },
        requirements: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 8,
        },
        primary: {
            alignItems: 'center',
            backgroundColor: theme.brandAmber,
            borderRadius: 12,
            justifyContent: 'center',
            minHeight: 56,
        },
        primaryText: {
            color: theme.surfaceDark,
            fontSize: 16,
            fontWeight: '700',
        },
        disabled: {
            opacity: 0.45,
        },
        device: {
            gap: 4,
            paddingHorizontal: 16,
            paddingTop: 12,
        },
        deviceTop: {
            alignItems: 'flex-start',
            flexDirection: 'row',
            gap: 16,
        },
        deviceActions: {
            flexDirection: 'row',
            gap: 8,
            marginLeft: 56,
        },
        textButton: {
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 48,
            paddingHorizontal: 8,
        },
        textButtonText: {
            color: theme.textPrimary,
            fontSize: 14,
            fontWeight: '700',
        },
        dangerText: {
            color: theme.hazardRedText,
            fontSize: 14,
            fontWeight: '700',
        },
        revokeAll: {
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 48,
        },
        empty: {
            color: theme.textSecondary,
            fontSize: 14,
            padding: 16,
        },
        pressed: {
            opacity: 0.7,
        },
    });
