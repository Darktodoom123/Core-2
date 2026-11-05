import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../../theme';
import type { ThemeColors } from '../../../theme';
import type { DesignatedEquipmentType } from '../../../utils/equipmentClassification';
import { DefectRow } from './defect-row';
import { COMMON_DEFECT_IDS, findDefects } from './defect-sets';
import { UNIT_TYPES } from './unit-type';

export interface DefectQuickPicksProps {
    unitType: DesignatedEquipmentType;
    selectedIds: string[];
    onToggleDefect: (id: string) => void;
}

/** The problems most often reported on this type, as a short checklist. */
export const DefectQuickPicks: React.FC<DefectQuickPicksProps> = ({
    unitType,
    selectedIds,
    onToggleDefect,
}) => {
    const styles = useThemedStyles(createStyles);
    const ids = COMMON_DEFECT_IDS[unitType];
    const items = findDefects(ids).sort(
        (a, b) => ids.indexOf(a.id) - ids.indexOf(b.id),
    );

    return (
        <View style={styles.wrap} testID="defect-quick-picks">
            <Text accessibilityRole="header" style={styles.heading}>
                {`Common on ${UNIT_TYPES[unitType].plural.toLowerCase()}`}
            </Text>
            <View style={styles.surface}>
                {items.map((item) => (
                    <DefectRow
                        checked={selectedIds.includes(item.id)}
                        item={item}
                        key={item.id}
                        onToggle={onToggleDefect}
                        testID={`quick-pick-${item.id}`}
                    />
                ))}
            </View>
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        wrap: {
            gap: 8,
        },
        heading: {
            color: theme.textSecondary,
            fontSize: 14,
            fontWeight: '700',
        },
        surface: {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: 12,
            borderWidth: 1,
            overflow: 'hidden',
        },
    });
