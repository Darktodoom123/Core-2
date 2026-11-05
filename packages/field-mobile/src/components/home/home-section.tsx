import React from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';

export interface HomeSectionProps {
    title: string;
    children: ReactNode;
    testID?: string;
}

/** A Home section: a sentence-case heading over its content. */
export const HomeSection: React.FC<HomeSectionProps> = ({
    title,
    children,
    testID,
}) => {
    const styles = useThemedStyles(createStyles);

    return (
        <View style={styles.section} testID={testID}>
            <Text accessibilityRole="header" style={styles.heading}>
                {title}
            </Text>
            {children}
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        section: {
            marginBottom: 24,
        },
        heading: {
            color: theme.textSecondary,
            fontSize: 14,
            fontWeight: '700',
            marginBottom: 8,
        },
    });
