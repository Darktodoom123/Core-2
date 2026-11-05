import React from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { formatHours } from './dvir-readings';
import { DvirSectionHeading } from './dvir-section-heading';
import { createDvirSharedStyles } from './dvir-shared-styles';

export interface DvirMetersRowProps {
    engineHours: string;
    engineHoursError?: string | null;
    /** The last engine hours the server recorded for this unit, if any. */
    lastEngineHours?: number | null;
    setEngineHours: React.Dispatch<React.SetStateAction<string>>;
    setIsSaved: React.Dispatch<React.SetStateAction<boolean>>;
}

/** Engine hours: required on every inspection, never lower than the last. */
export const DvirMetersRow: React.FC<DvirMetersRowProps> = ({
    engineHours,
    engineHoursError = null,
    lastEngineHours = null,
    setEngineHours,
    setIsSaved,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const dvirSharedStyles = useThemedStyles(createDvirSharedStyles);

    return (
        <View style={dvirSharedStyles.formSection}>
            <DvirSectionHeading note="Required" title="Engine hours" />
            <View style={styles.field}>
                <TextInput
                    accessibilityLabel="Engine hours"
                    keyboardType="numeric"
                    onChangeText={(val) => {
                        setEngineHours(val);
                        setIsSaved(false);
                    }}
                    placeholder="Reading"
                    placeholderTextColor={theme.textSecondary}
                    style={styles.input}
                    testID="input-engine-hours"
                    value={engineHours}
                />
                <Text style={styles.suffix}>h</Text>
            </View>
            {typeof lastEngineHours === 'number' ? (
                <Text style={styles.hint}>
                    {`Last recorded: ${formatHours(lastEngineHours)} · can't be lower`}
                </Text>
            ) : null}
            {/* A blank field is listed in the footer, not shown as an error. */}
            {engineHours.trim() && engineHoursError ? (
                <Text accessibilityLiveRegion="polite" style={styles.error}>
                    {engineHoursError}
                </Text>
            ) : null}
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        field: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            minHeight: 52,
            paddingHorizontal: 16,
        },
        input: {
            color: theme.textPrimary,
            flex: 1,
            fontSize: 16,
            fontVariant: ['tabular-nums'],
            fontWeight: '500',
            minHeight: 48,
        },
        suffix: {
            color: theme.textSecondary,
            fontSize: 16,
            fontWeight: '500',
        },
        hint: {
            color: theme.textSecondary,
            fontSize: 14,
            marginTop: 8,
        },
        error: {
            color: theme.warningOrangeText,
            fontSize: 13,
            fontWeight: '500',
            marginTop: 6,
        },
    });
