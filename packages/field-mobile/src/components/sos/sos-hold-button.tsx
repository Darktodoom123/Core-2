import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { Icon } from '../common/Icon';

export interface SosHoldButtonProps {
    /** 0 to 1 through the two-second hold. */
    progress: number;
    isHolding: boolean;
    isActivating: boolean;
    secondsLeft: number;
    /** An alert is already out: this presses SOS again, beside calling. */
    isRepeat?: boolean;
    onPressIn: () => void;
    onPressOut: () => void;
    onAccessibilityAction: () => void;
}

/**
 * The red hold-to-send control. A tap does nothing; two seconds held sends
 * the alert. The fill shows how far the hold has gone.
 */
export const SosHoldButton: React.FC<SosHoldButtonProps> = ({
    progress,
    isHolding,
    isActivating,
    secondsLeft,
    isRepeat = false,
    onPressIn,
    onPressOut,
    onAccessibilityAction,
}) => {
    const { isDarkHud, theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const percent = Math.round(progress * 100);
    const fill = isDarkHud ? theme.hazardRedLight : theme.hazardRed;
    const badgeAccent = isRepeat ? theme.textOnDark : fill;
    const repeatText = isRepeat && styles.repeatText;

    return (
        <Pressable
            accessibilityActions={[
                {
                    label: 'Hold for two seconds to send the alert to operations managers',
                    name: 'activate',
                },
            ]}
            accessibilityHint="Keep this control pressed for two seconds until the progress reaches 100 percent. A normal tap does not activate SOS."
            accessibilityLabel={
                isRepeat
                    ? 'Send the Emergency SOS again'
                    : 'Activate Emergency SOS'
            }
            accessibilityRole="button"
            accessibilityState={{ busy: isActivating, disabled: isActivating }}
            accessibilityValue={{
                max: 100,
                min: 0,
                now: percent,
                text: `${percent} percent held`,
            }}
            disabled={isActivating}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            onAccessibilityAction={onAccessibilityAction}
            onPressIn={onPressIn}
            onPressOut={onPressOut}
            pressRetentionOffset={{ top: 50, bottom: 50, left: 50, right: 50 }}
            style={[
                styles.button,
                isDarkHud && styles.darkButton,
                isRepeat && styles.repeatButton,
                isActivating && styles.busy,
            ]}
            testID="activate-emergency-sos"
        >
            <View
                pointerEvents="none"
                style={[styles.progress, { width: `${percent}%` }]}
            />
            <View pointerEvents="none" style={styles.inner}>
                <View
                    style={[
                        styles.iconCircle,
                        isRepeat && { backgroundColor: fill },
                    ]}
                >
                    {isHolding ? (
                        <Text
                            style={[styles.countdown, { color: badgeAccent }]}
                        >
                            {secondsLeft}
                        </Text>
                    ) : (
                        <Icon
                            color={badgeAccent}
                            name={isActivating ? 'sync' : 'alert'}
                            size={22}
                        />
                    )}
                </View>
                <View style={styles.copy}>
                    <Text style={[styles.title, repeatText]}>
                        {isActivating
                            ? 'Sending alert…'
                            : isHolding
                              ? 'Keep holding…'
                              : isRepeat
                                ? 'Hold to alert again'
                                : 'Hold to send alert'}
                    </Text>
                    <Text style={[styles.subtitle, repeatText]}>
                        {isHolding
                            ? `Sending in ${secondsLeft} s · let go to stop`
                            : isRepeat
                              ? '2 seconds · tells operations managers again'
                              : '2 seconds · goes to operations managers'}
                    </Text>
                </View>
            </View>
        </Pressable>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        button: {
            backgroundColor: theme.hazardRed,
            borderBottomColor: theme.hazardRedLip,
            borderBottomWidth: 3,
            borderRadius: 12,
            minHeight: 72,
            overflow: 'hidden',
        },
        darkButton: {
            backgroundColor: theme.hazardRedLight,
            borderBottomColor: theme.hazardRedLip,
            borderBottomWidth: 3,
            borderColor: theme.hazardRed,
            borderWidth: 1,
        },
        // Outlined, so calling for help stays the main action.
        repeatButton: {
            backgroundColor: theme.surface,
            borderBottomColor: theme.hazardRedText,
            borderBottomWidth: 2,
            borderColor: theme.hazardRedText,
            borderWidth: 2,
        },
        repeatText: {
            color: theme.hazardRedText,
        },
        busy: {
            opacity: 0.8,
        },
        // The held part darkens from the left as the two seconds run.
        progress: {
            backgroundColor: theme.surfaceDark,
            bottom: 0,
            left: 0,
            opacity: 0.35,
            position: 'absolute',
            top: 0,
        },
        inner: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 12,
            minHeight: 72,
            paddingHorizontal: 16,
        },
        iconCircle: {
            alignItems: 'center',
            backgroundColor: theme.textOnDark,
            borderRadius: 20,
            height: 40,
            justifyContent: 'center',
            width: 40,
        },
        countdown: {
            color: theme.hazardRed,
            fontSize: 22,
            fontWeight: '700',
        },
        copy: {
            flex: 1,
            gap: 2,
        },
        title: {
            color: theme.textOnDark,
            fontSize: 18,
            fontWeight: '700',
        },
        subtitle: {
            color: theme.textOnDark,
            fontSize: 14,
        },
    });
