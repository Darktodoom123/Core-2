import React from 'react';
import {
    ActivityIndicator,
    Pressable,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import type { OutboxProjection } from '../../../services/outboxProjection';
import { useTheme, useThemedStyles } from '../../../theme';
import type { ThemeColors } from '../../../theme';

export type OutboxFilterTab = 'all' | 'attention' | 'waiting' | 'completed';

export interface OutboxSummaryProps {
    projection: OutboxProjection;
    isOnline: boolean | null;
    onSyncNow?: () => void;
}

/**
 * Connection, one plain sentence of guidance, and the one main action. The
 * card is neutral unless something needs the operator: orange when it can be
 * retried or reviewed, red when the server turned an action down.
 */
export const OutboxSummary: React.FC<OutboxSummaryProps> = ({
    projection,
    isOnline,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const dot =
        isOnline === true
            ? theme.successEmerald
            : isOnline === false
              ? theme.warningOrange
              : theme.textSecondary;

    return (
        <View style={styles.card} testID="outbox-overview-card">
            <View style={styles.row}>
                <View style={[styles.dot, { backgroundColor: dot }]} />
                <Text style={styles.connection}>
                    {isOnline === true
                        ? 'Connected'
                        : isOnline === false
                          ? 'Offline — actions stay on this phone'
                          : 'Checking connection'}
                </Text>
                {projection.isProcessing ? (
                    <View style={styles.row}>
                        <ActivityIndicator
                            color={theme.actionCobalt}
                            size="small"
                        />
                        <Text style={styles.syncing}>Sending…</Text>
                    </View>
                ) : null}
            </View>

            <Text style={styles.guidance} testID="outbox-sheet-guidance">
                {projection.syncGuidance}
            </Text>
        </View>
    );
};

export interface OutboxSyncButtonProps {
    projection: OutboxProjection;
    isOnline: boolean | null;
    onSyncNow?: () => void;
}

/** The sheet's one main action, pinned under the list. */
export const OutboxSyncButton: React.FC<OutboxSyncButtonProps> = ({
    projection,
    isOnline,
    onSyncNow,
}) => {
    const styles = useThemedStyles(createStyles);
    const canRetry =
        projection.counts.attention > 0 &&
        projection.sections.attention.some((i) => i.retryable);

    if (
        !onSyncNow ||
        isOnline !== true ||
        !(projection.canSyncNow || projection.isProcessing)
    ) {
        return null;
    }

    return (
        <Pressable
            accessibilityHint="Sends waiting actions and retries the ones that can be retried"
            accessibilityLabel="Sync outbox now"
            accessibilityRole="button"
            accessibilityState={{ busy: projection.isProcessing }}
            disabled={projection.isProcessing}
            onPress={onSyncNow}
            style={({ pressed }) => [
                styles.syncButton,
                projection.isProcessing && styles.busy,
                pressed && styles.pressed,
            ]}
            testID="sheet-sync-now-btn"
        >
            <Text style={styles.syncText}>
                {projection.isProcessing
                    ? 'Sending…'
                    : canRetry
                      ? 'Retry and sync'
                      : `Sync now (${projection.counts.waiting})`}
            </Text>
        </Pressable>
    );
};

export interface OutboxFilterTabsProps {
    projection: OutboxProjection;
    active: OutboxFilterTab;
    onChange: (tab: OutboxFilterTab) => void;
}

export const OutboxFilterTabs: React.FC<OutboxFilterTabsProps> = ({
    projection,
    active,
    onChange,
}) => {
    const styles = useThemedStyles(createStyles);
    const { counts } = projection;
    const tabs: Array<{ key: OutboxFilterTab; label: string; count: number }> =
        [
            {
                key: 'all',
                label: 'All',
                count: counts.totalActive + counts.completed,
            },
            { key: 'attention', label: 'Attention', count: counts.attention },
            {
                key: 'waiting',
                label: 'Waiting',
                count: counts.waiting + counts.submitting,
            },
            { key: 'completed', label: 'Synced', count: counts.completed },
        ];

    return (
        <View style={styles.tabs}>
            {tabs.map((tab) => {
                const selected = active === tab.key;

                return (
                    <Pressable
                        accessibilityLabel={`${tab.label}: ${tab.count}`}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        key={tab.key}
                        onPress={() => onChange(tab.key)}
                        style={[styles.tab, selected && styles.tabSelected]}
                        testID={`outbox-filter-${tab.key}`}
                    >
                        <Text
                            numberOfLines={1}
                            style={[
                                styles.tabText,
                                selected && styles.tabTextSelected,
                            ]}
                        >
                            {tab.count > 0
                                ? `${tab.label} ${tab.count}`
                                : tab.label}
                        </Text>
                    </Pressable>
                );
            })}
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        // Connection and one line of guidance, flat under the title.
        card: {
            backgroundColor: theme.surface,
            gap: 4,
            marginBottom: 12,
        },
        row: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 8,
        },
        dot: {
            borderRadius: 5,
            height: 10,
            width: 10,
        },
        connection: {
            color: theme.textPrimary,
            flex: 1,
            fontSize: 14,
            fontWeight: '700',
        },
        syncing: {
            color: theme.textPrimary,
            fontSize: 13,
            fontWeight: '500',
        },
        guidance: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 20,
        },
        syncButton: {
            alignItems: 'center',
            backgroundColor: theme.brandAmber,
            borderBottomColor: theme.brandAmberLip,
            borderBottomWidth: 3,
            borderRadius: 12,
            flexDirection: 'row',
            gap: 8,
            justifyContent: 'center',
            minHeight: 56,
        },
        syncText: {
            color: theme.surfaceDark,
            fontSize: 16,
            fontWeight: '700',
        },
        busy: {
            opacity: 0.6,
        },
        pressed: {
            opacity: 0.85,
        },
        tabs: {
            borderBottomColor: theme.border,
            borderBottomWidth: 1,
            flexDirection: 'row',
            marginBottom: 12,
        },
        tab: {
            alignItems: 'center',
            borderBottomColor: 'transparent',
            borderBottomWidth: 3,
            flex: 1,
            justifyContent: 'center',
            minHeight: 48,
            paddingHorizontal: 4,
        },
        // Selected filter: an ink underline, like the Dispatch tabs.
        tabSelected: {
            borderBottomColor: theme.textPrimary,
        },
        tabText: {
            color: theme.textSecondary,
            fontSize: 14,
            fontWeight: '500',
        },
        tabTextSelected: {
            color: theme.textPrimary,
            fontWeight: '700',
        },
    });
