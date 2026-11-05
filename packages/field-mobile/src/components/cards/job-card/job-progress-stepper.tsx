import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme, useThemedStyles } from '../../../theme';
import type { ThemeColors } from '../../../theme';
import type { DispatchStatus } from '../../../types/index';
import { Icon } from '../../common/Icon';

const STEPS = [
    { status: 'en_route', label: 'En route' },
    { status: 'arrived', label: 'On site' },
    { status: 'working', label: 'Working' },
    { status: 'completed', label: 'Done' },
] as const satisfies ReadonlyArray<{ status: DispatchStatus; label: string }>;

export interface JobProgressStepperProps {
    jobId: number;
    status: DispatchStatus;
}

/**
 * Where a live job is: En route, On site, Working, Done. A dispatched or
 * accepted job shows every step still ahead; a finished one shows none.
 */
export const JobProgressStepper: React.FC<JobProgressStepperProps> = ({
    jobId,
    status,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const notStarted = status === 'dispatched' || status === 'accepted';
    const current = notStarted
        ? -1
        : STEPS.findIndex((step) => step.status === status);

    if ((current < 0 && !notStarted) || status === 'completed') {
        return null;
    }

    return (
        <View
            accessibilityLabel={
                notStarted
                    ? 'Progress: not started'
                    : `Progress: ${STEPS[current].label}, step ${current + 1} of ${STEPS.length}`
            }
            accessible
            style={styles.band}
            testID={`job-progress-${jobId}`}
        >
            {STEPS.map((step, index) => {
                const isDone = index < current;
                const isCurrent = index === current;

                return (
                    <View key={step.status} style={styles.step}>
                        <View style={styles.markerRow}>
                            <View
                                style={[
                                    styles.connector,
                                    index === 0 && styles.hidden,
                                    index <= current && styles.connectorDone,
                                ]}
                            />
                            <View
                                style={[
                                    styles.marker,
                                    isDone && styles.markerDone,
                                    isCurrent && styles.markerCurrent,
                                ]}
                                testID={`job-step-${step.status}`}
                            >
                                {isDone ? (
                                    <Icon
                                        color={theme.textInverse}
                                        name="check"
                                        size={12}
                                    />
                                ) : null}
                                {isCurrent ? <View style={styles.dot} /> : null}
                            </View>
                            <View
                                style={[
                                    styles.connector,
                                    index === STEPS.length - 1 && styles.hidden,
                                    index < current && styles.connectorDone,
                                ]}
                            />
                        </View>
                        <Text
                            style={[
                                styles.label,
                                (isDone || isCurrent) && styles.labelReached,
                            ]}
                        >
                            {step.label}
                        </Text>
                    </View>
                );
            })}
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        // Full-bleed band inside the 16dp card padding.
        band: {
            backgroundColor: theme.surfaceHighlight,
            flexDirection: 'row',
            marginHorizontal: -16,
            marginTop: 12,
            paddingHorizontal: 8,
            paddingVertical: 14,
        },
        step: {
            alignItems: 'center',
            flex: 1,
            gap: 8,
        },
        markerRow: {
            alignItems: 'center',
            alignSelf: 'stretch',
            flexDirection: 'row',
        },
        connector: {
            backgroundColor: theme.borderStrong,
            flex: 1,
            height: 2,
        },
        connectorDone: {
            backgroundColor: theme.textPrimary,
        },
        hidden: {
            opacity: 0,
        },
        marker: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 10,
            borderWidth: 2,
            height: 20,
            justifyContent: 'center',
            width: 20,
        },
        markerDone: {
            backgroundColor: theme.textPrimary,
            borderColor: theme.textPrimary,
        },
        markerCurrent: {
            borderColor: theme.textPrimary,
        },
        dot: {
            backgroundColor: theme.textPrimary,
            borderRadius: 4,
            height: 8,
            width: 8,
        },
        label: {
            color: theme.textSecondary,
            fontSize: 12,
            fontWeight: '500',
        },
        labelReached: {
            color: theme.textPrimary,
            fontWeight: '700',
        },
    });
