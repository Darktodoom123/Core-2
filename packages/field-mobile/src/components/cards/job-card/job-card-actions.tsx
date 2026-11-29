import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, useThemedStyles } from '../../../theme';
import type { ThemeColors } from '../../../theme';
import type {
    DispatchJob,
    DispatchStatus,
    OutboxCommand,
} from '../../../types/index';
import { Icon } from '../../common/Icon';
import { DeclineReasonSheet } from '../../sheets/DeclineReasonSheet';
import { JobCardDelayBanner } from './job-card-delay-banner';
import { JobDirectionsButton } from './job-directions-button';
import { hasPrimaryAction, JobPrimaryAction } from './job-primary-action';

export interface JobCardResponseActionsProps {
    job: DispatchJob;
    onAcceptAssignment?: (
        jobId: number,
        assignmentId: number,
        version: number,
    ) => void;
    onRejectAssignment?: (
        jobId: number,
        assignmentId: number,
        reason: string,
        version: number,
    ) => void;
}

/** Accept / decline for a job still awaiting the operator's response. */
export const JobCardResponseActions: React.FC<JobCardResponseActionsProps> = ({
    job,
    onAcceptAssignment,
    onRejectAssignment,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const assignmentId = job.my_assignment?.id;
    const [declining, setDeclining] = useState(false);

    return (
        <View style={styles.pendingActionBlock}>
            <DeclineReasonSheet
                jobReference={job.reference}
                onCancel={() => setDeclining(false)}
                onConfirm={(reason) => {
                    setDeclining(false);

                    if (assignmentId) {
                        onRejectAssignment?.(
                            job.id,
                            assignmentId,
                            reason,
                            job.version,
                        );
                    }
                }}
                visible={declining}
            />
            <View
                style={styles.pendingBanner}
                testID={`job-pending-banner-${job.id}`}
            >
                <Icon
                    color={theme.warningOrangeText}
                    name="alert-circle"
                    size={15}
                />
                <Text style={styles.pendingBannerText}>
                    Operator assignment requires confirmation
                </Text>
            </View>
            <View style={styles.twoButtonRow}>
                <Pressable
                    accessibilityLabel={`Accept assignment ${job.reference}`}
                    accessibilityRole="button"
                    onPress={() => {
                        if (assignmentId) {
                            onAcceptAssignment?.(
                                job.id,
                                assignmentId,
                                job.version,
                            );
                        }
                    }}
                    style={({ pressed }) => [
                        styles.btnAccept,
                        pressed && styles.btnPressed,
                    ]}
                    testID={`accept-assignment-btn-${job.id}`}
                >
                    <Icon color={theme.surfaceDark} name="check" size={16} />
                    <Text style={styles.btnAcceptText}>Accept</Text>
                </Pressable>

                <Pressable
                    accessibilityLabel={`Decline assignment ${job.reference}`}
                    accessibilityRole="button"
                    onPress={() => {
                        if (assignmentId) {
                            setDeclining(true);
                        }
                    }}
                    style={({ pressed }) => [
                        styles.btnDecline,
                        pressed && styles.btnPressed,
                    ]}
                    testID={`decline-assignment-btn-${job.id}`}
                >
                    <Icon color={theme.hazardRedText} name="close" size={16} />
                    <Text style={styles.btnDeclineText}>Decline</Text>
                </Pressable>
            </View>
        </View>
    );
};

export interface JobCardProgressActionsProps {
    job: DispatchJob;
    queuedDelayCommand?: OutboxCommand;
    onTransitionStatus?: (
        jobId: number,
        nextStatus: DispatchStatus,
        version: number,
    ) => void;
    onRequestCompletion: () => void;
    onReportDelay?: (job: DispatchJob) => void;
    /** False when the screen shows this job's action in its bottom bar. */
    showPrimary?: boolean;
}

const HEADING_TO_SITE: DispatchStatus[] = [
    'accepted',
    'dispatched',
    'en_route',
];

/**
 * The card's one gold primary action for the next lifecycle step, then any
 * delay state and the secondary Report Delay action.
 */
export const JobCardProgressActions: React.FC<JobCardProgressActionsProps> = ({
    job,
    queuedDelayCommand,
    onTransitionStatus,
    onRequestCompletion,
    onReportDelay,
    showPrimary = true,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const status = job.status?.value || 'scheduled';
    const step = showPrimary ? (
        <JobPrimaryAction
            job={job}
            onRequestCompletion={onRequestCompletion}
            onTransitionStatus={onTransitionStatus}
        />
    ) : null;

    return (
        <View style={styles.nonPendingActionsContainer}>
            {step && hasPrimaryAction(job) ? (
                <View style={styles.progressionActionRow}>{step}</View>
            ) : null}

            <JobCardDelayBanner
                job={job}
                queuedDelayCommand={queuedDelayCommand}
            />

            {HEADING_TO_SITE.includes(status) || onReportDelay ? (
                <View
                    style={styles.secondaryRow}
                    testID={`job-secondary-actions-${job.id}`}
                >
                    {HEADING_TO_SITE.includes(status) ? (
                        <JobDirectionsButton job={job} />
                    ) : null}
                    {onReportDelay ? (
                        <Pressable
                            accessibilityLabel={`Report delay for ${job.reference}`}
                            accessibilityRole="button"
                            onPress={() => onReportDelay(job)}
                            style={({ pressed }) => [
                                styles.btnReportDelay,
                                pressed && styles.btnPressed,
                            ]}
                            testID={`report-delay-btn-${job.id}`}
                        >
                            <Icon
                                color={theme.textPrimary}
                                name="clock"
                                size={18}
                            />
                            <Text style={styles.btnReportDelayText}>
                                Report delay
                            </Text>
                        </Pressable>
                    ) : null}
                </View>
            ) : null}
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        pendingActionBlock: {
            gap: 8,
            marginTop: 2,
        },
        pendingBanner: {
            alignItems: 'center',
            backgroundColor: theme.warningOrangeLight,
            borderColor: theme.warningOrange,
            borderRadius: 10,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 6,
            paddingHorizontal: 10,
            paddingVertical: 8,
        },
        pendingBannerText: {
            color: theme.warningOrangeText,
            flexShrink: 1,
            fontSize: 13,
            fontWeight: '500',
        },
        twoButtonRow: {
            flexDirection: 'row',
            gap: 10,
        },
        btnAccept: {
            alignItems: 'center',
            backgroundColor: theme.brandAmber,
            borderRadius: 12,
            flex: 1,
            flexDirection: 'row',
            gap: 6,
            justifyContent: 'center',
            minHeight: 52,
            paddingHorizontal: 12,
        },
        btnAcceptText: {
            color: theme.surfaceDark,
            fontSize: 15,
            fontWeight: '700',
        },
        btnDecline: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.hazardRed,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 6,
            justifyContent: 'center',
            minHeight: 52,
            paddingHorizontal: 16,
        },
        btnDeclineText: {
            color: theme.hazardRedText,
            fontSize: 15,
            fontWeight: '700',
        },
        btnPressed: {
            transform: [{ scale: 0.985 }],
        },
        nonPendingActionsContainer: {
            gap: 8,
            marginTop: 10,
        },
        progressionActionRow: {
            marginBottom: 4,
        },
        // Under a divider, the secondary actions sit side by side as text.
        secondaryRow: {
            borderTopColor: theme.border,
            borderTopWidth: 1,
            flexDirection: 'row',
            flexWrap: 'wrap',
            marginTop: 4,
            paddingTop: 4,
        },
        btnReportDelay: {
            alignItems: 'center',
            borderRadius: 12,
            flexDirection: 'row',
            gap: 8,
            minHeight: 48,
            paddingHorizontal: 12,
        },
        btnReportDelayText: {
            color: theme.textPrimary,
            fontSize: 14,
            fontWeight: '700',
        },
    });
