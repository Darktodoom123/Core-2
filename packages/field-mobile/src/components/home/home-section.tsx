import React from 'react';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { Icon } from '../common/Icon';

export interface HomeSectionProps {
    title: string;
    children: ReactNode;
    testID?: string;
    /** Optional compact action pinned to the right end of the section header. */
    actionLabel?: string;
    onPressAction?: () => void;
    actionTestID?: string;
    actionAccessibilityLabel?: string;
    actionAccessibilityHint?: string;
}

/** A Home section: a sentence-case heading (with optional header action) over its content. */
export const HomeSection: React.FC<HomeSectionProps> = ({
    title,
    children,
    testID,
    actionLabel,
    onPressAction,
    actionTestID,
    actionAccessibilityLabel,
    actionAccessibilityHint,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    return (
        <View style={styles.section} testID={testID}>
            <View style={styles.headerRow}>
                <Text accessibilityRole="header" style={styles.heading}>
                    {title}
                </Text>
                {actionLabel && onPressAction ? (
                    <Pressable
                        accessibilityHint={actionAccessibilityHint}
                        accessibilityLabel={
                            actionAccessibilityLabel ?? actionLabel
                        }
                        accessibilityRole="button"
                        hitSlop={{ top: 12, bottom: 12, left: 12, right: 8 }}
                        onPress={onPressAction}
                        style={({ pressed }) => [
                            styles.action,
                            pressed && styles.pressed,
                        ]}
                        testID={actionTestID}
                    >
                        <Text style={styles.actionText}>{actionLabel}</Text>
                        <Icon
                            color={theme.textSecondary}
                            name="chevron-right"
                            size={14}
                        />
                    </Pressable>
                ) : null}
            </View>
            {children}
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        section: {
            marginBottom: 16,
        },
        headerRow: {
            alignItems: 'center',
            flexDirection: 'row',
            justifyContent: 'space-between',
            marginBottom: 6,
            minHeight: 22,
        },
        heading: {
            color: theme.textSecondary,
            fontSize: 14,
            fontWeight: '700',
        },
        action: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 2,
            minHeight: 24,
        },
        actionText: {
            color: theme.textPrimary,
            fontSize: 13,
            fontWeight: '600',
        },
        pressed: {
            opacity: 0.72,
        },
    });
