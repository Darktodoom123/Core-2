import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Icon } from '../../components/common/Icon';
import { SkeletonList } from '../../components/common/skeleton-list';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import type { DvirInspectionRecord } from '../../types/index';
import { DvirHistoryArchive } from './dvir-history-archive';
import { DvirHistoryGroup } from './dvir-history-group';
import { DvirHistoryLoadError } from './dvir-history-load-error';

export interface DvirHistoryViewProps {
    historyStatus: string;
    isHistoryLoading: boolean;
    syncError: string | null;
    hasRecords: boolean;
    todayRecords: DvirInspectionRecord[];
    past7DaysRecords: DvirInspectionRecord[];
    olderRecords: DvirInspectionRecord[];
    onRetry?: () => void;
    /** The unit named in the header strip. */
    currentAssetCode?: string;
}

/**
 * The inspection history (frames 34 and 72): today's shift, then the past
 * 7 days, then the 30-day archive behind a button. Empty claims are only made
 * once the server has answered.
 */
export const DvirHistoryView: React.FC<DvirHistoryViewProps> = ({
    historyStatus,
    isHistoryLoading,
    syncError,
    hasRecords,
    todayRecords,
    past7DaysRecords,
    olderRecords,
    onRetry,
    currentAssetCode,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const [showOlderArchive, setShowOlderArchive] = useState(false);
    const answered = historyStatus === 'loaded';
    const nothingRecent =
        todayRecords.length === 0 && past7DaysRecords.length === 0;

    return (
        <View style={styles.container}>
            {isHistoryLoading && !hasRecords ? (
                <SkeletonList
                    label="Loading inspection history"
                    testID="dvir-history-loading"
                />
            ) : null}
            {syncError ? (
                <Text style={styles.warning} testID="dvir-sync-warning">
                    {syncError}
                </Text>
            ) : null}
            {historyStatus === 'error' ? (
                <DvirHistoryLoadError
                    hasLocalRecords={hasRecords}
                    onRetry={onRetry}
                />
            ) : null}

            {answered && nothingRecent ? (
                <View style={styles.empty} testID="dvir-history-empty">
                    <View style={styles.emptyIcon}>
                        <Icon
                            color={theme.textSecondary}
                            name="clipboard"
                            size={40}
                        />
                    </View>
                    <Text style={styles.emptyTitle}>No inspections yet</Text>
                    <Text style={styles.emptyBody}>
                        Nothing logged today or in the past 7 days. Tap Form to
                        start an inspection.
                    </Text>
                </View>
            ) : null}

            {answered || hasRecords ? (
                <>
                    <DvirHistoryGroup
                        currentAssetCode={currentAssetCode}
                        records={todayRecords}
                        title="Today's shift"
                    />
                    <DvirHistoryGroup
                        currentAssetCode={currentAssetCode}
                        records={past7DaysRecords}
                        showDate
                        title="Past 7 days"
                    />
                </>
            ) : null}

            {olderRecords.length > 0 ? (
                <DvirHistoryArchive
                    currentAssetCode={currentAssetCode}
                    olderRecords={olderRecords}
                    setShowOlderArchive={setShowOlderArchive}
                    showOlderArchive={showOlderArchive}
                />
            ) : null}

            {answered && !nothingRecent ? (
                <Text style={styles.note}>
                    Inspections older than 7 days stay in the 30-day archive.
                </Text>
            ) : null}
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        container: {
            gap: 24,
        },
        warning: {
            color: theme.warningOrangeText,
            fontSize: 14,
        },
        empty: {
            alignItems: 'center',
            gap: 8,
            paddingHorizontal: 8,
            paddingVertical: 64,
        },
        emptyIcon: {
            alignItems: 'center',
            backgroundColor: theme.border,
            borderRadius: 40,
            height: 80,
            justifyContent: 'center',
            marginBottom: 16,
            width: 80,
        },
        emptyTitle: {
            color: theme.textPrimary,
            fontSize: 18,
            fontWeight: '700',
            textAlign: 'center',
        },
        emptyBody: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 20,
            textAlign: 'center',
        },
        note: {
            color: theme.textSecondary,
            fontSize: 14,
        },
    });
