import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, useThemedStyles } from '../../../theme';
import type { ThemeColors } from '../../../theme';
import { Icon } from '../../common/Icon';
import { defectSeverity } from './defect-sets';
import type { DefectItem } from './defect-types';

export interface DefectRowProps {
    item: DefectItem;
    checked: boolean;
    onToggle: (id: string) => void;
    testID?: string;
}

/**
 * One defect: a checkbox, then its name with the severity under it, shown
 * before it is picked. Checked is an ink fill, like every other selection.
 */
export const DefectRow: React.FC<DefectRowProps> = ({
    item,
    checked,
    onToggle,
    testID,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const isCritical = defectSeverity(item) === 'critical';
    const toneText = isCritical ? theme.hazardRedText : theme.warningOrangeText;

    return (
        <Pressable
            accessibilityHint={
                isCritical ? 'Critical severity' : 'Needs attention'
            }
            accessibilityLabel={item.label}
            accessibilityRole="checkbox"
            accessibilityState={{ checked }}
            android_ripple={{ color: theme.border }}
            onPress={() => onToggle(item.id)}
            style={styles.row}
            testID={testID ?? `defect-item-${item.id}`}
        >
            <View
                style={[styles.box, checked && styles.boxChecked]}
                testID="defect-checkbox"
            >
                {checked ? (
                    <Icon color={theme.selectionText} name="check" size={16} />
                ) : null}
            </View>
            <View style={styles.copy}>
                <Text style={styles.label}>{item.label}</Text>
                <View
                    style={[
                        styles.tag,
                        isCritical ? styles.tagCritical : styles.tagAttention,
                    ]}
                    testID="severity-tag"
                >
                    <Icon
                        color={toneText}
                        name={isCritical ? 'alert-circle' : 'alert'}
                        size={16}
                    />
                    <Text style={[styles.tagText, { color: toneText }]}>
                        {isCritical ? 'Critical' : 'Attention'}
                    </Text>
                </View>
            </View>
        </Pressable>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        row: {
            alignItems: 'flex-start',
            borderTopColor: theme.border,
            borderTopWidth: 1,
            flexDirection: 'row',
            gap: 16,
            minHeight: 56,
            paddingHorizontal: 16,
            paddingVertical: 12,
        },
        box: {
            alignItems: 'center',
            borderColor: theme.textSecondary,
            borderRadius: 6,
            borderWidth: 2,
            height: 24,
            justifyContent: 'center',
            width: 24,
        },
        boxChecked: {
            backgroundColor: theme.selectionFill,
            borderColor: theme.selectionFill,
        },
        copy: {
            alignItems: 'flex-start',
            flex: 1,
            gap: 8,
        },
        label: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
            lineHeight: 21,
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
    });
