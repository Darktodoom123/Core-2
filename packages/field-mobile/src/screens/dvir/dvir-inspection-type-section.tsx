import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { SelectionCheck } from '../../components/common/selection';
import { useThemedStyles } from '../../theme';
import { DvirSectionHeading } from './dvir-section-heading';
import { createDvirSharedStyles } from './dvir-shared-styles';

export interface DvirInspectionTypeSectionProps {
    mode: 'pre_trip' | 'post_trip' | 'history';
    setIsSaved: React.Dispatch<React.SetStateAction<boolean>>;
    setMode: React.Dispatch<
        React.SetStateAction<'pre_trip' | 'post_trip' | 'history'>
    >;
}

export const DvirInspectionTypeSection: React.FC<
    DvirInspectionTypeSectionProps
> = ({ mode, setIsSaved, setMode }) => {
    const dvirSharedStyles = useThemedStyles(createDvirSharedStyles);

    return (
        <View style={dvirSharedStyles.formSection}>
            <DvirSectionHeading note="Required" title="Inspection type" />

            <View style={dvirSharedStyles.toggleRow}>
                <Pressable
                    accessibilityLabel="Pre-Trip Inspection"
                    accessibilityRole="button"
                    accessibilityState={{
                        selected: mode === 'pre_trip',
                    }}
                    onPress={() => {
                        setMode('pre_trip');
                        setIsSaved(false);
                    }}
                    style={[
                        dvirSharedStyles.toggleCard,
                        mode === 'pre_trip' &&
                            dvirSharedStyles.toggleCardActive,
                    ]}
                    testID="tab-pre-trip"
                >
                    {mode === 'pre_trip' ? <SelectionCheck /> : null}
                    <Text
                        style={[
                            dvirSharedStyles.toggleCardText,
                            mode === 'pre_trip' &&
                                dvirSharedStyles.toggleCardTextActive,
                        ]}
                    >
                        Pre-trip
                    </Text>
                </Pressable>

                <Pressable
                    accessibilityLabel="Post-Trip Inspection"
                    accessibilityRole="button"
                    accessibilityState={{
                        selected: mode === 'post_trip',
                    }}
                    onPress={() => {
                        setMode('post_trip');
                        setIsSaved(false);
                    }}
                    style={[
                        dvirSharedStyles.toggleCard,
                        mode === 'post_trip' &&
                            dvirSharedStyles.toggleCardActive,
                    ]}
                    testID="tab-post-trip"
                >
                    {mode === 'post_trip' ? <SelectionCheck /> : null}
                    <Text
                        style={[
                            dvirSharedStyles.toggleCardText,
                            mode === 'post_trip' &&
                                dvirSharedStyles.toggleCardTextActive,
                        ]}
                    >
                        Post-trip
                    </Text>
                </Pressable>
            </View>
        </View>
    );
};
