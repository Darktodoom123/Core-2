import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { EmptyStateIllustration } from '../common/empty-state-illustration';
import { ReliefClaimButton } from './relief-claim-button';

export interface NoUnitCardProps {
    onClaimRelief: () => void;
}

/**
 * The assigned-vehicle slot when the shift has no unit. Uses the seamless V1
 * empty equipment bay illustration directly on the resting card surface, with
 * a high-contrast outlined Relief handover CTA below.
 */
export const NoUnitCard: React.FC<NoUnitCardProps> = ({ onClaimRelief }) => {
    const styles = useThemedStyles(createStyles);

    return (
        <View style={styles.card} testID="no-unit-card">
            <View style={styles.emptyBlock}>
                <EmptyStateIllustration
                    height={96}
                    testID="no-unit-illustration"
                    variant="empty-bay"
                    width={148}
                />
                <Text style={styles.title}>No unit assigned</Text>
                <Text style={styles.body} testID="empty-assignments-msg">
                    Waiting for dispatch to assign a unit or work.
                </Text>
                <Text style={styles.hint}>Pull down to refresh.</Text>
            </View>
            <ReliefClaimButton onPress={onClaimRelief} outlined />
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        card: {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: 16,
            borderWidth: 1,
            elevation: 1,
            gap: 12,
            padding: 16,
            shadowColor: theme.surfaceShadow,
            shadowOffset: { width: 0, height: 1 },
            shadowOpacity: 0.06,
            shadowRadius: 3,
        },
        emptyBlock: {
            alignItems: 'center',
            gap: 4,
        },
        title: {
            color: theme.textPrimary,
            fontSize: 18,
            fontWeight: '700',
            marginTop: 2,
            textAlign: 'center',
        },
        body: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 20,
            textAlign: 'center',
        },
        hint: {
            color: theme.textSecondary,
            fontSize: 12,
            marginTop: 2,
            textAlign: 'center',
        },
    });
