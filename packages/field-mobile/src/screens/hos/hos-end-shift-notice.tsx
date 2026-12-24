import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '../../components/common/Icon';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import type { EndShiftStep } from './hos-end-shift';

export interface HosEndShiftNoticeProps {
    assetCode: string;
    step: EndShiftStep;
    /** False when no pre-trip inspection was cleared for this unit. */
    preTripCleared?: boolean;
    /** Deferred post-trip escape hatch (FR-DVR-004). */
    onReleaseWithoutPostTrip?: () => void;
}

/** Says, before confirming, what ending the shift does to the linked machine. */
export const HosEndShiftNotice: React.FC<HosEndShiftNoticeProps> = ({
    assetCode,
    step,
    preTripCleared = true,
    onReleaseWithoutPostTrip,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const done = step === 'release';
    const noPreTrip = done && !preTripCleared;

    return (
        <View
            style={[styles.card, done ? styles.cardDone : null]}
            testID="hos-end-shift-notice"
        >
            <Icon
                color={
                    noPreTrip
                        ? theme.textPrimary
                        : done
                          ? theme.successEmeraldText
                          : theme.textPrimary
                }
                name={done && !noPreTrip ? 'check-circle' : 'crane'}
                size={20}
            />
            <View style={styles.copy}>
                <Text style={styles.title}>
                    {noPreTrip
                        ? `No pre-trip recorded for ${assetCode}`
                        : done
                          ? 'Post-trip inspection done'
                          : `You're linked to ${assetCode}`}
                </Text>
                <Text style={styles.body}>
                    {noPreTrip
                        ? `Ending your shift releases ${assetCode} and turns off tracking.`
                        : done
                          ? `Ending your shift releases ${assetCode} and turns off tracking.`
                          : `Do the post-trip inspection first. Then ${assetCode} is released and your shift ends.`}
                </Text>
                {step === 'post_trip' && onReleaseWithoutPostTrip ? (
                    <Pressable
                        accessibilityLabel={`Release ${assetCode} without post-trip`}
                        accessibilityRole="button"
                        onPress={onReleaseWithoutPostTrip}
                        style={({ pressed }) => [
                            styles.secondaryButton,
                            pressed && styles.pressed,
                        ]}
                        testID="hos-release-without-post-trip-btn"
                    >
                        <Text style={styles.secondaryButtonText}>
                            {`Release ${assetCode} without post-trip`}
                        </Text>
                    </Pressable>
                ) : null}
            </View>
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        card: {
            alignItems: 'flex-start',
            backgroundColor: theme.surfaceHighlight,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 10,
            marginBottom: 16,
            padding: 14,
        },
        cardDone: {
            backgroundColor: theme.successEmeraldLight,
            borderColor: theme.successEmerald,
        },
        copy: {
            flex: 1,
            gap: 4,
        },
        title: {
            color: theme.textPrimary,
            fontSize: 15,
            fontWeight: '700',
        },
        body: {
            color: theme.textPrimary,
            fontSize: 14,
            lineHeight: 20,
        },
        secondaryButton: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 10,
            borderWidth: 1,
            justifyContent: 'center',
            marginTop: 8,
            minHeight: 48,
            paddingHorizontal: 14,
        },
        secondaryButtonText: {
            color: theme.textPrimary,
            fontSize: 14,
            fontWeight: '600',
        },
        pressed: {
            opacity: 0.85,
        },
    });
