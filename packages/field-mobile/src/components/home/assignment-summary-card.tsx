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
            <Text accessibilityRole="header" style={styles.heading}>
                Your assignments
            </Text>
            <View style={styles.surface} testID="home-assignment-summary-card">
                {renderBody()}
                {liveCount > 0 ? (
                    <Pressable
                        accessibilityLabel="View dispatch orders"
                        accessibilityRole="button"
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
                    </Pressable>
                ) : null}
            </View>
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        section: {
            marginBottom: 24,
        },
        // Same heading as the other Home sections.
        heading: {
            color: theme.textSecondary,
            fontSize: 14,
            fontWeight: '700',
            marginBottom: 8,
        },
        // Resting card: border only, no shadow.
        surface: {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: 16,
            borderWidth: 1,
            overflow: 'hidden',
        },
        row: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 12,
            minHeight: 72,
            paddingHorizontal: 16,
            paddingVertical: 12,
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
            gap: 4,
        },
        jobTitle: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        meta: {
            color: theme.textSecondary,
            fontSize: 14,
        },
        viewOrders: {
            alignItems: 'center',
            borderTopColor: theme.border,
            borderTopWidth: 1,
            justifyContent: 'center',
            minHeight: 48,
        },
        viewOrdersText: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        pressed: {
            opacity: 0.8,
        },
    });
