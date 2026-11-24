import React from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '../../components/common/Icon';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import type { DutyStatus } from '../../types/index';
import {
    DUTY_STATUS_OPTIONS,
    HOS_CERTIFICATION_STATEMENT,
} from './hos-constants';
import type { EndShiftStep } from './hos-end-shift';
import { createHosSharedStyles } from './hos-shared-styles';
import type { DutyStatusOptionConfig } from './hos-types';

export interface HosCertifyCardProps {
    activeConfig: DutyStatusOptionConfig;
    /** Why the change can't be confirmed yet, shown on the button. */
    blockedLabel?: string | null;
    /** For Off Duty: what ending the shift needs next. */
    endShiftStep?: EndShiftStep;
    linkedAssetCode?: string | null;
    /** The status the server last accepted. */
    currentStatus: DutyStatus;
    certCheckScale: Animated.Value;
    handleConfirm: () => void;
    handleToggleCert: () => void;
    isCertified: boolean;
    isSaved: boolean;
    pendingDutyState: 'queued' | 'syncing' | 'failed' | null;
    stampOpacity: Animated.Value;
    stampScale: Animated.Value;
}

export const HosCertifyCard: React.FC<HosCertifyCardProps> = ({
    activeConfig,
    blockedLabel = null,
    endShiftStep = 'end',
    linkedAssetCode = null,
    currentStatus,
    certCheckScale,
    handleConfirm,
    handleToggleCert,
    isCertified,
    isSaved,
    pendingDutyState,
    stampOpacity,
    stampScale,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    // Green only once the server reports the new status; until then the
    // change is waiting, and a refused change is red.
    const isAccepted =
        !pendingDutyState && currentStatus === activeConfig.status;
    const stampTone =
        pendingDutyState === 'failed'
            ? {
                  surface: theme.hazardRedLight,
                  edge: theme.hazardRed,
                  text: theme.hazardRedText,
              }
            : isAccepted
              ? {
                    surface: theme.successEmeraldLight,
                    edge: theme.successEmerald,
                    text: theme.successEmeraldText,
                }
              : {
                    surface: theme.surfaceHighlight,
                    edge: theme.borderStrong,
                    text: theme.textPrimary,
                };
    const isCurrent = currentStatus === activeConfig.status;
    const isOffDuty = activeConfig.status === 'off_duty';
    // Opening the post-trip DVIR is a step, not a certified change.
    const needsPostTrip =
        isOffDuty && !isCurrent && endShiftStep === 'post_trip';
    const canConfirm =
        needsPostTrip || (isCertified && !isCurrent && !blockedLabel);
    const actionLabel = isCurrent
        ? 'This is your current status'
        : blockedLabel
          ? blockedLabel
          : needsPostTrip
            ? 'Do post-trip inspection'
            : isOffDuty && endShiftStep === 'release' && linkedAssetCode
              ? `Release ${linkedAssetCode} & end shift`
              : isOffDuty
                ? 'End shift & go off duty'
                : `Change to ${activeConfig.title.toLowerCase()}`;
    const hosSharedStyles = useThemedStyles(createHosSharedStyles);
    const currentTitle =
        DUTY_STATUS_OPTIONS.find((opt) => opt.status === currentStatus)
            ?.title ?? 'Your last status';

    return (
        <View style={styles.bar} testID="hos-action-bar">
            {/* Legal Operator Certification */}
            <Pressable
                accessibilityLabel="Legal certification of hours of service"
                accessibilityRole="checkbox"
                accessibilityState={{ checked: isCertified }}
                onPress={handleToggleCert}
                style={styles.certCheckRow}
                testID="hos-cert-check"
            >
                <Animated.View
                    style={[
                        styles.certBox,
                        isCertified && styles.certBoxChecked,
                        { transform: [{ scale: certCheckScale }] },
                    ]}
                >
                    {isCertified ? (
                        <Icon
                            color={theme.selectionText}
                            name="check"
                            size={16}
                        />
                    ) : null}
                </Animated.View>
                <Text style={[styles.certCheckLabel]}>
                    {HOS_CERTIFICATION_STATEMENT}
                </Text>
            </Pressable>

            {/* Update & Certify Duty Status Action Button / Stamp */}
            {!isSaved ? (
                <Pressable
                    accessibilityLabel={actionLabel}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: !canConfirm }}
                    disabled={!canConfirm}
                    onPress={handleConfirm}
                    style={({ pressed }) => [
                        styles.actionButton,
                        !canConfirm && styles.actionButtonDisabled,
                        pressed && hosSharedStyles.actionButtonPressed,
                    ]}
                    testID="confirm-hos-btn"
                >
                    <Text style={[styles.actionBtnText]}>{actionLabel}</Text>
                </Pressable>
            ) : (
                <Animated.View
                    style={[
                        styles.signedStamp,
                        {
                            backgroundColor: stampTone.surface,
                            borderColor: stampTone.edge,
                        },
                        {
                            opacity: stampOpacity,
                            transform: [{ scale: stampScale }],
                        },
                    ]}
                    testID="hos-confirmed-stamp"
                >
                    <Text
                        style={[
                            styles.signedStampTitle,
                            { color: stampTone.text },
                        ]}
                    >
                        {pendingDutyState === 'failed'
                            ? 'Not accepted'
                            : isAccepted
                              ? 'Accepted by the server'
                              : 'Waiting for the server'}
                    </Text>
                    <Text
                        style={[
                            styles.signedStampSub,
                            { color: theme.textPrimary },
                        ]}
                    >
                        {pendingDutyState === 'failed'
                            ? 'See the message at the top of this screen.'
                            : isAccepted
                              ? activeConfig.title
                              : `${activeConfig.title} is saved on this phone — sends when online. ${currentTitle} stays your status until the server accepts it.`}
                    </Text>
                </Animated.View>
            )}
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        // Fixed under the scroll: the statement, then the change.
        bar: {
            backgroundColor: theme.surfaceDock,
            borderTopColor: theme.border,
            borderTopWidth: 1,
            elevation: 6,
            gap: 12,
            paddingHorizontal: 16,
            paddingVertical: 16,
            shadowColor: theme.surfaceShadow,
            shadowOffset: { width: 0, height: -2 },
            shadowOpacity: 0.08,
            shadowRadius: 6,
        },
        actionBtnText: {
            color: theme.surfaceDark,
            fontSize: 16,
            fontWeight: '700',
        },
        actionButton: {
            alignItems: 'center',
            backgroundColor: theme.brandAmber,
            borderBottomColor: theme.brandAmberLip,
            borderBottomWidth: 3,
            borderRadius: 12,
            justifyContent: 'center',
            minHeight: 56,
            width: '100%',
        },
        actionButtonDisabled: {
            opacity: 0.45,
        },
        certBox: {
            alignItems: 'center',
            borderColor: theme.borderStrong,
            borderRadius: 6,
            borderWidth: 2,
            height: 24,
            justifyContent: 'center',
            width: 24,
        },
        certBoxChecked: {
            backgroundColor: theme.selectionFill,
            borderColor: theme.selectionFill,
        },
        certCheckLabel: {
            color: theme.textPrimary,
            flex: 1,
            fontSize: 14,
            fontWeight: '500',
            lineHeight: 19,
        },
        certCheckRow: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 12,
            minHeight: 48,
        },
        signedStamp: {
            borderRadius: 12,
            borderWidth: 1.5,
            padding: 14,
        },
        signedStampSub: {
            fontSize: 14,
            lineHeight: 20,
            marginTop: 2,
        },
        signedStampTitle: {
            fontSize: 16,
            fontWeight: '700',
        },
    });
