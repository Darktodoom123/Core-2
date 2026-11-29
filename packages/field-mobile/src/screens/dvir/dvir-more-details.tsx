import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Icon } from '../../components/common/Icon';
import type { IconName } from '../../components/common/Icon';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { DvirRemarksSection } from './dvir-remarks-section';
import { DvirSectionHeading } from './dvir-section-heading';
import { createDvirSharedStyles } from './dvir-shared-styles';

export interface DvirMoreDetailsProps {
    mode: 'pre_trip' | 'post_trip' | 'history';
    odometerKm: string;
    odometerError?: string | null;
    setOdometerKm: React.Dispatch<React.SetStateAction<string>>;
    remarks: string;
    /** Required remarks get their own section, so only the odometer is here. */
    remarksRequired: boolean;
    setRemarks: React.Dispatch<React.SetStateAction<string>>;
    setIsSaved: React.Dispatch<React.SetStateAction<boolean>>;
}

interface DetailRowProps {
    icon: IconName;
    title: string;
    subtitle: string;
    onPress: () => void;
    testID: string;
}

const DetailRow: React.FC<DetailRowProps> = ({
    icon,
    title,
    subtitle,
    onPress,
    testID,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    return (
        <Pressable
            accessibilityLabel={title}
            accessibilityRole="button"
            onPress={onPress}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            testID={testID}
        >
            <View style={styles.rowIcon}>
                <Icon color={theme.textPrimary} name={icon} size={24} />
            </View>
            <View style={styles.rowText}>
                <Text style={styles.rowTitle}>{title}</Text>
                <Text style={styles.rowSubtitle}>{subtitle}</Text>
            </View>
            <Icon color={theme.textPrimary} name="plus" size={24} />
        </Pressable>
    );
};

/**
 * The optional readings, folded away until the operator wants them: the
 * odometer, and remarks when nothing makes them required.
 */
export const DvirMoreDetails: React.FC<DvirMoreDetailsProps> = ({
    mode,
    odometerKm,
    odometerError = null,
    setOdometerKm,
    remarks,
    remarksRequired,
    setRemarks,
    setIsSaved,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const dvirSharedStyles = useThemedStyles(createDvirSharedStyles);
    const [showOdometer, setShowOdometer] = useState(false);
    const [showRemarks, setShowRemarks] = useState(false);
    // Anything already entered stays open, so it is never hidden.
    const odometerOpen = showOdometer || odometerKm !== '';
    const remarksOpen = showRemarks || remarks !== '';

    return (
        <View style={dvirSharedStyles.formSection}>
            <DvirSectionHeading title="More details" />
            <View style={styles.surface}>
                {odometerOpen ? (
                    <View style={styles.expanded}>
                        <Text style={styles.fieldLabel}>Odometer (km)</Text>
                        <TextInput
                            accessibilityLabel="Odometer in kilometres"
                            keyboardType="numeric"
                            onChangeText={(val) => {
                                setOdometerKm(val);
                                setIsSaved(false);
                            }}
                            placeholder="Leave blank if none"
                            placeholderTextColor={theme.textSecondary}
                            style={styles.input}
                            testID="input-odometer"
                            value={odometerKm}
                        />
                        {odometerError ? (
                            <Text
                                accessibilityLiveRegion="polite"
                                style={styles.error}
                            >
                                {odometerError}
                            </Text>
                        ) : null}
                    </View>
                ) : (
                    <DetailRow
                        icon="speed"
                        onPress={() => setShowOdometer(true)}
                        subtitle="Optional"
                        testID="dvir-add-odometer-row"
                        title="Add odometer (km)"
                    />
                )}
                {remarksRequired ? null : remarksOpen ? (
                    <View style={[styles.expanded, styles.divided]}>
                        <Text style={styles.fieldLabel}>Remarks</Text>
                        <DvirRemarksSection
                            mode={mode}
                            remarks={remarks}
                            setIsSaved={setIsSaved}
                            setRemarks={setRemarks}
                            showHeading={false}
                        />
                    </View>
                ) : (
                    <View style={styles.divided}>
                        <DetailRow
                            icon="pencil"
                            onPress={() => setShowRemarks(true)}
                            subtitle="Optional · walkaround, fluids, tires"
                            testID="dvir-add-remarks-row"
                            title="Add remarks"
                        />
                    </View>
                )}
            </View>
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        surface: {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: 12,
            borderWidth: 1,
            overflow: 'hidden',
        },
        row: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 16,
            minHeight: 64,
            paddingHorizontal: 16,
            paddingVertical: 10,
        },
        rowIcon: {
            alignItems: 'center',
            backgroundColor: theme.canvas,
            borderRadius: 20,
            height: 40,
            justifyContent: 'center',
            width: 40,
        },
        rowText: {
            flex: 1,
            gap: 2,
        },
        rowTitle: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        rowSubtitle: {
            color: theme.textSecondary,
            fontSize: 14,
        },
        divided: {
            borderTopColor: theme.border,
            borderTopWidth: 1,
        },
        expanded: {
            gap: 8,
            padding: 16,
        },
        fieldLabel: {
            color: theme.textPrimary,
            fontSize: 14,
            fontWeight: '500',
        },
        input: {
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            color: theme.textPrimary,
            fontSize: 16,
            minHeight: 48,
            paddingHorizontal: 12,
        },
        error: {
            color: theme.warningOrangeText,
            fontSize: 13,
            fontWeight: '500',
        },
        pressed: {
            opacity: 0.85,
        },
    });
