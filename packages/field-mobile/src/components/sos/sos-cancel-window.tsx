import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';

/** How long after sending the operator can still call off a false alarm. */
export const SOS_CANCEL_WINDOW_MS = 5_000;
const TICK_MS = 250;

export interface SosCancelWindowProps {
    /** Epoch milliseconds when the window closes. */
    until: number;
    /** The alert is still on the phone, waiting for signal. */
    isSavedOffline?: boolean;
    /** This press only added to an alert that is already out. */
    isRepeat?: boolean;
    onCancel: () => void;
    onExpire: () => void;
}

/**
 * The alert is sent or saved by now; this offers a short window to cancel a
 * false alarm instead of a confirmation step before sending.
 */
export const SosCancelWindow: React.FC<SosCancelWindowProps> = ({
    until,
    isSavedOffline = false,
    isRepeat = false,
    onCancel,
    onExpire,
}) => {
    const styles = useThemedStyles(createStyles);
    const [now, setNow] = useState(() => Date.now());
    const label = isRepeat ? 'Cancel this press' : 'Cancel alert';
    const secondsLeft = Math.max(0, Math.ceil((until - now) / 1000));

    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), TICK_MS);

        return () => clearInterval(timer);
    }, []);

    useEffect(() => {
        if (secondsLeft === 0) {
            onExpire();
        }
    }, [onExpire, secondsLeft]);

    if (secondsLeft === 0) {
        return null;
    }

    return (
        <View style={styles.window}>
            <View style={styles.row}>
                <View style={styles.count}>
                    <Text style={styles.seconds}>{`${secondsLeft} s`}</Text>
                    <Text style={styles.left}>left to cancel</Text>
                </View>
                <Pressable
                    accessibilityHint="Use this only if the alert was a mistake."
                    accessibilityLabel={`${label}, ${secondsLeft} seconds left`}
                    accessibilityRole="button"
                    onPress={onCancel}
                    style={({ pressed }) => [
                        styles.button,
                        pressed && styles.pressed,
                    ]}
                    testID="sos-cancel-alert-btn"
                >
                    <Text style={styles.text}>{label}</Text>
                </Pressable>
            </View>
            <Text style={styles.hint}>
                {isRepeat
                    ? 'Only if this press was a mistake. Your first alert stays active.'
                    : isSavedOffline
                      ? 'Only if this was a mistake. The alert sends when signal returns.'
                      : 'Only if this was a mistake. The alert is already on its way.'}
            </Text>
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        window: {
            gap: 8,
        },
        row: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 16,
        },
        count: {
            flex: 1,
        },
        seconds: {
            color: theme.textPrimary,
            fontSize: 32,
            fontVariant: ['tabular-nums'],
            fontWeight: '700',
        },
        left: {
            color: theme.textSecondary,
            fontSize: 14,
            fontWeight: '500',
        },
        button: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            flex: 1,
            justifyContent: 'center',
            minHeight: 56,
            paddingHorizontal: 12,
            paddingVertical: 8,
        },
        pressed: {
            transform: [{ scale: 0.985 }],
        },
        text: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
            textAlign: 'center',
        },
        hint: {
            color: theme.textSecondary,
            fontSize: 12,
        },
    });
