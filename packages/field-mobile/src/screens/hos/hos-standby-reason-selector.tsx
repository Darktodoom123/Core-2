import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
    createSelectionStyles,
    SelectionCheck,
} from '../../components/common/selection';
import { useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import type { StandbyReason } from '../../types/index';
import { createHosSharedStyles } from './hos-shared-styles';
import type { StandbyReasonOption } from './hos-standby-reasons';

export interface HosStandbyReasonSelectorProps {
    /** Reasons for the linked machine; general ones when not linked. */
    options: StandbyReasonOption[];
    /** The operator's pick; nothing is chosen for them. */
    standbyReason: StandbyReason | null;
    /** The linked machine, when there is one. */
    machineLabel?: string | null;
    onChoose: (reason: StandbyReason) => void;
}

export const HosStandbyReasonSelector: React.FC<
    HosStandbyReasonSelectorProps
> = ({ options, standbyReason, machineLabel, onChoose }) => {
    const styles = useThemedStyles(createStyles);
    const selection = useThemedStyles(createSelectionStyles);
    const hosSharedStyles = useThemedStyles(createHosSharedStyles);

    return (
        <View
            style={[hosSharedStyles.sectionCard]}
            testID="standby-reason-section"
        >
            <Text
                accessibilityRole="header"
                style={[hosSharedStyles.sectionTitle]}
            >
                STANDBY REASON
            </Text>
            <Text
                style={[hosSharedStyles.sectionHelper]}
                testID="standby-reason-helper"
            >
                {machineLabel
                    ? `Choose why you're on standby with ${machineLabel}.`
                    : "Choose why you're on standby."}
            </Text>

            <View accessibilityRole="radiogroup" style={styles.list}>
                {options.map((item) => {
                    const isSelected = standbyReason === item.reason;

                    return (
                        <Pressable
                            key={item.reason}
                            accessibilityLabel={`${item.label}${item.billable ? ', billable to the client' : ''}`}
                            accessibilityRole="radio"
                            accessibilityState={{ checked: isSelected }}
                            onPress={() => onChoose(item.reason)}
                            style={({ pressed }) => [
                                styles.option,
                                isSelected && selection.segmentSelected,
                                pressed && hosSharedStyles.pressed,
                            ]}
                            testID={`standby-reason-${item.reason}`}
                        >
                            {isSelected ? <SelectionCheck size={18} /> : null}
                            <Text
                                style={[
                                    styles.label,
                                    isSelected && selection.segmentTextSelected,
                                ]}
                            >
                                {item.label}
                            </Text>
                            {item.billable ? (
                                <View
                                    style={styles.billable}
                                    testID={`standby-billable-${item.reason}`}
                                >
                                    <Text style={styles.billableText}>
                                        Billable
                                    </Text>
                                </View>
                            ) : null}
                        </Pressable>
                    );
                })}
            </View>
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        list: {
            gap: 8,
        },
        option: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 8,
            minHeight: 52,
            paddingHorizontal: 14,
            paddingVertical: 12,
        },
        label: {
            color: theme.textPrimary,
            flex: 1,
            fontSize: 15,
            fontWeight: '500',
        },
        billable: {
            backgroundColor: theme.surfaceHighlight,
            borderColor: theme.borderStrong,
            borderRadius: 6,
            borderWidth: 1,
            paddingHorizontal: 6,
            paddingVertical: 2,
        },
        billableText: {
            color: theme.textPrimary,
            fontSize: 12,
            fontWeight: '700',
        },
    });
