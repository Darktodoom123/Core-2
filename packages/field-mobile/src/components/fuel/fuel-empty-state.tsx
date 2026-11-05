import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { Icon } from '../common/Icon';
import type { IconName } from '../common/Icon';

export interface FuelEmptyStateProps {
    icon: IconName;
    title: string;
    body: string;
}

/**
 * An empty list's message, centred in the open space with no card around it
 * (frame 38): a grey icon circle, a title and one line of guidance.
 */
export const FuelEmptyState: React.FC<FuelEmptyStateProps> = ({
    icon,
    title,
    body,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    return (
        <View style={styles.card} testID="fuel-empty-state">
            <View style={styles.iconWrap}>
                <Icon color={theme.textSecondary} name={icon} size={40} />
            </View>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.body}>{body}</Text>
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        card: {
            alignItems: 'center',
            gap: 8,
            paddingHorizontal: 16,
            paddingVertical: 64,
        },
        iconWrap: {
            alignItems: 'center',
            backgroundColor: theme.border,
            borderRadius: 40,
            height: 80,
            justifyContent: 'center',
            marginBottom: 16,
            width: 80,
        },
        title: {
            color: theme.textPrimary,
            fontSize: 18,
            fontWeight: '700',
            textAlign: 'center',
        },
        body: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 20,
            textAlign: 'center',
        },
    });
