import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme, useThemedStyles } from '../../../theme';
import type { ThemeColors } from '../../../theme';
import type { DispatchJob } from '../../../types/index';
import { Icon } from '../../common/Icon';
import { ListRow } from '../../common/list-row';

const dateTime = (iso: string) =>
    new Date(iso).toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
    });

const dateOnly = (iso: string) =>
    new Date(iso).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
    });

/**
 * When the job finished, as the server recorded it. Without a recorded finish
 * time the row says when it was scheduled, labelled as such.
 */
export function jobHistoryTimeLabel(job: DispatchJob): string | null {
    if (job.status?.value === 'completed' && job.completed_at) {
        return dateTime(job.completed_at);
    }

    if (job.status?.value === 'cancelled' && job.cancelled_at) {
        return dateTime(job.cancelled_at);
    }

    return job.scheduled_start
        ? `Scheduled ${dateOnly(job.scheduled_start)}`
        : null;
}

export interface JobHistoryStatusChipProps {
    job: DispatchJob;
}

/** Completed in the success family, Cancelled neutral; never gold. */
export const JobHistoryStatusChip: React.FC<JobHistoryStatusChipProps> = ({
    job,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const isCompleted = job.status?.value === 'completed';

    return (
        <View
            style={[
                styles.chip,
                isCompleted ? styles.chipDone : styles.chipNeutral,
            ]}
            testID={`job-history-status-${job.id}`}
        >
            <Icon
                color={
                    isCompleted ? theme.successEmeraldText : theme.textSecondary
                }
                name={isCompleted ? 'check' : 'close'}
                size={14}
            />
            <Text
                style={[
                    styles.chipText,
                    isCompleted ? styles.chipTextDone : styles.chipTextNeutral,
                ]}
            >
                {isCompleted ? 'Completed' : 'Cancelled'}
            </Text>
        </View>
    );
};

export interface JobHistoryCardProps {
    job: DispatchJob;
    /** Opens the job's record; the row itself never changes the job. */
    onPress: () => void;
}

/** A finished job in the History list: read-only, with no job actions. */
export const JobHistoryCard: React.FC<JobHistoryCardProps> = ({
    job,
    onPress,
}) => {
    const styles = useThemedStyles(createStyles);
    const isCompleted = job.status?.value === 'completed';
    const reference = job.reference || `Job #${job.id}`;
    const time = jobHistoryTimeLabel(job);

    return (
        <ListRow
            accessibilityHint="Opens what happened on this job"
            icon={isCompleted ? 'check' : 'close'}
            onPress={onPress}
            subtitle={time ? `${reference} · ${time}` : reference}
            testID={`job-history-card-${job.id}`}
            title={job.title || reference}
        >
            <View style={styles.chipRow}>
                <JobHistoryStatusChip job={job} />
            </View>
        </ListRow>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        chipRow: {
            flexDirection: 'row',
            marginTop: 4,
        },
        chip: {
            alignItems: 'center',
            borderRadius: 999,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 6,
            minHeight: 28,
            paddingHorizontal: 10,
        },
        chipDone: {
            backgroundColor: theme.successEmeraldLight,
            borderColor: theme.successEmerald,
        },
        chipNeutral: {
            backgroundColor: theme.surfaceHighlight,
            borderColor: theme.borderStrong,
        },
        chipText: {
            fontSize: 12,
            fontWeight: '700',
        },
        chipTextDone: {
            color: theme.successEmeraldText,
        },
        chipTextNeutral: {
            color: theme.textSecondary,
        },
    });
