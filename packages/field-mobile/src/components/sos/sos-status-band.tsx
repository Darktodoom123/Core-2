import React from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { Icon } from '../common/Icon';
import type { SosBandCopy, SosBandTone } from './sos-copy';

export interface SosStatusBandProps {
    copy: SosBandCopy;
    /** Opacity of the live dot; 1 when the alert is not live. */
    pulse: Animated.Value;
}

const bandFill = (theme: ThemeColors, tone: SosBandTone): string => {
    const dark = theme.mode === 'dark_hud';

    return {
        critical: dark ? theme.hazardRedLight : theme.hazardRed,
        pending: dark ? theme.warningOrangeLight : theme.warningOrangeText,
        success: dark ? theme.successEmeraldLight : theme.successEmeraldText,
        neutral: dark ? theme.surfaceHighlight : theme.textSecondary,
    }[tone];
};

/**
 * The one place that says where the alert stands: a full-width band under
 * the app bar, white text on the state's colour.
 */
export const SosStatusBand: React.FC<SosStatusBandProps> = ({
    copy,
    pulse,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    return (
        <View
            accessible
            accessibilityLiveRegion="assertive"
            accessibilityRole="summary"
            style={[
                styles.band,
                { backgroundColor: bandFill(theme, copy.tone) },
            ]}
            testID="sos-delivery-status"
        >
            <View style={styles.eyebrowRow}>
                <Animated.View style={[styles.dot, { opacity: pulse }]} />
                <Text style={styles.eyebrow}>{copy.eyebrow}</Text>
            </View>
            <View style={styles.titleRow}>
                <Icon color={theme.textOnDark} name={copy.icon} size={24} />
                <Text accessibilityRole="header" style={styles.title}>
                    {copy.title}
                </Text>
            </View>
            <Text style={styles.body}>{copy.body}</Text>
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        band: {
            gap: 8,
            paddingHorizontal: 16,
            paddingVertical: 16,
        },
        eyebrowRow: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 8,
        },
        dot: {
            backgroundColor: theme.textOnDark,
            borderRadius: 4,
            height: 8,
            width: 8,
        },
        eyebrow: {
            color: theme.textOnDark,
            fontSize: 12,
            fontWeight: '700',
        },
        titleRow: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 12,
        },
        title: {
            color: theme.textOnDark,
            flex: 1,
            fontSize: 18,
            fontWeight: '700',
        },
        body: {
            color: theme.textOnDark,
            fontSize: 14,
            lineHeight: 20,
        },
    });
