import React, { useRef, useState } from 'react';
import {
    Pressable,
    StyleSheet,
    Text,
    TextInput,
    View,
    useWindowDimensions,
} from 'react-native';
import { colors } from '../components/nativeStyles';

const CODE_LENGTH = 6;

export interface CodeBoxesProps {
    value: string;
    onChange: (code: string) => void;
    editable: boolean;
}

/**
 * Six digit boxes over one real input, so paste, SMS autofill and the
 * keyboard still work as a single field.
 */
export const CodeBoxes: React.FC<CodeBoxesProps> = ({
    value,
    onChange,
    editable,
}) => {
    const inputRef = useRef<TextInput>(null);
    const [isFocused, setIsFocused] = useState(false);
    const { width } = useWindowDimensions();
    const activeIndex = Math.min(value.length, CODE_LENGTH - 1);
    const boxGap = width < 360 ? 6 : 8;

    return (
        <Pressable
            accessible={false}
            onPress={() => inputRef.current?.focus()}
            style={[styles.row, { gap: boxGap }]}
        >
            {Array.from({ length: CODE_LENGTH }, (_, index) => (
                <View
                    key={index}
                    style={[
                        styles.box,
                        isFocused && index === activeIndex && styles.boxActive,
                    ]}
                    testID={`code-box-${index}`}
                >
                    <Text style={styles.digit}>{value[index] ?? ''}</Text>
                </View>
            ))}
            <TextInput
                accessibilityLabel="6-digit verification code"
                autoComplete="sms-otp"
                autoFocus
                caretHidden
                editable={editable}
                keyboardType="number-pad"
                maxLength={CODE_LENGTH}
                onBlur={() => setIsFocused(false)}
                onChangeText={(text) =>
                    onChange(text.replace(/[^0-9]/g, '').slice(0, CODE_LENGTH))
                }
                onFocus={() => setIsFocused(true)}
                ref={inputRef}
                style={styles.hiddenInput}
                testID="verification-code-input"
                textContentType="oneTimeCode"
                value={value}
            />
        </Pressable>
    );
};

const styles = StyleSheet.create({
    row: {
        flexDirection: 'row',
        justifyContent: 'center',
    },
    box: {
        alignItems: 'center',
        backgroundColor: colors.surface,
        borderColor: colors.borderStrong,
        borderRadius: 12,
        borderWidth: 1,
        flex: 1,
        height: 56,
        justifyContent: 'center',
        maxWidth: 48,
        minWidth: 0,
    },
    boxActive: {
        borderColor: colors.text,
        borderWidth: 2,
    },
    digit: {
        color: colors.text,
        fontSize: 22,
        fontWeight: '500',
    },
    // Covers the boxes so a tap anywhere focuses the field, but stays unseen.
    hiddenInput: {
        ...StyleSheet.absoluteFill,
        color: 'transparent',
        opacity: 0.01,
    },
});
