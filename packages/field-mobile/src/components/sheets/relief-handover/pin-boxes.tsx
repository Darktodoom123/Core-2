import React, { useRef } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useThemedStyles } from '../../../theme';
import type { ThemeColors } from '../../../theme';

export const PIN_LENGTH = 4;

export interface PinBoxesProps {
    value: string;
    /** When given, the boxes take input through one hidden field. */
    onChange?: (pin: string) => void;
    accessibilityLabel: string;
}

/**
 * The handover PIN as four boxes. Shown to the outgoing operator, typed by
 * the relief operator; one real input underneath keeps paste working.
 */
export const PinBoxes: React.FC<PinBoxesProps> = ({
    value,
    onChange,
    accessibilityLabel,
}) => {
    const styles = useThemedStyles(createStyles);
    const inputRef = useRef<TextInput>(null);
    const boxes = Array.from({ length: PIN_LENGTH }, (_, index) => (
        <View
            key={index}
            style={styles.box}
            testID={`handover-pin-box-${index}`}
        >
            <Text style={styles.digit}>{value[index] ?? ''}</Text>
        </View>
    ));

    if (!onChange) {
        return (
            <View
                accessibilityLabel={accessibilityLabel}
                accessible
                style={styles.row}
                testID="handover-pin-display"
            >
                {boxes}
            </View>
        );
    }

    return (
        <Pressable
            accessible={false}
            onPress={() => inputRef.current?.focus()}
            style={styles.row}
        >
            {boxes}
            <TextInput
                accessibilityLabel={accessibilityLabel}
                caretHidden
                keyboardType="number-pad"
                maxLength={PIN_LENGTH}
                onChangeText={(text) =>
                    onChange(text.replace(/\D/g, '').slice(0, PIN_LENGTH))
                }
                ref={inputRef}
                style={styles.hiddenInput}
                testID="handover-pin-input"
                value={value}
            />
        </Pressable>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        row: {
            flexDirection: 'row',
            gap: 12,
        },
        box: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            height: 72,
            justifyContent: 'center',
            width: 64,
        },
        digit: {
            color: theme.textPrimary,
            fontSize: 32,
            fontVariant: ['tabular-nums'],
            fontWeight: '700',
        },
        hiddenInput: {
            ...StyleSheet.absoluteFill,
            color: theme.surface,
            opacity: 0.01,
        },
    });
