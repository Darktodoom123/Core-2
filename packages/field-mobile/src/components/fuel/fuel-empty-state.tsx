import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { EmptyStateIllustration } from '../common/empty-state-illustration';
import type { IconName } from '../common/Icon';

export interface FuelEmptyStateProps {
    icon: IconName;
    title: string;
    body: string;
}

/**
 * An empty list's message, centred in the open space with no card around it
 * (frame 38): seamless isometric V6 diesel dispenser bay, a title, and one line
 * of guidance.
 */
export const FuelEmptyState: React.FC<FuelEmptyStateProps> = ({
    title,
    body,
}) => {
    const styles = useThemedStyles(createStyles);

    return (
        <View style={styles.card} testID="fuel-empty-state">
            <View style={styles.illustrationWrap}>
                <EmptyStateIllustration
                    height={108}
                    testID="fuel-empty-illustration"
                    variant="empty-fuel"
                    width={162}
                />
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
            paddingVertical: 48,
        },
        illustrationWrap: {
            marginBottom: 8,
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
