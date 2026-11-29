import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '../../components/common/Icon';
import type { DefectItem } from '../../components/inspection/defects/defect-types';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import type { EquipmentPresentation } from '../../utils/equipmentClassification';
import { DvirSectionHeading } from './dvir-section-heading';
import { createDvirSharedStyles } from './dvir-shared-styles';

export interface DvirDefectsSectionProps {
    handleRemoveDefect: (id: string) => void;
    presentation: EquipmentPresentation;
    selectedDefectIds: string[];
    selectedDefects: DefectItem[];
    setIsDefectsModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

export const DvirDefectsSection: React.FC<DvirDefectsSectionProps> = ({
    handleRemoveDefect,
    presentation,
    selectedDefectIds,
    selectedDefects,
    setIsDefectsModalOpen,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const dvirSharedStyles = useThemedStyles(createDvirSharedStyles);

    const count = selectedDefects.length;

    return (
        <View style={dvirSharedStyles.formSection}>
            <DvirSectionHeading
                note={count === 0 ? 'None added' : undefined}
                testID="dvir-defects-section-title"
                title={count > 0 ? `Defects · ${count}` : 'Defects'}
            />
            {/* Kept from the code: unreported items are recorded as OK. */}
            <Text style={styles.helper}>{presentation.safetyDisclaimer}</Text>

            <View style={styles.surface}>
                {selectedDefects.map((defect) => {
                    const toneText = defect.critical
                        ? theme.hazardRedText
                        : theme.warningOrangeText;

                    return (
                        <View
                            key={defect.id}
                            style={styles.defectRow}
                            testID={`defect-row-${defect.id}`}
                        >
                            <View style={styles.defectCopy}>
                                <Text style={styles.defectLabel}>
                                    {defect.label}
                                </Text>
                                <View
                                    style={[
                                        styles.tag,
                                        defect.critical
                                            ? styles.tagCritical
                                            : styles.tagAttention,
                                    ]}
                                    testID={`defect-chip-${defect.id}`}
                                >
                                    <Icon
                                        color={toneText}
                                        name={
                                            defect.critical
                                                ? 'alert-circle'
                                                : 'alert'
                                        }
                                        size={16}
                                    />
                                    <Text
                                        style={[
                                            styles.tagText,
                                            { color: toneText },
                                        ]}
                                    >
                                        {defect.critical
                                            ? 'Critical'
                                            : 'Attention'}
                                    </Text>
                                </View>
                            </View>
                            <Pressable
                                accessibilityLabel={`Remove defect ${defect.label}`}
                                accessibilityRole="button"
                                onPress={() => handleRemoveDefect(defect.id)}
                                style={({ pressed }) => [
                                    styles.removeBtn,
                                    pressed && dvirSharedStyles.pressed,
                                ]}
                            >
                                <Icon
                                    color={theme.textSecondary}
                                    name="close"
                                    size={20}
                                />
                            </Pressable>
                        </View>
                    );
                })}

                <Pressable
                    accessibilityLabel={
                        count > 0
                            ? `Edit defects, ${count} added`
                            : presentation.defectsSectionTitle
                    }
                    accessibilityRole="button"
                    onPress={() => setIsDefectsModalOpen(true)}
                    style={({ pressed }) => [
                        styles.addRow,
                        pressed && dvirSharedStyles.pressed,
                    ]}
                    testID="add-defects-button"
                >
                    <Icon
                        color={theme.textPrimary}
                        name={count > 0 ? 'settings' : 'plus'}
                        size={24}
                    />
                    <Text style={styles.addRowText}>
                        {count > 0
                            ? `Edit defects (${selectedDefectIds.length} added)`
                            : 'Add defects'}
                    </Text>
                    <Icon
                        color={theme.textSecondary}
                        name="chevron-right"
                        size={20}
                    />
                </Pressable>
            </View>
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        helper: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 19,
            marginTop: 4,
        },
        surface: {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: 12,
            borderWidth: 1,
            marginTop: 8,
            overflow: 'hidden',
        },
        defectRow: {
            alignItems: 'flex-start',
            borderBottomColor: theme.border,
            borderBottomWidth: 1,
            flexDirection: 'row',
            gap: 12,
            paddingLeft: 16,
            paddingRight: 4,
            paddingVertical: 12,
        },
        defectCopy: {
            alignItems: 'flex-start',
            flex: 1,
            gap: 8,
        },
        defectLabel: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        tag: {
            alignItems: 'center',
            borderRadius: 999,
            flexDirection: 'row',
            gap: 6,
            height: 28,
            paddingHorizontal: 10,
        },
        tagCritical: {
            backgroundColor: theme.hazardRedLight,
        },
        tagAttention: {
            backgroundColor: theme.warningOrangeLight,
        },
        tagText: {
            fontSize: 12,
            fontWeight: '700',
        },
        removeBtn: {
            alignItems: 'center',
            height: 48,
            justifyContent: 'center',
            width: 48,
        },
        // Frame 6: "+ Add defects" with a chevron.
        addRow: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 24,
            minHeight: 56,
            paddingLeft: 24,
            paddingRight: 16,
        },
        addRowText: {
            color: theme.textPrimary,
            flex: 1,
            fontSize: 16,
            fontWeight: '500',
        },
    });
