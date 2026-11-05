import React, { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import type {
    DispatchJob,
    DispatchStatus,
    OutboxCommand,
} from '../../types/index';
import { CommandConflictBanner } from '../panels/CommandConflictBanner';
import { DigitalSignatureModal } from '../signature/DigitalSignatureModal';
import type { DigitalSignatureData } from '../signature/DigitalSignatureModal';
import {
    JobCardProgressActions,
    JobCardResponseActions,
} from './job-card/job-card-actions';
import { JobCardDetails } from './job-card/job-card-details';
import { JobCardHeader } from './job-card/job-card-header';
import { JobProgressStepper } from './job-card/job-progress-stepper';

export { HoldToConfirmTransitButton } from './job-card/hold-to-confirm-button';
export type { HoldToConfirmTransitButtonProps } from './job-card/hold-to-confirm-button';

export interface JobListItemCardProps {
    job: DispatchJob;
    conflictedCommands?: OutboxCommand[];
    queuedDelayCommand?: OutboxCommand;
    hideAssignmentActions?: boolean;
    onAcceptServerState?: (commandId: string) => void;
    onRetryNewVersion?: (commandId: string, newVersion: number) => void;
    onSelectJob?: (jobId: number) => void;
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
    onTransitionStatus?: (
        jobId: number,
        nextStatus: DispatchStatus,
        version: number,
        signatureData?: DigitalSignatureData,
    ) => void;
    onReportDelay?: (job: DispatchJob) => void;
    /** The screen's bottom bar shows this job's next step instead. */
    hidePrimaryAction?: boolean;
}

export const JobListItemCard: React.FC<JobListItemCardProps> = ({
    job,
    conflictedCommands,
    queuedDelayCommand,
    hideAssignmentActions = false,
    onAcceptServerState,
    onRetryNewVersion,
    onSelectJob,
    onAcceptAssignment,
    onRejectAssignment,
    onTransitionStatus,
    onReportDelay,
    hidePrimaryAction = false,
}) => {
    const styles = useThemedStyles(createStyles);
    const [showCompletionSignature, setShowCompletionSignature] =
        useState(false);
    const isPendingResponse = job.my_assignment?.response_status === 'pending';

    return (
        <Pressable
            accessibilityLabel={`Dispatch assignment ${job.reference}, ${job.title}`}
            accessibilityRole="button"
            onPress={() => onSelectJob?.(job.id)}
            style={styles.cardRoot}
            testID={`job-card-${job.id}`}
        >
            {conflictedCommands &&
            conflictedCommands.length > 0 &&
            onAcceptServerState &&
            onRetryNewVersion ? (
                <CommandConflictBanner
                    conflictedCommands={conflictedCommands}
                    onAcceptServerState={onAcceptServerState}
                    onRetryNewVersion={onRetryNewVersion}
                />
            ) : null}

            <JobCardHeader
                isPendingResponse={isPendingResponse}
                job={job}
                onSelectJob={onSelectJob}
            />

            {isPendingResponse ? null : (
                <JobProgressStepper
                    jobId={job.id}
                    status={job.status?.value ?? 'scheduled'}
                />
            )}

            <JobCardDetails job={job} />

            {/* A job waiting for a reply offers only the reply; when the
                screen shows it elsewhere, the card offers nothing. */}
            {isPendingResponse ? (
                hideAssignmentActions ? (
                    <Text
                        style={styles.replyNote}
                        testID={`job-reply-note-${job.id}`}
                    >
                        Accept to add this job to your schedule. If you decline,
                        tell dispatch why so they can reassign it.
                    </Text>
                ) : (
                    <JobCardResponseActions
                        job={job}
                        onAcceptAssignment={onAcceptAssignment}
                        onRejectAssignment={onRejectAssignment}
                    />
                )
            ) : (
                <JobCardProgressActions
                    job={job}
                    onReportDelay={onReportDelay}
                    onRequestCompletion={() => setShowCompletionSignature(true)}
                    onTransitionStatus={onTransitionStatus}
                    queuedDelayCommand={queuedDelayCommand}
                    showPrimary={!hidePrimaryAction}
                />
            )}

            {showCompletionSignature ? (
                <DigitalSignatureModal
                    clientName={job.client}
                    jobReference={job.reference}
                    onClose={() => setShowCompletionSignature(false)}
                    allowNoClient
                    requireWorkSummary
                    onConfirmSignature={(sigData) => {
                        setShowCompletionSignature(false);
                        onTransitionStatus?.(
                            job.id,
                            'completed',
                            job.version,
                            sigData,
                        );
                    }}
                    visible={showCompletionSignature}
                />
            ) : null}
        </Pressable>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        // Resting card: border only, no shadow.
        cardRoot: {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: 16,
            borderWidth: 1,
            marginBottom: 14,
            overflow: 'hidden',
            padding: 16,
        },
        replyNote: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 19,
            marginTop: 12,
        },
    });
