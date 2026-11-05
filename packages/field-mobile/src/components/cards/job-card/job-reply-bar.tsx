import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../../theme';
import type { ThemeColors } from '../../../theme';
import type { DispatchJob } from '../../../types/index';
import { DeclineReasonSheet } from '../../sheets/DeclineReasonSheet';

export interface JobReplyBarProps {
    job: DispatchJob;
    onAcceptAssignment: (
        jobId: number,
        assignmentId: number,
        version: number,
    ) => void;
    onRejectAssignment: (
        jobId: number,
        assignmentId: number,
        reason: string,
        version: number,
    ) => void;
}

/**
 * The reply to the first job waiting on the operator, fixed under the list:
 * Decline asks why first; Accept is the gold action.
 */
export const JobReplyBar: React.FC<JobReplyBarProps> = ({
    job,
    onAcceptAssignment,
    onRejectAssignment,
}) => {
    const styles = useThemedStyles(createStyles);
    const [declining, setDeclining] = useState(false);
    const assignmentId = job.my_assignment?.id;

    if (!assignmentId) {
        return null;
    }

    return (
        <View style={styles.bar} testID="dispatch-reply-bar">
            <DeclineReasonSheet
                jobReference={job.reference}
                onCancel={() => setDeclining(false)}
                onConfirm={(reason) => {
                    setDeclining(false);
                    onRejectAssignment(
                        job.id,
                        assignmentId,
                        reason,
                        job.version,
                    );
                }}
                visible={declining}
            />
            <Text numberOfLines={1} style={styles.caption}>
                {`Reply to ${job.reference}`}
            </Text>
            <View style={styles.actions}>
                <Pressable
                    accessibilityLabel={`Decline assignment ${job.reference}`}
                    accessibilityRole="button"
                    onPress={() => setDeclining(true)}
                    style={({ pressed }) => [
                        styles.decline,
                        pressed && styles.pressed,
                    ]}
                    testID={`decline-assignment-btn-${job.id}`}
                >
                    <Text style={styles.declineText}>Decline</Text>
                </Pressable>
                <Pressable
                    accessibilityLabel={`Accept assignment ${job.reference}`}
                    accessibilityRole="button"
                    onPress={() =>
                        onAcceptAssignment(job.id, assignmentId, job.version)
                    }
                    style={({ pressed }) => [
                        styles.accept,
                        pressed && styles.pressed,
                    ]}
                    testID={`accept-assignment-btn-${job.id}`}
                >
                    <Text style={styles.acceptText}>Accept</Text>
                </Pressable>
            </View>
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        bar: {
            backgroundColor: theme.surface,
            borderTopColor: theme.border,
            borderTopWidth: 1,
            gap: 8,
            padding: 16,
        },
        caption: {
            color: theme.textSecondary,
            fontSize: 12,
            fontWeight: '500',
        },
        actions: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 12,
        },
        decline: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            flex: 1,
            justifyContent: 'center',
            minHeight: 48,
        },
        declineText: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        accept: {
            alignItems: 'center',
            backgroundColor: theme.brandAmber,
            borderRadius: 12,
            flex: 2,
            justifyContent: 'center',
            minHeight: 56,
        },
        acceptText: {
            color: theme.surfaceDark,
            fontSize: 16,
            fontWeight: '700',
        },
        pressed: {
            transform: [{ scale: 0.985 }],
        },
    });
