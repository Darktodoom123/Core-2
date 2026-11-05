import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { Icon } from '../../components/common/Icon';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';

export interface DvirHistoryToggleProps {
    historyCount: number;
    isHistoryMode: boolean;
    onToggle: () => void;
}

/** Header button that switches between the DVIR form and its history. */
export const DvirHistoryToggle: React.FC<DvirHistoryToggleProps> = ({
    historyCount,
    isHistoryMode,
    onToggle,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    return (
        <Pressable
            accessibilityLabel={
                isHistoryMode
                    ? 'Back to the inspection form'
                    : `Inspection history (${historyCount})`
            }
            accessibilityRole="button"
            onPress={onToggle}
            style={({ pressed }) => [
                isHistoryMode ? styles.historyToggleBadge : styles.iconButton,
                pressed && styles.historyToggleBadgePressed,
            ]}
            testID="tab-history"
        >
            {isHistoryMode ? (
                <Text style={styles.historyToggleText}>Form</Text>
            ) : (
                // Frame 6: a clock icon opens the history.
                <Icon color={theme.textPrimary} name="clock" size={24} />
            )}
        </Pressable>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        iconButton: {
            alignItems: 'center',
            borderRadius: 24,
            height: 48,
            justifyContent: 'center',
            width: 48,
        },
        historyToggleBadge: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 6,
            justifyContent: 'center',
            minHeight: 48,
            minWidth: 76,
            paddingHorizontal: 12,
        },
        historyToggleBadgePressed: {
            opacity: 0.8,
            transform: [{ scale: 0.94 }],
        },
        historyToggleText: {
            color: theme.textPrimary,
            fontSize: 14,
            fontWeight: '700',
        },
    });
