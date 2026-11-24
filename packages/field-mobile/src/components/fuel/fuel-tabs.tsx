import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';

export type FuelTab = 'requests' | 'logs';

export interface FuelTabsProps {
    value: FuelTab;
    onChange: (tab: FuelTab) => void;
    counts: Record<FuelTab, number>;
}

const TABS: Array<{ value: FuelTab; label: string }> = [
    { value: 'requests', label: 'Requests' },
    { value: 'logs', label: 'Fuel logs' },
];

/** Requests and Fuel logs as tabs: an ink underline marks the open one. */
export const FuelTabs: React.FC<FuelTabsProps> = ({
    value,
    onChange,
    counts,
}) => {
    const styles = useThemedStyles(createStyles);

    return (
        <View accessibilityRole="tablist" style={styles.tabs}>
            {TABS.map((tab) => {
                const selected = tab.value === value;

                return (
                    <Pressable
                        accessibilityLabel={`${tab.label}, ${counts[tab.value]}`}
                        accessibilityRole="tab"
                        accessibilityState={{ selected }}
                        key={tab.value}
                        onPress={() => onChange(tab.value)}
                        style={[styles.tab, selected && styles.tabSelected]}
                        testID={`fuel-tab-${tab.value}`}
                    >
                        <Text
                            style={[styles.label, selected && styles.selected]}
                        >
                            {tab.label}
                        </Text>
                        {counts[tab.value] > 0 ? (
                            <View style={styles.count}>
                                <Text style={styles.countText}>
                                    {counts[tab.value]}
                                </Text>
                            </View>
                        ) : null}
                    </Pressable>
                );
            })}
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        tabs: {
            borderBottomColor: theme.border,
            borderBottomWidth: 1,
            flexDirection: 'row',
            marginHorizontal: -16,
        },
        tab: {
            alignItems: 'center',
            borderBottomColor: 'transparent',
            borderBottomWidth: 3,
            flex: 1,
            flexDirection: 'row',
            gap: 8,
            justifyContent: 'center',
            minHeight: 48,
        },
        tabSelected: {
            borderBottomColor: theme.textPrimary,
        },
        label: {
            color: theme.textSecondary,
            fontSize: 14,
            fontWeight: '500',
        },
        selected: {
            color: theme.textPrimary,
            fontWeight: '700',
        },
        count: {
            alignItems: 'center',
            backgroundColor: theme.surfaceHighlight,
            borderRadius: 10,
            minWidth: 20,
            paddingHorizontal: 6,
        },
        countText: {
            color: theme.textPrimary,
            fontSize: 12,
            fontWeight: '700',
        },
    });
