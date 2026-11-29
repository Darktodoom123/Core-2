import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Icon } from '../../../components/common/Icon';
import type { IconName } from '../../../components/common/Icon';
import { useTheme, useThemedStyles } from '../../../theme';
import type { ThemeColors } from '../../../theme';

/** The icon for a trusted device's platform. */
export const getPlatformIcon = (platform: string): IconName => {
    const p = (platform || '').toLowerCase();

    if (p.includes('android')) {
        return 'logo-android';
    }

    if (
        p.includes('ios') ||
        p.includes('apple') ||
        p.includes('mac') ||
        p.includes('iphone') ||
        p.includes('ipad')
    ) {
        return 'logo-apple';
    }

    if (p.includes('windows')) {
        return 'logo-windows';
    }

    if (p.includes('tablet')) {
        return 'tablet';
    }

    return 'laptop';
};

export interface PasswordFieldProps {
    label: string;
    value: string;
    onChange: (value: string) => void;
    placeholder: string;
    testID: string;
}

/** A labelled password input with a show/hide toggle. */
export const PasswordField: React.FC<PasswordFieldProps> = ({
    label,
    value,
    onChange,
    placeholder,
    testID,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const [visible, setVisible] = useState(false);

    return (
        <View style={styles.field}>
            <Text style={styles.label}>{label}</Text>
            <View style={styles.inputRow}>
                <TextInput
                    accessibilityLabel={label}
                    autoCapitalize="none"
                    autoCorrect={false}
                    onChangeText={onChange}
                    placeholder={placeholder}
                    placeholderTextColor={theme.textSecondary}
                    secureTextEntry={!visible}
                    style={styles.input}
                    testID={testID}
                    value={value}
                />
                <Pressable
                    accessibilityLabel={
                        visible ? 'Hide password' : 'Show password'
                    }
                    accessibilityRole="button"
                    onPress={() => setVisible((v) => !v)}
                    style={styles.eye}
                >
                    <Icon
                        color={theme.textSecondary}
                        name={visible ? 'eye-off' : 'eye'}
                        size={20}
                    />
                </Pressable>
            </View>
        </View>
    );
};

/** One password rule: green with a check once it is met. */
export const Requirement: React.FC<{ met: boolean; label: string }> = ({
    met,
    label,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    return (
        <View style={styles.requirement}>
            <Icon
                color={met ? theme.successEmeraldText : theme.textSecondary}
                name={met ? 'check-circle' : 'clock'}
                size={16}
            />
            <Text style={[styles.requirementText, met && styles.met]}>
                {label}
            </Text>
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        field: {
            gap: 8,
        },
        label: {
            color: theme.textPrimary,
            fontSize: 14,
            fontWeight: '500',
        },
        inputRow: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            minHeight: 52,
            paddingLeft: 16,
        },
        input: {
            color: theme.textPrimary,
            flex: 1,
            fontSize: 16,
            minHeight: 50,
        },
        eye: {
            alignItems: 'center',
            height: 48,
            justifyContent: 'center',
            width: 48,
        },
        requirement: {
            alignItems: 'center',
            flexBasis: '46%',
            flexDirection: 'row',
            flexGrow: 1,
            gap: 8,
            minHeight: 24,
        },
        requirementText: {
            color: theme.textSecondary,
            fontSize: 14,
        },
        met: {
            color: theme.successEmeraldText,
            fontWeight: '500',
        },
    });
