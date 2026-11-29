import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';

export interface DvirSectionHeadingProps {
    title: string;
    /** "Required", "Optional" or "None added", at the right of the title. */
    note?: string;
    testID?: string;
}

/** A DVIR form section's heading, with its requirement on the same line. */
export const DvirSectionHeading: React.FC<DvirSectionHeadingProps> = ({
    title,
    note,
    testID,
}) => {
    const styles = useThemedStyles(createStyles);

    return (
        <View style={styles.row}>
            <Text
                accessibilityRole="header"
                style={styles.title}
                testID={testID}
            >
                {title}
            </Text>
            {note ? <Text style={styles.note}>{note}</Text> : null}
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        row: {
            alignItems: 'baseline',
            flexDirection: 'row',
            justifyContent: 'space-between',
            marginBottom: 8,
        },
        title: {
            color: theme.textSecondary,
            flex: 1,
            fontSize: 14,
            fontWeight: '700',
        },
        note: {
            color: theme.textSecondary,
            fontSize: 12,
            fontWeight: '500',
        },
    });
