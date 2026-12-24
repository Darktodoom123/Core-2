import React, { useCallback } from 'react';
import { Pressable, StyleSheet, Text, View, Vibration } from 'react-native';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';

export interface EmergencySosButtonProps {
    onPress?: () => void;
    onHoldComplete?: () => void;
    disabled?: boolean;
    floating?: boolean;
}

export const EmergencySosButton: React.FC<EmergencySosButtonProps> = ({
    onPress,
    onHoldComplete,
    disabled = false,
    floating = false,
}) => {
    const { isDarkHud } = useTheme();
    const styles = useThemedStyles(createStyles);

    const handlePress = useCallback(() => {
        if (disabled) {
            return;
        }

        try {
            Vibration.vibrate(50);
        } catch {
            // Ignore vibration errors in test or web environments
        }

        if (onPress) {
            onPress();
        } else if (onHoldComplete) {
            onHoldComplete();
        }
    }, [disabled, onHoldComplete, onPress]);

    return (
        <Pressable
            accessibilityHint="Tap to open the Emergency SOS screen."
            accessibilityLabel="Activate Emergency SOS"
            accessibilityRole="button"
            accessibilityState={{
                disabled,
            }}
            disabled={disabled}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            onPress={handlePress}
            pressRetentionOffset={{ top: 30, bottom: 30, left: 30, right: 30 }}
            style={({ pressed }) => [
                styles.button,
                floating && styles.floatingButton,
                isDarkHud && styles.darkButton,
                disabled && styles.disabled,
                pressed && !disabled && styles.pressed,
            ]}
            testID="open-emergency-sos"
        >
            <View pointerEvents="none" style={styles.contentWrap}>
                <Text style={styles.label}>SOS</Text>
            </View>
        </Pressable>
    );
};

// The ring takes the surface colour so the button lifts off the bottom bar in
// both themes.
const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        button: {
            alignItems: 'center',
            backgroundColor: theme.hazardRed,
            borderColor: theme.surfaceDock,
            borderRadius: 28,
            borderWidth: 3.5,
            elevation: 4,
            height: 56,
            justifyContent: 'center',
            marginTop: -18,
            overflow: 'hidden',
            shadowColor: theme.surfaceShadow,
            shadowOffset: { width: 0, height: 2 },
            shadowOpacity: 0.22,
            shadowRadius: 4,
            width: 56,
        },
        darkButton: {
            elevation: 5,
            shadowOffset: { width: 0, height: 3 },
            shadowOpacity: 0.35,
            shadowRadius: 5,
        },
        floatingButton: {
            marginTop: 0,
        },
        contentWrap: {
            alignItems: 'center',
            justifyContent: 'center',
        },
        disabled: {
            opacity: 0.55,
        },
        label: {
            color: theme.textInverse,
            fontSize: 16,
            fontWeight: '900',
            letterSpacing: 0.5,
        },
        pressed: {
            opacity: 0.82,
            transform: [{ scale: 0.96 }],
        },
    });
