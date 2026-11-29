import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../../theme';
import type { ThemeColors } from '../../theme';
import { Icon } from './Icon';

/**
 * Shared selection looks, so every picker marks its choice the same way:
 * - segments, chips and filters: an ink fill with a check (selectionFill)
 * - radio lists: a highlighted row with an ink ring and dot
 * Tabs mark their choice with an ink underline instead. Gold stays for
 * actions and the bottom navigation.
 */
export const createSelectionStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        segmentSelected: {
            backgroundColor: theme.selectionFill,
            borderColor: theme.selectionFill,
        },
        segmentTextSelected: {
            color: theme.selectionText,
            fontWeight: '700',
        },
        radioRowSelected: {
            backgroundColor: theme.surfaceHighlight,
        },
        radioRing: {
            alignItems: 'center',
            borderColor: theme.textSecondary,
            borderRadius: 12,
            borderWidth: 2,
            height: 24,
            justifyContent: 'center',
            width: 24,
        },
        radioRingSelected: {
            borderColor: theme.textPrimary,
        },
        radioDot: {
            backgroundColor: theme.textPrimary,
            borderRadius: 6,
            height: 12,
            width: 12,
        },
    });

export interface SelectionCheckProps {
    size?: number;
}

/** The check shown inside a selected segment or chip. */
export const SelectionCheck: React.FC<SelectionCheckProps> = ({
    size = 16,
}) => {
    const { theme } = useTheme();

    return (
        <View testID="selection-check">
            <Icon color={theme.selectionText} name="check" size={size} />
        </View>
    );
};
