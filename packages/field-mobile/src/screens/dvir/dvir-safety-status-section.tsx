import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SelectionCheck } from '../../components/common/selection';
import { useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import type { EquipmentPresentation } from '../../utils/equipmentClassification';
import { DvirSectionHeading } from './dvir-section-heading';
import { createDvirSharedStyles } from './dvir-shared-styles';

export interface DvirSafetyStatusSectionProps {
    /** A post-trip checks a parked unit, not one about to drive. */
    isPostTrip?: boolean;
    presentation: EquipmentPresentation;
    safetyStatus: 'safe' | 'unsafe';
    setIsSaved: React.Dispatch<React.SetStateAction<boolean>>;
    setSafetyStatus: React.Dispatch<React.SetStateAction<'safe' | 'unsafe'>>;
}

export const DvirSafetyStatusSection: React.FC<
    DvirSafetyStatusSectionProps
> = ({
    isPostTrip = false,
    presentation,
    safetyStatus,
    setIsSaved,
    setSafetyStatus,
}) => {
    const styles = useThemedStyles(createStyles);
    const safeLabel = isPostTrip
        ? 'Safe for next shift'
        : presentation.safetySafeLabel;
    const dvirSharedStyles = useThemedStyles(createDvirSharedStyles);

    return (
        <View style={dvirSharedStyles.formSection}>
            <DvirSectionHeading note="Required" title="Safety status" />

            <View style={dvirSharedStyles.toggleRow}>
                <Pressable
                    accessibilityLabel={safeLabel}
                    accessibilityRole="button"
                    accessibilityState={{
                        selected: safetyStatus === 'safe',
                    }}
                    onPress={() => {
                        setSafetyStatus('safe');
                        setIsSaved(false);
                    }}
                    style={[
                        dvirSharedStyles.toggleCard,
                        safetyStatus === 'safe' &&
                            dvirSharedStyles.toggleCardActive,
                    ]}
                    testID="safety-status-safe"
                >
                    {safetyStatus === 'safe' ? <SelectionCheck /> : null}
                    <Text
                        style={[
                            dvirSharedStyles.toggleCardText,
                            safetyStatus === 'safe' &&
                                dvirSharedStyles.toggleCardTextActive,
                        ]}
                    >
                        {safeLabel}
                    </Text>
                </Pressable>

                <Pressable
                    accessibilityLabel="Unsafe"
                    accessibilityRole="button"
                    accessibilityState={{
                        selected: safetyStatus === 'unsafe',
                    }}
                    onPress={() => {
                        setSafetyStatus('unsafe');
                        setIsSaved(false);
                    }}
                    style={[
                        dvirSharedStyles.toggleCard,
                        safetyStatus === 'unsafe' &&
                            dvirSharedStyles.toggleCardActive,
                    ]}
                    testID="safety-status-unsafe"
                >
                    {safetyStatus === 'unsafe' ? <SelectionCheck /> : null}
                    <Text
                        style={[
                            dvirSharedStyles.toggleCardText,
                            safetyStatus === 'unsafe' &&
                                dvirSharedStyles.toggleCardTextActive,
                        ]}
                    >
                        Unsafe
                    </Text>
                </Pressable>
            </View>

            <Text
                style={[styles.safetyHelperNotice]}
                testID="dvir-safety-disclaimer"
            >
                {isPostTrip
                    ? 'The unit is parked and secured, with any defects reported.'
                    : "Check the unit is safe to drive and operate. This doesn't clear open work orders or lift certifications."}
            </Text>
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        safetyHelperNotice: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 19,
            marginTop: 8,
        },
    });
