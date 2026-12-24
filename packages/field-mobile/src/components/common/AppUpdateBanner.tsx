import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { Icon } from './Icon';

export interface AppUpdateBannerProps {
    onApply: () => void;
    onDismiss: () => void;
    isApplying?: boolean;
}

export const AppUpdateBanner: React.FC<AppUpdateBannerProps> = ({
    onApply,
    onDismiss,
    isApplying = false,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    return (
        <View style={styles.container} testID="app-update-banner">
            <View accessibilityLiveRegion="polite" style={styles.headerRow}>
                <View style={styles.iconCircle}>
                    <Icon
                        color={theme.brandAmberText}
                        name="download"
                        size={20}
                    />
                </View>
                <View style={styles.copy}>
                    <Text accessibilityRole="header" style={styles.title}>
                        Update ready
                    </Text>
                    <Text style={styles.subtitle}>
                        Restart when convenient to apply the latest field app
                        update.
                    </Text>
                </View>
            </View>

            <View style={styles.actions}>
                <Pressable
                    accessibilityLabel="Dismiss update banner for now"
                    accessibilityRole="button"
                    disabled={isApplying}
                    onPress={onDismiss}
                    style={({ pressed }) => [
                        styles.dismissButton,
                        pressed && styles.pressed,
                    ]}
                    testID="btn-dismiss-app-update"
                >
                    <Text style={styles.dismissButtonText}>Later</Text>
                </Pressable>
                <Pressable
                    accessibilityLabel="Restart to update app"
                    accessibilityRole="button"
                    accessibilityState={{
                        busy: isApplying,
                        disabled: isApplying,
                    }}
                    disabled={isApplying}
                    onPress={onApply}
                    style={({ pressed }) => [
                        styles.applyButton,
                        isApplying && styles.disabledButton,
                        pressed && styles.pressed,
                    ]}
                    testID="btn-apply-app-update"
                >
                    <Text style={styles.applyButtonText}>
                        Restart to update
                    </Text>
                </Pressable>
            </View>
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        container: {
            backgroundColor: theme.surfaceElevated,
            borderColor: theme.borderStrong,
            borderRadius: 16,
            borderWidth: 1,
            elevation: 1,
            gap: 12,
            marginBottom: 4,
            marginHorizontal: 16,
            marginTop: 8,
            padding: 12,
        },
        headerRow: {
            alignItems: 'flex-start',
            flexDirection: 'row',
            gap: 12,
        },
        iconCircle: {
            alignItems: 'center',
            backgroundColor: theme.brandAmberLight,
            borderRadius: 20,
            height: 40,
            justifyContent: 'center',
            width: 40,
        },
        copy: {
            flex: 1,
            gap: 2,
            minWidth: 0,
        },
        title: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '700',
        },
        subtitle: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 20,
        },
        actions: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 8,
            justifyContent: 'flex-end',
        },
        dismissButton: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            justifyContent: 'center',
            minHeight: 48,
            paddingHorizontal: 16,
        },
        dismissButtonText: {
            color: theme.textPrimary,
            fontSize: 14,
            fontWeight: '500',
        },
        applyButton: {
            alignItems: 'center',
            backgroundColor: theme.brandAmber,
            borderBottomColor: theme.brandAmberLip,
            borderBottomWidth: 3,
            borderRadius: 12,
            flex: 1,
            justifyContent: 'center',
            minHeight: 48,
            paddingHorizontal: 16,
        },
        applyButtonText: {
            color: theme.surfaceDark,
            fontSize: 14,
            fontWeight: '700',
        },
        disabledButton: {
            opacity: 0.6,
        },
        pressed: {
            opacity: 0.85,
        },
    });
