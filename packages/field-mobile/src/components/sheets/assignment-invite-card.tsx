import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import type { DispatchJob } from '../../types/index';
import { Icon } from '../common/Icon';

export interface AssignmentInviteCardProps {
    job: DispatchJob;
    onAccept?: (jobId: number) => void;
    onDecline?: (jobId: number) => void;
}

/**
 * A new assignment waiting for the operator's answer: the job, where it is,
 * what each answer does, then Decline and a gold Accept.
 */
export const AssignmentInviteCard: React.FC<AssignmentInviteCardProps> = ({
    job,
    onAccept,
    onDecline,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const where = job.site ? `${job.reference} · ${job.site}` : job.reference;

    return (
        <View style={styles.surface} testID={`notification-invite-${job.id}`}>
            <View style={styles.row}>
                <View style={styles.iconCircle}>
                    <Icon
                        color={theme.textPrimary}
                        name="file-text"
                        size={24}
                    />
                </View>
                <View style={styles.copy}>
                    <Text style={styles.title}>{job.title}</Text>
                    <Text style={styles.meta}>{where}</Text>
                </View>
            </View>
            <Text style={styles.explain}>
                Accept to add this job to your schedule. If you decline,
                dispatch asks why and reassigns it.
            </Text>
            <View style={styles.actions}>
                {onDecline ? (
                    <Pressable
                        accessibilityLabel={`Decline assignment ${job.reference}`}
                        accessibilityRole="button"
                        onPress={() => onDecline(job.id)}
                        style={({ pressed }) => [
                            styles.decline,
                            pressed && styles.pressed,
                        ]}
                        testID={`notification-decline-job-${job.id}`}
                    >
                        <Text style={styles.declineText}>Decline</Text>
                    </Pressable>
                ) : null}
                {onAccept ? (
                    <Pressable
                        accessibilityLabel={`Accept dispatch ${job.reference}`}
                        accessibilityRole="button"
                        onPress={() => onAccept(job.id)}
                        style={({ pressed }) => [
                            styles.accept,
                            pressed && styles.pressed,
                        ]}
                        testID={`notification-accept-job-${job.id}`}
                    >
                        <Text style={styles.acceptText}>Accept</Text>
                    </Pressable>
                ) : null}
            </View>
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        surface: {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: 12,
            borderWidth: 1,
            gap: 12,
            padding: 16,
        },
        row: {
            alignItems: 'flex-start',
            flexDirection: 'row',
            gap: 16,
        },
        iconCircle: {
            alignItems: 'center',
            backgroundColor: theme.borderSubtle,
            borderRadius: 20,
            height: 40,
            justifyContent: 'center',
            width: 40,
        },
        copy: {
            flex: 1,
            gap: 2,
        },
        title: {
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
        explain: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 19,
        },
        actions: {
            flexDirection: 'row',
            gap: 8,
        },
        decline: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            flex: 1,
            justifyContent: 'center',
            minHeight: 52,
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
            minHeight: 52,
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
