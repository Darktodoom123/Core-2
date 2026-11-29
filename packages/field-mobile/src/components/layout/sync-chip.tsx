import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme';
import type { ThemeColors } from '../../theme';
import { Icon } from '../common/Icon';
import type { IconName } from '../common/Icon';

export type SyncTone =
    'checking' | 'online' | 'attention' | 'failed' | 'offline' | 'syncing';

export interface SyncChipProps {
    label: string;
    message: string;
    tone: SyncTone;
    onPress?: () => void;
}

interface ChipLook {
    surface: string;
    text: string;
    icon: IconName;
}

// Each tone keeps its text and icon, so the state never relies on color.
const chipLook = (theme: ThemeColors, tone: SyncTone): ChipLook => {
    switch (tone) {
        case 'online':
            return {
                surface: theme.successEmeraldLight,
                text: theme.successEmeraldText,
                icon: 'check',
            };
        case 'offline':
        case 'attention':
            return {
                surface: theme.warningOrangeLight,
                text: theme.warningOrangeText,
                icon: 'alert',
            };
        case 'failed':
            return {
                surface: theme.hazardRedLight,
                text: theme.hazardRedText,
                icon: 'alert',
            };
        case 'syncing':
            return {
                surface: theme.actionCobaltLight,
                text: theme.textPrimary,
                icon: 'sync',
            };
        case 'checking':
        default:
            return {
                surface: theme.surfaceHighlight,
                text: theme.textPrimary,
                icon: 'clock',
            };
    }
};

/**
 * The 28dp sync chip in Home's context strip. It is always shown, so
 * "Synced" confirms the all-clear; tapping it opens Saved actions.
 */
export const SyncChip: React.FC<SyncChipProps> = ({
    label,
    message,
    tone,
    onPress,
}) => {
    const { theme } = useTheme();
    const look = chipLook(theme, tone);

    return (
        <Pressable
            accessibilityHint="Opens Saved actions"
            accessibilityLabel={`Sync status: ${label}, ${message}`}
            accessibilityRole="button"
            disabled={!onPress}
            onPress={onPress}
            style={({ pressed }) => [styles.hitArea, pressed && styles.pressed]}
            testID="sync-chip"
        >
            <View
                style={[styles.chip, { backgroundColor: look.surface }]}
                testID="sync-chip-body"
            >
                <Icon color={look.text} name={look.icon} size={14} />
                <Text
                    numberOfLines={1}
                    style={[styles.label, { color: look.text }]}
                >
                    {label}
                </Text>
            </View>
        </Pressable>
    );
};

const styles = StyleSheet.create({
    hitArea: {
        alignItems: 'flex-end',
        justifyContent: 'center',
        minHeight: 48,
        paddingLeft: 8,
    },
    chip: {
        alignItems: 'center',
        borderRadius: 999,
        flexDirection: 'row',
        gap: 6,
        height: 28,
        paddingHorizontal: 10,
    },
    label: {
        fontSize: 12,
        fontWeight: '700',
    },
    pressed: {
        opacity: 0.78,
    },
});
