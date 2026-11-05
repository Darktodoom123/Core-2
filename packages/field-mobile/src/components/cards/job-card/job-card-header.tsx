import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, useThemedStyles } from '../../../theme';
import type { ThemeColors } from '../../../theme';
import type { DispatchJob } from '../../../types/index';
import { Icon } from '../../common/Icon';
import { jobStatusTone } from './job-status-tone';

export interface JobCardHeaderProps {
    job: DispatchJob;
    isPendingResponse: boolean;
    onSelectJob?: (jobId: number) => void;
}

export const JobCardHeader: React.FC<JobCardHeaderProps> = ({
    job,
    isPendingResponse,
    onSelectJob,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const currentStatus = job.status?.value || 'scheduled';
    // A draft is dispatch's own working state; operators see it as unconfirmed.
    const statusLabel =
        currentStatus === 'draft'
            ? 'Not confirmed yet'
            : job.status?.label || currentStatus.toUpperCase();
    const priorityValue = job.priority?.value || 'routine';
    const priorityLabel = job.priority?.label || 'ROUTINE';
    const isEmergency = priorityValue === 'emergency';
    const tone = jobStatusTone(theme, currentStatus, isPendingResponse);

    return (
        <Pressable
            accessibilityHint="Toggles or selects job"
            accessibilityLabel={`View details for ${job.reference}`}
            accessibilityRole="button"
            onPress={() => onSelectJob?.(job.id)}
            style={({ pressed }) => [
                styles.headerPressable,
                pressed && styles.headerPressed,
            ]}
        >
            <View style={styles.leading}>
                <Icon color={theme.textPrimary} name={tone.icon} size={20} />
            </View>
            <View style={styles.textColumn}>
                <Text style={styles.jobTitle}>{job.title}</Text>
                <Text style={styles.meta}>
                    <Text style={styles.refText}>{job.reference}</Text>
                    {job.client ? (
                        <>
                            {' · '}
                            <Text>{job.client}</Text>
                        </>
                    ) : null}
                </Text>
                <View style={styles.chipRow}>
                    <View
                        style={[
                            styles.statusBadge,
                            {
                                backgroundColor: tone.background,
                                borderColor: tone.border,
                            },
                        ]}
                        testID={`job-status-badge-${job.id}`}
                    >
                        <Icon color={tone.text} name={tone.icon} size={14} />
                        <Text style={[styles.statusText, { color: tone.text }]}>
                            {isPendingResponse ? 'Needs reply' : statusLabel}
                        </Text>
                    </View>
                    {priorityValue !== 'routine' ? (
                        <View
                            style={[
                                styles.priorityPill,
                                isEmergency
                                    ? styles.priorityEmergency
                                    : styles.priorityHigh,
                            ]}
                            testID={`job-priority-${job.id}`}
                        >
                            <Text
                                style={[
                                    styles.priorityText,
                                    isEmergency
                                        ? styles.priorityEmergencyText
                                        : styles.priorityHighText,
                                ]}
                            >
                                {priorityLabel}
                            </Text>
                        </View>
                    ) : null}
                </View>
            </View>
            {/* Frame 19: the arrow says the card opens the job. */}
            <View style={styles.trailing}>
                <Icon color={theme.textPrimary} name="forward" size={20} />
            </View>
        </Pressable>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        // Leading icon, then title, "reference · client" and the status chip.
        headerPressable: {
            alignItems: 'flex-start',
            flexDirection: 'row',
            gap: 16,
        },
        headerPressed: {
            opacity: 0.85,
        },
        leading: {
            alignItems: 'center',
            backgroundColor: theme.canvas,
            borderRadius: 20,
            height: 40,
            justifyContent: 'center',
            width: 40,
        },
        textColumn: {
            flex: 1,
            gap: 4,
        },
        trailing: {
            alignSelf: 'center',
        },
        jobTitle: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
            lineHeight: 21,
        },
        meta: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 19,
        },
        refText: {
            fontVariant: ['tabular-nums'],
        },
        chipRow: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 8,
            marginTop: 4,
        },
        statusBadge: {
            alignItems: 'center',
            borderRadius: 999,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 6,
            height: 28,
            paddingHorizontal: 10,
        },
        statusText: {
            fontSize: 12,
            fontWeight: '700',
        },
        priorityPill: {
            alignItems: 'center',
            borderRadius: 999,
            height: 28,
            justifyContent: 'center',
            paddingHorizontal: 10,
        },
        priorityHigh: {
            backgroundColor: theme.warningOrangeLight,
        },
        priorityEmergency: {
            backgroundColor: theme.hazardRedLight,
        },
        priorityText: {
            fontSize: 12,
            fontWeight: '700',
        },
        priorityHighText: {
            color: theme.warningOrangeText,
        },
        priorityEmergencyText: {
            color: theme.hazardRedText,
        },
    });
