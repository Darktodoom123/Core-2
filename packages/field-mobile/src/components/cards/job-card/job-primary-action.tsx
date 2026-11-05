import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useTheme, useThemedStyles } from '../../../theme';
import type { ThemeColors } from '../../../theme';
import type { DispatchJob, DispatchStatus } from '../../../types/index';
import { Icon } from '../../common/Icon';
import type { IconName } from '../../common/Icon';
import { HoldToConfirmTransitButton } from './hold-to-confirm-button';

export type TransitionStatusHandler = (
    jobId: number,
    nextStatus: DispatchStatus,
    version: number,
) => void;

interface HoldStep {
    next: DispatchStatus;
    label: string;
    icon: IconName;
    testID: string;
    progressTestID: string;
    a11y: string;
}

function holdStepFor(job: DispatchJob): HoldStep | null {
    const status = job.status?.value || 'scheduled';

    if (status === 'accepted' || status === 'dispatched') {
        return {
            next: 'en_route',
            label: 'Start transit',
            icon: 'route',
            testID: `action-en-route-btn-${job.id}`,
            progressTestID: `transit-hold-progress-${job.id}`,
            a11y: `Start transit for ${job.reference}`,
        };
    }

    if (status === 'en_route') {
        return {
            next: 'arrived',
            label: 'Arrived on site',
            icon: 'pin',
            testID: `action-arrive-btn-${job.id}`,
            progressTestID: `arrive-hold-progress-${job.id}`,
            a11y: `Arrived on site for ${job.reference}`,
        };
    }

    return null;
}

/** Whether a job has a next lifecycle step this operator can take. */
export function hasPrimaryAction(job: DispatchJob): boolean {
    const status = job.status?.value || 'scheduled';

    return (
        job.capabilities?.can_update_status !== false &&
        job.my_assignment?.response_status !== 'pending' &&
        (holdStepFor(job) !== null ||
            status === 'arrived' ||
            status === 'working')
    );
}

/** The action bar's caption above its button (Penpot frames 20, 87, 21, 64). */
export function primaryActionCaption(job: DispatchJob): string {
    switch (job.status?.value) {
        case 'arrived':
            return `${job.reference} · you are on site`;
        case 'working':
            return `${job.reference} · next: work summary and client sign-off`;
        default:
            // Start transit and Arrived on site are both held to confirm.
            return `${job.reference} · press and hold to confirm`;
    }
}

export interface JobPrimaryActionProps {
    job: DispatchJob;
    onTransitionStatus?: TransitionStatusHandler;
    onRequestCompletion: () => void;
}

/**
 * The job's one gold action for its next lifecycle step: hold to start
 * transit or to arrive, then Begin work, then Complete job.
 */
export const JobPrimaryAction: React.FC<JobPrimaryActionProps> = ({
    job,
    onTransitionStatus,
    onRequestCompletion,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const status = job.status?.value || 'scheduled';

    if (!onTransitionStatus || job.capabilities?.can_update_status === false) {
        return null;
    }

    const holdStep = holdStepFor(job);

    if (holdStep) {
        return (
            <HoldToConfirmTransitButton
                accessibilityLabel={holdStep.a11y}
                icon={holdStep.icon}
                label={holdStep.label}
                onConfirm={() =>
                    onTransitionStatus(job.id, holdStep.next, job.version)
                }
                progressTestID={holdStep.progressTestID}
                testID={holdStep.testID}
            />
        );
    }

    if (status !== 'arrived' && status !== 'working') {
        return null;
    }

    const isWorking = status === 'working';

    return (
        <Pressable
            accessibilityLabel={
                isWorking
                    ? `Complete job for ${job.reference}`
                    : `Begin work for ${job.reference}`
            }
            accessibilityRole="button"
            onPress={() =>
                isWorking
                    ? onRequestCompletion()
                    : onTransitionStatus(job.id, 'working', job.version)
            }
            style={({ pressed }) => [styles.button, pressed && styles.pressed]}
            testID={
                isWorking
                    ? `action-complete-btn-${job.id}`
                    : `action-start-work-btn-${job.id}`
            }
        >
            <Icon
                color={theme.surfaceDark}
                name={isWorking ? 'check' : 'crane'}
                size={20}
            />
            <Text style={styles.text}>
                {isWorking ? 'Complete job' : 'Begin work'}
            </Text>
        </Pressable>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        button: {
            alignItems: 'center',
            backgroundColor: theme.brandAmber,
            borderRadius: 12,
            flexDirection: 'row',
            gap: 8,
            justifyContent: 'center',
            minHeight: 56,
            paddingHorizontal: 16,
        },
        text: {
            color: theme.surfaceDark,
            fontSize: 16,
            fontWeight: '700',
        },
        pressed: {
            transform: [{ scale: 0.985 }],
        },
    });
