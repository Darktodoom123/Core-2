import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../../theme';
import type { ThemeColors } from '../../../theme';
import type { DispatchJob } from '../../../types/index';
import { JobPrimaryAction, primaryActionCaption } from './job-primary-action';
import type { TransitionStatusHandler } from './job-primary-action';

export interface JobActionBarProps {
    job: DispatchJob;
    onTransitionStatus?: TransitionStatusHandler;
    onRequestCompletion: () => void;
}

/**
 * The featured job's next step, fixed under the Dispatch list so it stays in
 * reach while the operator scrolls the job's details.
 */
export const JobActionBar: React.FC<JobActionBarProps> = ({
    job,
    onTransitionStatus,
    onRequestCompletion,
}) => {
    const styles = useThemedStyles(createStyles);

    return (
        <View style={styles.bar} testID="dispatch-action-bar">
            <Text numberOfLines={1} style={styles.caption}>
                {primaryActionCaption(job)}
            </Text>
            <JobPrimaryAction
                job={job}
                onRequestCompletion={onRequestCompletion}
                onTransitionStatus={onTransitionStatus}
            />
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
            paddingBottom: 16,
            paddingHorizontal: 16,
            paddingTop: 16,
        },
        caption: {
            color: theme.textSecondary,
            fontSize: 12,
            fontWeight: '500',
        },
    });
