import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '../../components/common/Icon';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import type { DvirInspectionRecord } from '../../types/index';
import { DvirHistoryGroup } from './dvir-history-group';

export interface DvirHistoryArchiveProps {
    olderRecords: DvirInspectionRecord[];
    setShowOlderArchive: React.Dispatch<React.SetStateAction<boolean>>;
    showOlderArchive: boolean;
    currentAssetCode?: string;
}

/** Inspections older than 7 days, behind a button so the list stays short. */
export const DvirHistoryArchive: React.FC<DvirHistoryArchiveProps> = ({
    olderRecords,
    setShowOlderArchive,
    showOlderArchive,
    currentAssetCode,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    return (
        <View style={styles.wrap}>
            <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: showOlderArchive }}
                onPress={() => setShowOlderArchive((prev) => !prev)}
                style={({ pressed }) => [
                    styles.button,
                    pressed && styles.pressed,
                ]}
                testID="toggle-older-archive"
            >
                <Icon
                    color={theme.textPrimary}
                    name={showOlderArchive ? 'chevron-up' : 'chevron-down'}
                    size={18}
                />
                <Text style={styles.buttonText}>
                    {showOlderArchive
                        ? 'Hide 30-day archive'
                        : `Show 30-day archive (${olderRecords.length})`}
                </Text>
            </Pressable>
            {showOlderArchive ? (
                <DvirHistoryGroup
                    currentAssetCode={currentAssetCode}
                    records={olderRecords}
                    showDate
                    title="Older"
                />
            ) : null}
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        wrap: {
            gap: 12,
        },
        button: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 8,
            justifyContent: 'center',
            minHeight: 48,
            paddingHorizontal: 16,
        },
        buttonText: {
            color: theme.textPrimary,
            fontSize: 14,
            fontWeight: '600',
        },
        pressed: {
            opacity: 0.82,
        },
    });
