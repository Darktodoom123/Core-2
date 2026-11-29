import React from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { DvirSectionHeading } from './dvir-section-heading';
import { createDvirSharedStyles } from './dvir-shared-styles';

export interface DvirRemarksSectionProps {
    mode: 'pre_trip' | 'post_trip' | 'history';
    remarks: string;
    /** Required when the unit is unsafe or has defects. */
    required?: boolean;
    setIsSaved: React.Dispatch<React.SetStateAction<boolean>>;
    setRemarks: React.Dispatch<React.SetStateAction<string>>;
    /** Inside "More details" the row above is the heading. */
    showHeading?: boolean;
}

export const DvirRemarksSection: React.FC<DvirRemarksSectionProps> = ({
    mode,
    remarks,
    required = false,
    setIsSaved,
    setRemarks,
    showHeading = true,
}) => {
    const isMissing = required && remarks.trim() === '';

    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const dvirSharedStyles = useThemedStyles(createDvirSharedStyles);

    return (
        <View style={showHeading ? dvirSharedStyles.formSection : null}>
            {showHeading ? (
                <DvirSectionHeading
                    note={required ? 'Required' : 'Optional'}
                    title="Remarks"
                />
            ) : null}
            <TextInput
                accessibilityLabel="Remarks"
                multiline
                numberOfLines={3}
                onChangeText={(val) => {
                    setRemarks(val);
                    setIsSaved(false);
                }}
                placeholder={
                    required
                        ? 'Where is the problem and how bad is it?'
                        : mode === 'pre_trip'
                          ? 'Note walkaround observation, fluid levels, tire status...'
                          : 'Note post-operation condition, site clearance...'
                }
                placeholderTextColor={theme.textMuted}
                style={[styles.remarksInput]}
                testID="dvir-remarks-input"
                value={remarks}
            />
            {required ? (
                <Text
                    accessibilityLiveRegion="polite"
                    style={[styles.helper, isMissing && styles.missing]}
                >
                    Say where the problem is and how bad it is.
                </Text>
            ) : null}
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        helper: {
            color: theme.textSecondary,
            fontSize: 14,
            marginTop: 8,
        },
        // Still empty when it is required: the same words, in the warning ink.
        missing: {
            color: theme.warningOrangeText,
            fontWeight: '500',
        },
        remarksInput: {
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            color: theme.textPrimary,
            fontSize: 16,
            minHeight: 96,
            padding: 12,
            textAlignVertical: 'top',
        },
    });
