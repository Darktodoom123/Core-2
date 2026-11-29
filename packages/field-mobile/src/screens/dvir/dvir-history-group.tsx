import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ListSurface } from '../../components/common/list-row';
import { useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import type { DvirInspectionRecord } from '../../types/index';
import { DvirHistoryRecordCard } from './dvir-history-record-card';

export interface DvirHistoryGroupProps {
    records: DvirInspectionRecord[];
    /** e.g. "Today's shift"; the count is added after a dot. */
    title: string;
    /** Older groups show the date with each time. */
    showDate?: boolean;
    currentAssetCode?: string;
}

/** A grey heading ("Today's shift · 2") over one surface of inspection rows. */
export const DvirHistoryGroup: React.FC<DvirHistoryGroupProps> = ({
    records,
    title,
    showDate = false,
    currentAssetCode,
}) => {
    const styles = useThemedStyles(createStyles);

    if (records.length === 0) {
        return null;
    }

    return (
        <View style={styles.group}>
            <Text accessibilityRole="header" style={styles.heading}>
                {`${title} · ${records.length}`}
            </Text>
            <ListSurface>
                {records.map((item) => (
                    <DvirHistoryRecordCard
                        currentAssetCode={currentAssetCode}
                        item={item}
                        key={item.id}
                        showDate={showDate}
                    />
                ))}
            </ListSurface>
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        group: {
            gap: 8,
        },
        heading: {
            color: theme.textSecondary,
            fontSize: 14,
            fontWeight: '700',
        },
    });
