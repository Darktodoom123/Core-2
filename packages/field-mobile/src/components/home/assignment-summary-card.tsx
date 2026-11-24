import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { splitIntakeJobs } from '../../screens/dispatch/intake-tabs';
import type { IntakeJobs } from '../../screens/dispatch/intake-tabs';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import type { DispatchJob } from '../../types/index';
import { Icon } from '../common/Icon';
import { SkeletonList } from '../common/skeleton-list';

export interface AssignmentSummaryCardProps {
    jobs: DispatchJob[];
    isLoading: boolean;
    onViewOrders: () => void;
    onOpenJob: (job: DispatchJob) => void;
}

/** Counts the same way as the Dispatch tabs, so the two always agree. */
export function summaryLine({
    pending,
    scheduled,
    active,
}: IntakeJobs): string {
    const parts = [`${active.length} active`];

    if (scheduled.length > 0) {
        parts.push(`${scheduled.length} scheduled`);
    }

    if (pending.length > 0) {
        parts.push(
            `${pending.length} response${pending.length === 1 ? '' : 's'} needed`,
        );
    }

    return parts.join(' · ');
}

/**
 * Home's glanceable view of current work: the active job and any responses
 * needed. The full list and its empty state live in Dispatch.
 */
export const AssignmentSummaryCard: React.FC<AssignmentSummaryCardProps> = ({
    jobs,
    isLoading,
    onViewOrders,
    onOpenJob,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const intake = splitIntakeJobs(jobs);
    // Work under way first, then the next scheduled job, then a reply.
    const firstJob =
        intake.active[0] ?? intake.scheduled[0] ?? intake.pending[0];
    const liveCount =
        intake.active.length + intake.scheduled.length + intake.pending.length;

    // With no work there is nothing to summarise: the home NoUnitCard says so,
    // and Dispatch owns the full empty state. Only loading and real work show.
    if (!isLoading && liveCount === 0) {
        return null;
    }

    const renderBody = () => {
        if (isLoading && liveCount === 0) {
            return (
                <SkeletonList
                    label="Loading assignments"
                    rows={1}
                    testID="assignments-loading"
                />
            );
        }

        return firstJob ? (
            <Pressable
                accessibilityLabel={`Open dispatch assignment ${firstJob.reference || firstJob.id}`}
                accessibilityRole="button"
                onPress={() => onOpenJob(firstJob)}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                testID="home-active-job-pill"
            >
                <View style={styles.iconCircle}>
                    <Icon
                        color={theme.textPrimary}
                        name="clipboard"
                        size={20}
                    />
                </View>
                <View style={styles.jobText}>
                    <Text numberOfLines={2} style={styles.jobTitle}>
                        {firstJob.title || 'Dispatch assignment'}
                    </Text>
                    <Text style={styles.meta}>
                        <Text>
                            {firstJob.reference || `Job #${firstJob.id}`}
                        </Text>
                        {' · '}
                        <Text>{summaryLine(intake)}</Text>
                    </Text>
                </View>
                <Icon
                    color={theme.textSecondary}
                    name="chevron-right"
                    size={20}
                />
            </Pressable>
        ) : null;
    };

    return (
        <View style={styles.section} testID="home-assignments-section">
            <View style={styles.headerRow}>
                <Text accessibilityRole="header" style={styles.heading}>
                    Your assignments
                </Text>
                {liveCount > 0 ? (
                    <Pressable
                        accessibilityLabel="View dispatch orders"
                        accessibilityRole="button"
                        hitSlop={{ top: 12, bottom: 12, left: 12, right: 8 }}
                        onPress={onViewOrders}
                        style={({ pressed }) => [
                            styles.viewOrders,
                            pressed && styles.pressed,
                        ]}
                        testID="home-view-orders-btn"
                    >
                        <Text style={styles.viewOrdersText}>
                            View orders ({liveCount})
                        </Text>
                        <Icon
                            color={theme.textSecondary}
                            name="chevron-right"
                            size={14}
                        />
                    </Pressable>
                ) : null}
            </View>
            <View style={styles.surface} testID="home-assignment-summary-card">
                {renderBody()}
            </View>
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        section: {
            marginBottom: 16,
        },
        headerRow: {
            alignItems: 'center',
            flexDirection: 'row',
            justifyContent: 'space-between',
            marginBottom: 6,
            minHeight: 22,
        },
        // Same heading as the other Home sections.
        heading: {
            color: theme.textSecondary,
            fontSize: 14,
            fontWeight: '700',
        },
        surface: {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: 16,
            borderWidth: 1,
            elevation: 1,
            overflow: 'hidden',
            shadowColor: theme.surfaceShadow,
            shadowOffset: { width: 0, height: 1 },
            shadowOpacity: 0.06,
            shadowRadius: 3,
        },
        row: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 12,
            minHeight: 72,
            paddingHorizontal: 16,
            paddingVertical: 10,
        },
        iconCircle: {
            alignItems: 'center',
            backgroundColor: theme.canvas,
            borderRadius: 20,
            height: 40,
            justifyContent: 'center',
            width: 40,
        },
        jobText: {
            flex: 1,
            gap: 3,
        },
        jobTitle: {
            color: theme.textPrimary,
            fontSize: 15,
            fontWeight: '600',
        },
        meta: {
            color: theme.textSecondary,
            fontSize: 13,
        },
        viewOrders: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 2,
            minHeight: 24,
        },
        viewOrdersText: {
            color: theme.textPrimary,
            fontSize: 13,
            fontWeight: '600',
        },
        pressed: {
            opacity: 0.8,
        },
    });
