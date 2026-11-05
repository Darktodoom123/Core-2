import React, { useState } from 'react';
import {
    ActivityIndicator,
    Pressable,
    StyleSheet,
    Text,
    TextInput,
    View,
} from 'react-native';
import { Icon } from '../../../components/common/Icon';
import type { FieldApiClient } from '../../../services/apiClient';
import { useTheme, useThemedStyles } from '../../../theme';
import type { ThemeColors } from '../../../theme';
import type { AccountProfileData } from '../../../types/account';

export interface ProfileInfoTabProps {
    profile: AccountProfileData;
    assignedAssetLabel?: string | null;
    /** Kept for callers; the header chip shows the connection. */
    isOnline?: boolean | null;
    apiClient: FieldApiClient;
    onPhoneUpdated: (newPhone: string | null) => void;
    onEmailChangeClick: () => void;
}

const initialsFor = (name?: string | null): string => {
    const initials = (name || 'Field Operator')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0])
        .join('')
        .toUpperCase();

    return initials || 'FO';
};

export const ProfileInfoTab: React.FC<ProfileInfoTabProps> = ({
    profile,
    assignedAssetLabel,
    apiClient,
    onPhoneUpdated,
    onEmailChangeClick,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const [isEditingPhone, setIsEditingPhone] = useState(false);
    const [prevPhone, setPrevPhone] = useState(profile.phone);
    const [phoneInput, setPhoneInput] = useState(profile.phone || '');
    const [isSavingPhone, setIsSavingPhone] = useState(false);
    const [phoneFeedback, setPhoneFeedback] = useState<string | null>(null);
    const [permissionsExpanded, setPermissionsExpanded] = useState(false);

    if (profile.phone !== prevPhone) {
        setPrevPhone(profile.phone);

        if (!isEditingPhone) {
            setPhoneInput(profile.phone || '');
        }
    }

    const handleSavePhone = async () => {
        setIsSavingPhone(true);
        setPhoneFeedback(null);

        try {
            const trimmed = phoneInput.trim() || null;
            await apiClient.updateAccountProfile({ phone: trimmed });
            onPhoneUpdated(trimmed);
            setIsEditingPhone(false);
            setPhoneFeedback('Phone number updated successfully.');
            setTimeout(() => setPhoneFeedback(null), 3000);
        } catch (err: any) {
            setPhoneFeedback(err.message || 'Failed to update phone number.');
        } finally {
            setIsSavingPhone(false);
        }
    };

    const handleCancelEditPhone = () => {
        setPhoneInput(profile.phone || '');
        setIsEditingPhone(false);
        setPhoneFeedback(null);
    };

    const permissions = profile.permissions || [];
    const isActive = profile.account_status === 'active';
    const succeeded = phoneFeedback?.includes('successfully') ?? false;

    return (
        <View style={styles.container} testID="profile-info-tab">
            {phoneFeedback ? (
                <View
                    style={[
                        styles.feedbackBanner,
                        succeeded
                            ? styles.feedbackSuccess
                            : styles.feedbackError,
                    ]}
                >
                    <Text
                        style={[
                            styles.feedbackText,
                            succeeded
                                ? styles.feedbackSuccessText
                                : styles.feedbackErrorText,
                        ]}
                    >
                        {phoneFeedback}
                    </Text>
                </View>
            ) : null}

            {/* Who is signed in */}
            <View style={styles.identity}>
                <View style={styles.avatar}>
                    <Text style={styles.avatarInitials}>
                        {initialsFor(profile.name)}
                    </Text>
                </View>
                <View style={styles.flex}>
                    <Text numberOfLines={1} style={styles.name}>
                        {profile.name}
                    </Text>
                    <Text numberOfLines={1} style={styles.secondary}>
                        {`@${profile.username} · ${
                            profile.role_label ||
                            profile.role ||
                            'Field Operator'
                        }`}
                    </Text>
                </View>
                <View
                    style={[
                        styles.chip,
                        isActive ? styles.chipActive : styles.chipSuspended,
                    ]}
                >
                    <Text
                        style={[
                            styles.chipText,
                            isActive
                                ? styles.chipTextActive
                                : styles.chipTextSuspended,
                        ]}
                    >
                        {profile.account_status_label || 'Active'}
                    </Text>
                </View>
            </View>

            <Text accessibilityRole="header" style={styles.heading}>
                Your unit
            </Text>
            <View style={styles.surface}>
                <View style={styles.row}>
                    <View style={styles.iconCircle}>
                        <Icon
                            color={theme.textPrimary}
                            name="crane"
                            size={20}
                        />
                    </View>
                    <Text
                        numberOfLines={1}
                        style={[styles.rowTitle, styles.flex]}
                    >
                        {assignedAssetLabel || 'No unit linked'}
                    </Text>
                </View>
            </View>

            <Text accessibilityRole="header" style={styles.heading}>
                Contact
            </Text>
            <View style={styles.surface}>
                <View style={styles.row}>
                    <View style={styles.iconCircle}>
                        <Icon color={theme.textPrimary} name="mail" size={20} />
                    </View>
                    <View style={styles.flex}>
                        <Text style={styles.rowTitle}>Email</Text>
                        <Text numberOfLines={1} style={styles.secondary}>
                            {profile.email}
                        </Text>
                        {profile.email_verified ? (
                            <View style={styles.verifiedRow}>
                                <Icon
                                    color={theme.successEmeraldText}
                                    name="check-circle"
                                    size={14}
                                />
                                <Text style={styles.verified}>Verified</Text>
                            </View>
                        ) : null}
                    </View>
                    <Pressable
                        accessibilityLabel="Change email address"
                        accessibilityRole="button"
                        onPress={onEmailChangeClick}
                        style={({ pressed }) => [
                            styles.textButton,
                            pressed && styles.pressed,
                        ]}
                        testID="btn-change-email"
                    >
                        <Text style={styles.textButtonText}>Change</Text>
                    </Pressable>
                </View>

                <View style={[styles.row, styles.divider]}>
                    <View style={styles.iconCircle}>
                        <Icon
                            color={theme.textPrimary}
                            name="phone"
                            size={20}
                        />
                    </View>
                    <View style={styles.flex}>
                        <Text style={styles.rowTitle}>Mobile number</Text>
                        {isEditingPhone ? (
                            <View style={styles.phoneEditForm}>
                                <TextInput
                                    accessibilityLabel="Mobile phone input"
                                    autoFocus
                                    keyboardType="phone-pad"
                                    maxLength={32}
                                    onChangeText={setPhoneInput}
                                    placeholder="+63 917 123 4567"
                                    placeholderTextColor={theme.textSecondary}
                                    style={styles.phoneInput}
                                    testID="profile-phone-input"
                                    value={phoneInput}
                                />
                                <View style={styles.phoneEditActions}>
                                    <Pressable
                                        accessibilityLabel="Cancel editing phone"
                                        accessibilityRole="button"
                                        disabled={isSavingPhone}
                                        onPress={handleCancelEditPhone}
                                        style={({ pressed }) => [
                                            styles.secondaryButton,
                                            pressed && styles.pressed,
                                        ]}
                                    >
                                        <Text
                                            style={styles.secondaryButtonText}
                                        >
                                            Cancel
                                        </Text>
                                    </Pressable>
                                    <Pressable
                                        accessibilityLabel="Save phone number"
                                        accessibilityRole="button"
                                        disabled={isSavingPhone}
                                        onPress={handleSavePhone}
                                        style={({ pressed }) => [
                                            styles.primaryButton,
                                            isSavingPhone && styles.disabled,
                                            pressed && styles.pressed,
                                        ]}
                                        testID="btn-save-phone"
                                    >
                                        {isSavingPhone ? (
                                            <ActivityIndicator
                                                color={theme.surfaceDark}
                                                size="small"
                                            />
                                        ) : (
                                            <Text
                                                style={styles.primaryButtonText}
                                            >
                                                Save
                                            </Text>
                                        )}
                                    </Pressable>
                                </View>
                            </View>
                        ) : (
                            <Text style={styles.secondary}>
                                {profile.phone || 'Not added'}
                            </Text>
                        )}
                    </View>
                    {!isEditingPhone ? (
                        <Pressable
                            accessibilityLabel="Edit phone number"
                            accessibilityRole="button"
                            onPress={() => setIsEditingPhone(true)}
                            style={({ pressed }) => [
                                styles.textButton,
                                pressed && styles.pressed,
                            ]}
                            testID="profile-edit-phone-btn"
                        >
                            <Text style={styles.textButtonText}>
                                {profile.phone ? 'Change' : 'Add'}
                            </Text>
                        </Pressable>
                    ) : null}
                </View>
            </View>

            <Text accessibilityRole="header" style={styles.heading}>
                Permissions
            </Text>
            <View style={styles.surface}>
                <Pressable
                    accessibilityLabel="Toggle permissions list"
                    accessibilityRole="button"
                    accessibilityState={{ expanded: permissionsExpanded }}
                    onPress={() => setPermissionsExpanded(!permissionsExpanded)}
                    style={styles.row}
                    testID="toggle-permissions-btn"
                >
                    <View style={styles.iconCircle}>
                        <Icon
                            color={theme.textPrimary}
                            name="shield"
                            size={20}
                        />
                    </View>
                    <View style={styles.flex}>
                        <Text style={styles.rowTitle}>
                            {`${permissions.length} permission${permissions.length === 1 ? '' : 's'}`}
                        </Text>
                        <Text style={styles.secondary}>
                            Set by your company
                        </Text>
                    </View>
                    <Icon
                        color={theme.textSecondary}
                        name={
                            permissionsExpanded ? 'chevron-up' : 'chevron-down'
                        }
                        size={20}
                    />
                </Pressable>
                {permissionsExpanded ? (
                    <View style={[styles.permissions, styles.divider]}>
                        {permissions.map((perm) => (
                            <View key={perm} style={styles.permChip}>
                                <Text style={styles.permChipText}>{perm}</Text>
                            </View>
                        ))}
                    </View>
                ) : null}
            </View>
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
        feedbackBanner: {
            borderRadius: 12,
            borderWidth: 1,
            marginBottom: 8,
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
        feedbackSuccessText: {
            color: theme.successEmeraldText,
        },
        feedbackErrorText: {
            color: theme.hazardRedText,
        },
        identity: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 16,
            padding: 16,
        },
        avatar: {
            alignItems: 'center',
            backgroundColor: theme.border,
            borderRadius: 28,
            height: 56,
            justifyContent: 'center',
            width: 56,
        },
        avatarInitials: {
            color: theme.textPrimary,
            fontSize: 18,
            fontWeight: '700',
        },
        name: {
            color: theme.textPrimary,
            fontSize: 18,
            fontWeight: '700',
        },
        secondary: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 19,
        },
        chip: {
            alignItems: 'center',
            borderRadius: 999,
            justifyContent: 'center',
            minHeight: 28,
            paddingHorizontal: 10,
        },
        chipActive: {
            backgroundColor: theme.successEmeraldLight,
        },
        chipSuspended: {
            backgroundColor: theme.hazardRedLight,
        },
        chipText: {
            fontSize: 12,
            fontWeight: '700',
        },
        chipTextActive: {
            color: theme.successEmeraldText,
        },
        chipTextSuspended: {
            color: theme.hazardRedText,
        },
        heading: {
            color: theme.textSecondary,
            fontSize: 14,
            fontWeight: '700',
            marginTop: 16,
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
            minHeight: 68,
            paddingHorizontal: 16,
            paddingVertical: 12,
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
        verifiedRow: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 4,
            marginTop: 4,
        },
        verified: {
            color: theme.successEmeraldText,
            fontSize: 14,
            fontWeight: '500',
        },
        // Frame 14: a small outlined 48dp button, never gold.
        textButton: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            justifyContent: 'center',
            minHeight: 48,
            minWidth: 56,
            paddingHorizontal: 12,
        },
        textButtonText: {
            color: theme.textPrimary,
            fontSize: 14,
            fontWeight: '700',
        },
        phoneEditForm: {
            gap: 8,
            marginTop: 8,
        },
        phoneInput: {
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            color: theme.textPrimary,
            fontSize: 16,
            minHeight: 48,
            paddingHorizontal: 12,
        },
        phoneEditActions: {
            flexDirection: 'row',
            gap: 8,
        },
        secondaryButton: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            flex: 1,
            justifyContent: 'center',
            minHeight: 48,
        },
        secondaryButtonText: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        primaryButton: {
            alignItems: 'center',
            backgroundColor: theme.brandAmber,
            borderRadius: 12,
            flex: 1,
            justifyContent: 'center',
            minHeight: 48,
        },
        primaryButtonText: {
            color: theme.surfaceDark,
            fontSize: 16,
            fontWeight: '700',
        },
        disabled: {
            opacity: 0.5,
        },
        permissions: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 8,
            padding: 16,
        },
        permChip: {
            backgroundColor: theme.surfaceHighlight,
            borderRadius: 999,
            paddingHorizontal: 10,
            paddingVertical: 4,
        },
        permChipText: {
            color: theme.textSecondary,
            fontSize: 12,
            fontWeight: '500',
        },
        pressed: {
            opacity: 0.7,
        },
    });
