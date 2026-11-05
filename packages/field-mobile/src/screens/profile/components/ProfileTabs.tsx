import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../../theme';
import type { ThemeColors } from '../../../theme';

export type ProfileTabKey = 'profile' | 'security' | 'activity' | 'settings';

const TABS: Array<{ key: ProfileTabKey; label: string }> = [
    { key: 'profile', label: 'Details' },
    { key: 'security', label: 'Security' },
    { key: 'activity', label: 'Activity' },
    { key: 'settings', label: 'Settings' },
];

export interface ProfileTabsProps {
    active: ProfileTabKey;
    onChange: (tab: ProfileTabKey) => void;
}

/** The four account tabs; an ink underline marks the open one. */
export const ProfileTabs: React.FC<ProfileTabsProps> = ({
    active,
    onChange,
}) => {
    const styles = useThemedStyles(createStyles);

    return (
        <View accessibilityRole="tablist" style={styles.tabs}>
            {TABS.map((tab) => {
                const selected = tab.key === active;

                return (
                    <Pressable
                        accessibilityLabel={`${tab.label} tab`}
                        accessibilityRole="tab"
                        accessibilityState={{ selected }}
                        key={tab.key}
                        onPress={() => onChange(tab.key)}
                        style={[styles.tab, selected && styles.tabSelected]}
                        testID={`tab-${tab.key}`}
                    >
                        <Text
                            numberOfLines={1}
                            style={[styles.label, selected && styles.selected]}
                        >
                            {tab.label}
                        </Text>
                    </Pressable>
                );
            })}
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        tabs: {
            backgroundColor: theme.surface,
            borderBottomColor: theme.border,
            borderBottomWidth: 1,
            flexDirection: 'row',
        },
        tab: {
            alignItems: 'center',
            borderBottomColor: 'transparent',
            borderBottomWidth: 3,
            flex: 1,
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
    });
