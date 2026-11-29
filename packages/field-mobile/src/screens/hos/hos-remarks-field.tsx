import React from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';

export interface HosRemarksFieldProps {
    remarks: string;
    onChange: (remarks: string) => void;
}

/** Optional remarks sent with the duty change. */
export const HosRemarksField: React.FC<HosRemarksFieldProps> = ({
    remarks,
    onChange,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    return (
        <View style={styles.section}>
            <View style={styles.labelRow}>
                <Text accessibilityRole="header" style={styles.heading}>
                    Remarks
                </Text>
                <Text style={styles.note}>Optional</Text>
            </View>
            <TextInput
                accessibilityLabel="Duty transition remarks"
                multiline
                onChangeText={onChange}
                placeholder="e.g. Lift done at Taguig site"
                placeholderTextColor={theme.textSecondary}
                style={styles.input}
                testID="hos-remarks-input"
                value={remarks}
            />
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        section: {
            gap: 8,
            marginBottom: 24,
        },
        labelRow: {
            alignItems: 'baseline',
            flexDirection: 'row',
            justifyContent: 'space-between',
        },
        heading: {
            color: theme.textSecondary,
            fontSize: 14,
            fontWeight: '700',
        },
        note: {
            color: theme.textSecondary,
            fontSize: 12,
            fontWeight: '500',
        },
        input: {
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            color: theme.textPrimary,
            fontSize: 16,
            minHeight: 56,
            paddingHorizontal: 16,
            paddingVertical: 14,
            textAlignVertical: 'top',
        },
    });
