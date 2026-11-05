import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { Icon } from '../common/Icon';

export interface DoleLimitBannerProps {
    /** True once the 10h cap is reached; false for the 9h warning. */
    isCapReached: boolean;
    onPressHandover: () => void;
    /** Hours of Service keeps its own test id for the button. */
    handoverTestID?: string;
}

const COPY = {
    warning: {
        title: 'Close to the 10-hour limit',
        body: 'Plan a relief handover or end your shift before 10h.',
    },
    cap: {
        title: '10-hour limit reached',
        body: "You can't switch to Operating or Driving this shift. Hand over the unit or end your shift.",
    },
} as const;

/**
 * Home's DOLE-OSHC 9h warning and 10h hard stop: a full-width status band
 * under the context strip. The 9h band is light orange; the 10h band is
 * solid red with white text. Both offer a neutral Relief handover button.
 */
export const DoleLimitBanner: React.FC<DoleLimitBannerProps> = ({
    isCapReached,
    onPressHandover,
    handoverTestID = 'dole-handover-trigger-btn',
}) => {
    const { isDarkHud, theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const copy = isCapReached ? COPY.cap : COPY.warning;
    // Light red-700 meets 4.5:1 with white; dark HUD uses its deep red tint.
    const capSurface = isDarkHud ? theme.hazardRedLight : theme.hazardRedText;
    const toneText = isCapReached ? theme.textOnDark : theme.warningOrangeText;

    return (
        <View
            accessibilityRole="alert"
            style={[
                styles.band,
                isCapReached && { backgroundColor: capSurface },
            ]}
            testID="dole-shift-limit-banner"
        >
            <View style={styles.messageRow}>
                <Icon color={toneText} name="alert" size={20} />
                <View style={styles.copy}>
                    <Text style={[styles.title, { color: toneText }]}>
                        {copy.title}
                    </Text>
                    <Text style={[styles.body, { color: toneText }]}>
                        {copy.body}
                    </Text>
                </View>
            </View>
            <Pressable
                accessibilityLabel="Initiate handover to relief crew"
                accessibilityRole="button"
                onPress={onPressHandover}
                style={({ pressed }) => [
                    styles.handoverButton,
                    pressed && styles.pressed,
                ]}
                testID={handoverTestID}
            >
                <Icon color={theme.textPrimary} name="sync" size={20} />
                <Text style={styles.handoverLabel}>Relief handover</Text>
            </Pressable>
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        band: {
            backgroundColor: theme.warningOrangeLight,
            gap: 12,
            paddingHorizontal: 16,
            paddingVertical: 16,
        },
        messageRow: {
            alignItems: 'flex-start',
            flexDirection: 'row',
            gap: 12,
        },
        copy: {
            flex: 1,
            gap: 4,
        },
        title: {
            fontSize: 16,
            fontWeight: '700',
        },
        body: {
            fontSize: 14,
            lineHeight: 19,
        },
        handoverButton: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 8,
            justifyContent: 'center',
            minHeight: 48,
            paddingHorizontal: 16,
        },
        handoverLabel: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        pressed: {
            transform: [{ scale: 0.985 }],
        },
    });
