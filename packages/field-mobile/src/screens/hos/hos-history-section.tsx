import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '../../components/common/Icon';
import type { IconName } from '../../components/common/Icon';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';

type HistoryPart = 'timeline' | 'log';

export interface HosHistorySectionProps {
    timeline: React.ReactNode;
    log: React.ReactNode;
}

const ROWS: Array<{
    part: HistoryPart;
    icon: IconName;
    title: string;
    subtitle: string;
}> = [
    {
        part: 'timeline',
        icon: 'clock',
        title: 'Duty timeline',
        subtitle: 'Today and the last 8 days',
    },
    {
        part: 'log',
        icon: 'list',
        title: 'Shift log',
        subtitle: 'Every duty change, with time and remarks',
    },
];

/**
 * History as two rows. Each opens its part in place, so the duty picker
 * stays near the top of the screen.
 */
export const HosHistorySection: React.FC<HosHistorySectionProps> = ({
    timeline,
    log,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const [open, setOpen] = useState<HistoryPart | null>(null);

    return (
        <View style={styles.section}>
            <Text accessibilityRole="header" style={styles.heading}>
                History
            </Text>
            <View style={styles.surface}>
                {ROWS.map((row, index) => {
                    const isOpen = open === row.part;

                    return (
                        <Pressable
                            accessibilityLabel={`${row.title}, ${row.subtitle}`}
                            accessibilityRole="button"
                            accessibilityState={{ expanded: isOpen }}
                            key={row.part}
                            onPress={() => setOpen(isOpen ? null : row.part)}
                            style={({ pressed }) => [
                                styles.row,
                                index > 0 && styles.divider,
                                pressed && styles.pressed,
                            ]}
                            testID={`hos-history-${row.part}`}
                        >
                            <View style={styles.iconCircle}>
                                <Icon
                                    color={theme.textPrimary}
                                    name={row.icon}
                                    size={20}
                                />
                            </View>
                            <View style={styles.copy}>
                                <Text style={styles.title}>{row.title}</Text>
                                <Text style={styles.subtitle}>
                                    {row.subtitle}
                                </Text>
                            </View>
                            <Icon
                                color={theme.textSecondary}
                                name={isOpen ? 'chevron-up' : 'chevron-down'}
                                size={20}
                            />
                        </Pressable>
                    );
                })}
            </View>
            {open === 'timeline' ? timeline : null}
            {open === 'log' ? log : null}
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        section: {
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
        row: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 16,
            minHeight: 66,
            paddingHorizontal: 16,
            paddingVertical: 12,
        },
        divider: {
            borderTopColor: theme.border,
            borderTopWidth: 1,
        },
        pressed: {
            backgroundColor: theme.surfaceHighlight,
        },
        iconCircle: {
            alignItems: 'center',
            backgroundColor: theme.borderSubtle,
            borderRadius: 20,
            height: 40,
            justifyContent: 'center',
            width: 40,
        },
        copy: {
            flex: 1,
            gap: 2,
        },
        title: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        subtitle: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 19,
        },
    });
