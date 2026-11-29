import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '../../components/common/Icon';
import { createSelectionStyles } from '../../components/common/selection';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import type { DutyStatus } from '../../types/index';
import { DUTY_STATUS_OPTIONS } from './hos-constants';

export interface HosDutyStatusSelectorProps {
    /** The status the server last accepted. */
    currentStatus: DutyStatus;
    selectedStatus: DutyStatus;
    /** Statuses the operator can't switch to now, with the reason shown. */
    blockedStatuses?: DutyStatus[];
    blockedReason?: string;
    setIsSaved: React.Dispatch<React.SetStateAction<boolean>>;
    setSelectedStatus: (status: DutyStatus) => void;
}

/**
 * Duty status as one grouped radio list: an icon, the status and what it
 * covers, "Current status" on the one the server last accepted.
 */
export const HosDutyStatusSelector: React.FC<HosDutyStatusSelectorProps> = ({
    currentStatus,
    selectedStatus,
    blockedStatuses = [],
    blockedReason,
    setIsSaved,
    setSelectedStatus,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const selection = useThemedStyles(createSelectionStyles);

    return (
        <View style={styles.section} testID="duty-status-selector">
            <Text accessibilityRole="header" style={styles.heading}>
                Duty status
            </Text>

            <View accessibilityRole="radiogroup" style={styles.surface}>
                {DUTY_STATUS_OPTIONS.map((opt, index) => {
                    const isSelected = selectedStatus === opt.status;
                    const isCurrent = currentStatus === opt.status;
                    const isBlocked =
                        blockedStatuses.includes(opt.status) && !isCurrent;

                    return (
                        <Pressable
                            accessibilityLabel={`${opt.title}, ${opt.subtitle}${isCurrent ? ', current status' : ''}`}
                            accessibilityRole="radio"
                            accessibilityState={{
                                checked: isSelected,
                                disabled: isBlocked,
                            }}
                            disabled={isBlocked}
                            key={opt.status}
                            onPress={() => {
                                setSelectedStatus(opt.status);
                                setIsSaved(false);
                            }}
                            style={({ pressed }) => [
                                styles.row,
                                index > 0 && styles.divider,
                                isSelected && selection.radioRowSelected,
                                isBlocked && styles.blocked,
                                pressed && styles.pressed,
                            ]}
                            testID={`duty-option-${opt.status}`}
                        >
                            <View
                                style={styles.iconCircle}
                                testID={`duty-badge-${opt.status}`}
                            >
                                {/* Frame 7: each duty keeps its own colour. */}
                                <Icon
                                    color={theme[opt.accentToken]}
                                    name={opt.iconName}
                                    size={24}
                                />
                            </View>
                            <View style={styles.copy}>
                                <Text
                                    style={[
                                        styles.title,
                                        isSelected && styles.titleSelected,
                                    ]}
                                >
                                    {opt.title}
                                </Text>
                                <Text style={styles.subtitle}>
                                    {opt.subtitle}
                                </Text>
                                {isBlocked && blockedReason ? (
                                    <View style={styles.blockedRow}>
                                        <Icon
                                            color={theme.hazardRedText}
                                            name="lock"
                                            size={14}
                                        />
                                        <Text style={styles.blockedText}>
                                            {`Blocked · ${blockedReason}`}
                                        </Text>
                                    </View>
                                ) : null}
                                {isCurrent ? (
                                    <View
                                        style={styles.currentTag}
                                        testID={`duty-current-${opt.status}`}
                                    >
                                        <Text style={styles.currentTagText}>
                                            Current status
                                        </Text>
                                    </View>
                                ) : null}
                            </View>
                            <View
                                style={[
                                    selection.radioRing,
                                    isSelected && selection.radioRingSelected,
                                ]}
                                testID={`duty-radio-${opt.status}`}
                            >
                                {isSelected ? (
                                    <View style={selection.radioDot} />
                                ) : null}
                            </View>
                        </Pressable>
                    );
                })}
            </View>
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        section: {
            gap: 8,
            marginBottom: 24,
        },
        heading: {
            color: theme.textSecondary,
            fontSize: 14,
            fontWeight: '700',
        },
        surface: {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: 12,
            borderWidth: 1,
            overflow: 'hidden',
        },
        row: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 16,
            minHeight: 66,
            paddingHorizontal: 16,
            paddingVertical: 12,
        },
        divider: {
            borderTopColor: theme.border,
            borderTopWidth: 1,
        },
        blocked: {
            opacity: 0.6,
        },
        pressed: {
            backgroundColor: theme.surfaceHighlight,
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
        },
        titleSelected: {
            fontWeight: '700',
        },
        subtitle: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 19,
        },
        blockedRow: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 6,
            marginTop: 4,
        },
        blockedText: {
            color: theme.hazardRedText,
            flexShrink: 1,
            fontSize: 12,
            fontWeight: '700',
        },
        currentTag: {
            alignSelf: 'flex-start',
            backgroundColor: theme.surfaceHighlight,
            borderColor: theme.borderStrong,
            borderRadius: 999,
            borderWidth: 1,
            marginTop: 6,
            paddingHorizontal: 10,
            paddingVertical: 4,
        },
        currentTagText: {
            color: theme.textPrimary,
            fontSize: 12,
            fontWeight: '700',
        },
    });
