import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, useThemedStyles } from '../../../theme';
import type { ThemeColors } from '../../../theme';
import { Icon } from '../../common/Icon';
import type { IconName } from '../../common/Icon';
import { createSelectionStyles, SelectionCheck } from '../../common/selection';
import type { ReasonOption } from './delay-reasons';

export interface DelayChoiceChipProps {
    label: string;
    accessibilityLabel: string;
    isSelected: boolean;
    onPress: () => void;
    testID: string;
    icon?: IconName;
    grow?: boolean;
    /** 56dp, for the two-way "Where are you?" choice. */
    tall?: boolean;
    /** Three to a row, for the minute estimates. */
    grid?: boolean;
}

/**
 * Single-choice segment for the delay sheet's radio groups. The chosen one is
 * filled with ink and shows a check, the same as every other segment.
 */
export const DelayChoiceChip: React.FC<DelayChoiceChipProps> = ({
    label,
    accessibilityLabel,
    isSelected,
    onPress,
    testID,
    icon,
    grow = false,
    tall = false,
    grid = false,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const selection = useThemedStyles(createSelectionStyles);

    return (
        <Pressable
            accessibilityLabel={accessibilityLabel}
            accessibilityRole="radio"
            accessibilityState={{ selected: isSelected }}
            onPress={onPress}
            style={[
                styles.chip,
                grow && styles.chipGrow,
                tall && styles.chipTall,
                grid && styles.chipGrid,
                isSelected && selection.segmentSelected,
            ]}
            testID={testID}
        >
            {isSelected ? (
                <SelectionCheck />
            ) : icon ? (
                <Icon color={theme.textPrimary} name={icon} size={16} />
            ) : null}
            <Text
                style={[
                    styles.chipText,
                    isSelected && selection.segmentTextSelected,
                ]}
            >
                {label}
            </Text>
        </Pressable>
    );
};

export interface DelayReasonCardProps {
    option: ReasonOption;
    isSelected: boolean;
    onSelect: () => void;
    /** Draws the inset hairline above every row but the first. */
    divided?: boolean;
}

export const DelayReasonCard: React.FC<DelayReasonCardProps> = ({
    option,
    isSelected,
    onSelect,
    divided = false,
}) => {
    const styles = useThemedStyles(createStyles);
    const selection = useThemedStyles(createSelectionStyles);

    return (
        <Pressable
            accessibilityLabel={`Select delay reason: ${option.label}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: isSelected }}
            onPress={onSelect}
            style={[styles.reasonRow, isSelected && selection.radioRowSelected]}
            testID={`delay-reason-${option.code}`}
        >
            {divided ? <View style={styles.divider} /> : null}
            <View
                style={[
                    selection.radioRing,
                    isSelected && selection.radioRingSelected,
                ]}
                testID={`delay-radio-${option.code}`}
            >
                {isSelected ? <View style={selection.radioDot} /> : null}
            </View>
            <View style={styles.reasonText}>
                <Text
                    style={[
                        styles.reasonLabel,
                        isSelected && styles.reasonLabelSelected,
                    ]}
                >
                    {option.label}
                </Text>
                <Text style={styles.reasonDesc}>{option.description}</Text>
            </View>
        </Pressable>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        chip: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 8,
            justifyContent: 'center',
            minHeight: 48,
            minWidth: 56,
            paddingHorizontal: 12,
        },
        chipGrow: {
            flex: 1,
        },
        chipTall: {
            minHeight: 56,
        },
        chipGrid: {
            flexBasis: '30%',
            flexGrow: 1,
        },
        chipText: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        reasonRow: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 16,
            minHeight: 68,
            paddingHorizontal: 16,
            paddingVertical: 12,
        },
        // Inset to the text column, as in the grouped list.
        divider: {
            backgroundColor: theme.border,
            height: 1,
            left: 56,
            position: 'absolute',
            right: 0,
            top: 0,
        },
        reasonText: {
            flex: 1,
            gap: 2,
        },
        reasonLabel: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        reasonLabelSelected: {
            fontWeight: '700',
        },
        reasonDesc: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 19,
        },
    });
