import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { ReliefClaimButton } from './relief-claim-button';
import { TelemetryToggleButton } from './telemetry-toggle-button';

export type UnitStage = 'not_started' | 'pre_trip_due' | 'in_service';

export interface UnitActionsProps {
    stage: UnitStage;
    unitLabel: string;
    assetCode: string;
    /** Not started with no work: only the relief claim is offered. */
    hasWork: boolean;
    /** False until the operator accepts the assigned dispatch order. */
    canStartUnit?: boolean;
    /** True when the operator has a pending dispatch assignment to accept first. */
    assignmentPending?: boolean;
    /** When Relief handover lives in the HomeSection heading, omit the duplicate footer row. */
    hideReliefAction?: boolean;
    locationSharing: boolean;
    onStartUnit: () => void;
    onClaimRelief: () => void;
    onStartPreTrip: () => void;
    onPostTrip: () => void;
    onReleaseUnit: () => void;
    onToggleLocationSharing?: () => void;
}

/**
 * The actions at the bottom of Home's unit card, one set per stage: start the
 * unit, do the pre-trip, then work with post-trip and release to hand.
 */
export const UnitActions: React.FC<UnitActionsProps> = ({
    stage,
    unitLabel,
    assetCode,
    hasWork,
    canStartUnit = true,
    assignmentPending = false,
    hideReliefAction = false,
    locationSharing,
    onStartUnit,
    onClaimRelief,
    onStartPreTrip,
    onPostTrip,
    onReleaseUnit,
    onToggleLocationSharing,
}) => {
    const styles = useThemedStyles(createStyles);
    const sharingToggle = (
        <TelemetryToggleButton
            onPress={onToggleLocationSharing}
            sharing={locationSharing}
            wide
        />
    );

    if (stage === 'not_started') {
        return (
            <View style={styles.stack}>
                {hasWork && canStartUnit ? (
                    <Pressable
                        accessibilityLabel={`I'm at ${unitLabel} — start unit`}
                        accessibilityRole="button"
                        onPress={onStartUnit}
                        style={({ pressed }) => [
                            styles.primary,
                            pressed && styles.pressed,
                        ]}
                        testID="start-unit-on-site-btn"
                    >
                        <Text style={styles.primaryText}>
                            I'm at {unitLabel} — start unit
                        </Text>
                    </Pressable>
                ) : hasWork && assignmentPending ? (
                    <Text
                        style={styles.note}
                        testID="unit-start-pending-assignment-note"
                    >
                        Accept your dispatch order before starting this unit.
                    </Text>
                ) : null}
                {!hideReliefAction ? (
                    <ReliefClaimButton
                        assetCode={assetCode}
                        onPress={onClaimRelief}
                    />
                ) : null}
            </View>
        );
    }

    if (stage === 'pre_trip_due') {
        return (
            <View style={styles.stack} testID="dvir-pending-banner">
                <Text style={styles.note}>
                    Do the walkaround inspection before you operate.
                </Text>
                <Pressable
                    accessibilityLabel={`Start pre-trip inspection for ${unitLabel}`}
                    accessibilityRole="button"
                    onPress={onStartPreTrip}
                    style={({ pressed }) => [
                        styles.primary,
                        pressed && styles.pressed,
                    ]}
                    testID="start-pre-trip-dvir-btn"
                >
                    <Text style={styles.primaryText}>
                        Start pre-trip inspection
                    </Text>
                </Pressable>
                <Pressable
                    accessibilityLabel={`Release unit ${unitLabel}`}
                    accessibilityRole="button"
                    onPress={onReleaseUnit}
                    style={({ pressed }) => [
                        styles.secondary,
                        pressed && styles.pressed,
                    ]}
                    testID="quick-action-release-unit-btn"
                >
                    <Text style={[styles.secondaryText, styles.danger]}>
                        Release unit
                    </Text>
                </Pressable>
                {/* Sharing starts at link, before the pre-trip. */}
                {sharingToggle}
            </View>
        );
    }

    return (
        <View style={styles.stack} testID="operating-mode-container">
            <Text style={styles.note}>
                {locationSharing
                    ? 'Sharing location with dispatch'
                    : 'Location sharing is paused'}
            </Text>
            <View style={styles.pair}>
                <Pressable
                    accessibilityLabel="Post-trip inspection"
                    accessibilityRole="button"
                    onPress={onPostTrip}
                    style={({ pressed }) => [
                        styles.secondary,
                        styles.grow,
                        pressed && styles.pressed,
                    ]}
                    testID="quick-action-post-trip-dvir-btn"
                >
                    <Text style={styles.secondaryText}>
                        Post-trip inspection
                    </Text>
                </Pressable>
                <Pressable
                    accessibilityLabel={`Release unit ${unitLabel}`}
                    accessibilityRole="button"
                    onPress={onReleaseUnit}
                    style={({ pressed }) => [
                        styles.secondary,
                        pressed && styles.pressed,
                    ]}
                    testID="quick-action-release-unit-btn"
                >
                    <Text style={[styles.secondaryText, styles.danger]}>
                        Release unit
                    </Text>
                </Pressable>
            </View>
            {sharingToggle}
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        stack: {
            gap: 10,
            marginTop: 12,
        },
        note: {
            color: theme.textSecondary,
            fontSize: 14,
        },
        primary: {
            alignItems: 'center',
            backgroundColor: theme.brandAmber,
            borderBottomColor: theme.brandAmberLip,
            borderBottomWidth: 3,
            borderRadius: 12,
            justifyContent: 'center',
            minHeight: 56,
            paddingHorizontal: 16,
        },
        primaryText: {
            color: theme.surfaceDark,
            fontSize: 16,
            fontWeight: '700',
        },
        pair: {
            flexDirection: 'row',
            gap: 8,
        },
        grow: {
            flex: 1,
        },
        secondary: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            justifyContent: 'center',
            minHeight: 48,
            paddingHorizontal: 16,
        },
        secondaryText: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        danger: {
            color: theme.hazardRedText,
        },
        pressed: {
            opacity: 0.85,
        },
    });
