import React from 'react';
import { Text, View } from 'react-native';
import { useTheme } from '../../theme';
import { Icon } from '../common/Icon';
import { fuelStyles } from './fuel-styles';

export function FuelSectionLabel({
    children,
    required = false,
}: {
    children: string;
    required?: boolean;
}) {
    const { theme } = useTheme();

    return (
        <Text
            style={{
                color: theme.textPrimary,
                fontWeight: '700',
                fontSize: 15,
            }}
        >
            {children}
            {required ? (
                <Text style={{ color: theme.textSecondary, fontWeight: '400' }}>
                    {' '}
                    (required)
                </Text>
            ) : null}
        </Text>
    );
}

/** Field label with "Optional" or "Required" at the end of the line. */
export function FuelLabel({
    children,
    optional = false,
    required = false,
}: {
    children: string;
    optional?: boolean;
    required?: boolean;
}) {
    const { theme } = useTheme();
    const note = required ? 'Required' : optional ? 'Optional' : null;

    return (
        <View
            style={{
                alignItems: 'baseline',
                flexDirection: 'row',
                gap: 8,
                justifyContent: 'space-between',
            }}
        >
            <Text
                style={{
                    color: theme.textPrimary,
                    flexShrink: 1,
                    fontSize: 14,
                    fontWeight: '600',
                }}
            >
                {children}
            </Text>
            {note ? (
                <Text
                    style={{
                        color: theme.textSecondary,
                        fontSize: 12,
                        fontWeight: '500',
                    }}
                >
                    {note}
                </Text>
            ) : null}
        </View>
    );
}

export function FuelFieldError({ message }: { message?: string }) {
    const { theme } = useTheme();

    if (!message) {
        return null;
    }

    return (
        <View style={fuelStyles.inlineRow} accessibilityRole="alert">
            <Icon name="alert-circle" size={16} color={theme.hazardRedText} />
            <Text style={{ color: theme.hazardRedText, fontSize: 13, flex: 1 }}>
                {message}
            </Text>
        </View>
    );
}
