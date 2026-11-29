import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTheme } from '../../theme';
import { Icon } from '../common/Icon';
import { FuelLabel } from './fuel-text';

/** A grey section heading, with "Optional" at the end when the whole group is. */
export function FuelGroupHeading({
    children,
    optional = false,
}: {
    children: string;
    optional?: boolean;
}) {
    const { theme } = useTheme();

    return (
        <View
            style={{
                alignItems: 'baseline',
                flexDirection: 'row',
                justifyContent: 'space-between',
            }}
        >
            <Text
                accessibilityRole="header"
                style={{
                    color: theme.textSecondary,
                    fontSize: 14,
                    fontWeight: '700',
                }}
            >
                {children}
            </Text>
            {optional ? (
                <Text
                    style={{
                        color: theme.textSecondary,
                        fontSize: 12,
                        fontWeight: '500',
                    }}
                >
                    Optional
                </Text>
            ) : null}
        </View>
    );
}

/** A labelled box that opens a picker sheet, e.g. "Needed by". */
export function FuelChoiceField({
    label,
    optional = false,
    value,
    placeholder,
    onPress,
    disabled = false,
    testID,
}: {
    label: string;
    optional?: boolean;
    value: string | null;
    placeholder: string;
    onPress: () => void;
    disabled?: boolean;
    testID?: string;
}) {
    const { theme } = useTheme();

    return (
        <View style={{ gap: 8 }}>
            <FuelLabel optional={optional}>{label}</FuelLabel>
            <Pressable
                accessibilityLabel={`${label}: ${value ?? placeholder}`}
                accessibilityRole="button"
                accessibilityState={{ disabled }}
                disabled={disabled}
                onPress={onPress}
                style={({ pressed }) => [
                    {
                        alignItems: 'center',
                        backgroundColor: theme.surface,
                        borderColor: theme.borderStrong,
                        borderRadius: 12,
                        borderWidth: 1,
                        flexDirection: 'row',
                        gap: 8,
                        minHeight: 56,
                        paddingHorizontal: 16,
                    },
                    (pressed || disabled) && { opacity: disabled ? 0.5 : 0.85 },
                ]}
                testID={testID}
            >
                <Text
                    numberOfLines={1}
                    style={{
                        color: value ? theme.textPrimary : theme.textSecondary,
                        flex: 1,
                        fontSize: 16,
                    }}
                >
                    {value ?? placeholder}
                </Text>
                <Icon
                    color={theme.textSecondary}
                    name="chevron-right"
                    size={20}
                />
            </Pressable>
        </View>
    );
}
