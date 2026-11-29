import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { Icon } from '../common/Icon';
import { SyncChip } from '../layout/sync-chip';
import type { SyncTone } from '../layout/sync-chip';

export interface HomeTopBarProps {
    /** Unit and job, e.g. "CRN-2504 · DSP-2026-0104". */
    contextLabel: string;
    notificationCount?: number;
    onOpenNotifications: () => void;
    syncLabel: string;
    syncMessage: string;
    syncTone: SyncTone;
    onOpenSyncSheet?: () => void;
}

/**
 * Home's "Today" app bar with the bell, and the context strip under it that
 * names the unit and job and always shows the sync state.
 */
export const HomeTopBar: React.FC<HomeTopBarProps> = ({
    contextLabel,
    notificationCount = 0,
    onOpenNotifications,
    syncLabel,
    syncMessage,
    syncTone,
    onOpenSyncSheet,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    return (
        <View testID="home-top-bar">
            <View style={styles.appBar} testID="home-app-bar">
                <Text accessibilityRole="header" style={styles.title}>
                    Today
                </Text>
                <Pressable
                    accessibilityHint="Opens assignments waiting for your response"
                    accessibilityLabel={
                        notificationCount > 0
                            ? `Notifications: ${notificationCount} waiting for you`
                            : 'Notifications: nothing waiting for you'
                    }
                    accessibilityRole="button"
                    onPress={onOpenNotifications}
                    style={({ pressed }) => [
                        styles.iconButton,
                        pressed && styles.pressed,
                    ]}
                    testID="notification-button"
                >
                    <Icon color={theme.textPrimary} name="bell" size={22} />
                    {notificationCount > 0 ? (
                        <View style={styles.badge} testID="notification-badge">
                            <Text style={styles.badgeText}>
                                {notificationCount > 9
                                    ? '9+'
                                    : notificationCount}
                            </Text>
                        </View>
                    ) : null}
                </Pressable>
            </View>
            <View style={styles.strip} testID="home-context-strip">
                <Text
                    numberOfLines={1}
                    style={styles.contextLabel}
                    testID="home-context-label"
                >
                    {contextLabel}
                </Text>
                <SyncChip
                    label={syncLabel}
                    message={syncMessage}
                    onPress={onOpenSyncSheet}
                    tone={syncTone}
                />
            </View>
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        appBar: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderBottomColor: theme.border,
            borderBottomWidth: 1,
            flexDirection: 'row',
            justifyContent: 'space-between',
            minHeight: 56,
            paddingLeft: 16,
            paddingRight: 4,
        },
        title: {
            color: theme.textPrimary,
            fontSize: 22,
            fontWeight: '700',
        },
        iconButton: {
            alignItems: 'center',
            height: 48,
            justifyContent: 'center',
            width: 48,
        },
        // Count badge, like the home tiles: Signal Gold with dark ink.
        badge: {
            alignItems: 'center',
            backgroundColor: theme.brandAmber,
            borderColor: theme.surface,
            borderRadius: 10,
            borderWidth: 1.5,
            height: 20,
            justifyContent: 'center',
            minWidth: 20,
            paddingHorizontal: 3,
            position: 'absolute',
            right: 6,
            top: 6,
        },
        badgeText: {
            color: theme.surfaceDark,
            fontSize: 12,
            fontWeight: '700',
        },
        strip: {
            alignItems: 'center',
            backgroundColor: theme.surfaceHighlight,
            borderBottomColor: theme.border,
            borderBottomWidth: 1,
            flexDirection: 'row',
            minHeight: 48,
            paddingHorizontal: 16,
        },
        contextLabel: {
            color: theme.textPrimary,
            flex: 1,
            fontSize: 14,
            fontWeight: '500',
        },
        pressed: {
            opacity: 0.78,
        },
    });
