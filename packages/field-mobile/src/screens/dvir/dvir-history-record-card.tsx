import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Icon } from '../../components/common/Icon';
import { ListRow } from '../../components/common/list-row';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import type { DvirInspectionRecord } from '../../types/index';

export interface DvirHistoryRecordCardProps {
    item: DvirInspectionRecord;
    /** Today's rows show only the time; older rows add the date. */
    showDate?: boolean;
    /** The unit in the header; a row for another unit names its unit. */
    currentAssetCode?: string;
}

type Tone = 'clean' | 'defect' | 'critical';

function loggedAt(iso: string, showDate: boolean): string {
    const date = new Date(iso);

    if (isNaN(date.getTime())) {
        return '';
    }

    return date.toLocaleString(
        'en-US',
        showDate
            ? {
                  month: 'short',
                  day: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit',
              }
            : { hour: 'numeric', minute: '2-digit' },
    );
}

/**
 * One inspection in the history list (frame 34): what it was, its reference
 * and time, who did it, and a chip for the result. Critical defects are red,
 * other defects orange, a clean pass green.
 */
export const DvirHistoryRecordCard: React.FC<DvirHistoryRecordCardProps> = ({
    item,
    showDate = false,
    currentAssetCode,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const tone: Tone =
        item.criticalDefectsCount > 0
            ? 'critical'
            : item.hasDefects
              ? 'defect'
              : 'clean';
    const chip = {
        clean: {
            label: 'Clean pass',
            fill: theme.successEmeraldLight,
            text: theme.successEmeraldText,
        },
        defect: {
            label: 'Defects',
            fill: theme.warningOrangeLight,
            text: theme.warningOrangeText,
        },
        critical: {
            label: `${item.criticalDefectsCount} critical`,
            fill: theme.hazardRedLight,
            text: theme.hazardRedText,
        },
    }[tone];
    const time = loggedAt(item.completedAt, showDate);

    return (
        <ListRow
            icon={item.type === 'pre_trip' ? 'clipboard' : 'check-circle'}
            subtitle={time ? `${item.id} · logged ${time}` : item.id}
            testID={`history-card-${item.id}`}
            title={
                item.type === 'pre_trip'
                    ? 'Pre-trip inspection'
                    : 'Post-trip check'
            }
            trailing={
                <View
                    style={[styles.chip, { backgroundColor: chip.fill }]}
                    testID={`history-chip-${item.id}`}
                >
                    <Text style={[styles.chipText, { color: chip.text }]}>
                        {chip.label}
                    </Text>
                </View>
            }
        >
            {item.assetCode && item.assetCode !== currentAssetCode ? (
                <Text style={styles.meta}>
                    {[item.assetCode, item.assetName]
                        .filter(Boolean)
                        .join(' · ')}
                </Text>
            ) : null}
            <Text style={styles.meta}>Inspector: {item.inspectorName}</Text>
            {item.syncState === 'on_phone' ? (
                <View style={styles.onPhoneRow}>
                    <Icon color={theme.textSecondary} name="sync" size={14} />
                    <Text style={[styles.meta, styles.onPhoneText]}>
                        Saved on this phone — sends when online
                    </Text>
                </View>
            ) : null}
            {item.syncState === 'rejected' ? (
                <View style={styles.onPhoneRow}>
                    <Icon
                        color={theme.hazardRedText}
                        name="alert-circle"
                        size={14}
                    />
                    <Text style={[styles.meta, styles.onPhoneText]}>
                        Not confirmed — needs attention
                    </Text>
                </View>
            ) : null}
            {item.remarks ? (
                <Text style={styles.meta}>“{item.remarks}”</Text>
            ) : null}
        </ListRow>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        chip: {
            alignItems: 'center',
            alignSelf: 'flex-start',
            borderRadius: 999,
            justifyContent: 'center',
            minHeight: 28,
            paddingHorizontal: 12,
        },
        chipText: {
            fontSize: 12,
            fontWeight: '700',
        },
        meta: {
            color: theme.textSecondary,
            fontSize: 14,
        },
        onPhoneRow: {
            alignItems: 'flex-start',
            flexDirection: 'row',
            gap: 8,
        },
        onPhoneText: {
            flex: 1,
        },
    });
