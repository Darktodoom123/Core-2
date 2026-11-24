import React from 'react';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { Icon } from '../common/Icon';

export type ShiftLimitTone = 'normal' | 'warning' | 'cap';

export interface ShiftCardProps {
    dutyBadge: string;
    dutyColor: string;
    dutyLabel: string;
    onOpenHos?: () => void;
    /** "No shift running" or "Waiting for server totals" replace the hours. */
    statusNote?: string | null;
    /** Operating + driving hours today, e.g. "9h 12m". */
    hoursLabel: string;
    /** 0–1 share of the cap, for the progress bar. */
    progress: number;
    capHours: number;
    startedAt?: string | null;
    tone: ShiftLimitTone;
    /** The weather row, under a divider. */
    children?: ReactNode;
}

/**
 * Home's Shift card: the duty status (opens Hours of Service), today's
 * operating + driving hours against the DOLE 10h cap, and site weather.
 */
export const ShiftCard: React.FC<ShiftCardProps> = ({
    dutyBadge,
    dutyColor,
    dutyLabel,
    onOpenHos,
    statusNote,
    hoursLabel,
    progress,
    capHours,
    startedAt,
    tone,
    children,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const toneColor =
        tone === 'cap'
            ? theme.hazardRedText
            : tone === 'warning'
              ? theme.warningOrangeText
              : theme.textPrimary;
    const barColor =
        tone === 'cap'
            ? theme.hazardRed
            : tone === 'warning'
              ? theme.warningOrange
              : theme.textPrimary;
    const summary =
        statusNote ?? `${hoursLabel} of ${capHours}h operating + driving`;

    return (
        <View style={styles.surface} testID="shift-card">
            <Pressable
                accessibilityHint="Opens Hours of Service"
                accessibilityLabel={`Duty status: ${dutyLabel}, ${summary}`}
                accessibilityRole="button"
                onPress={onOpenHos}
                style={({ pressed }) => [
                    styles.duty,
                    pressed && styles.pressed,
                ]}
                testID="hero-duty-status-bar"
            >
                <View style={styles.statusRow}>
                    <View
                        style={[styles.badge, { backgroundColor: dutyColor }]}
                        testID="duty-status-badge"
                    >
                        <Text style={styles.badgeText}>{dutyBadge}</Text>
                    </View>
                    <Text numberOfLines={1} style={styles.dutyLabel}>
                        {dutyLabel}
                    </Text>
                    <Icon
                        color={theme.textSecondary}
                        name="chevron-right"
                        size={20}
                    />
                </View>

                {statusNote ? (
                    <Text style={styles.note}>{statusNote}</Text>
                ) : (
                    <>
                        <View style={styles.keyRow}>
                            <Text
                                style={[styles.keyNumber, { color: toneColor }]}
                                testID="shift-hours"
                            >
                                {hoursLabel}
                            </Text>
                            <Text
                                numberOfLines={1}
                                style={styles.keyOf}
                            >{`of ${capHours}h operating + driving`}</Text>
                            {startedAt ? (
                                <Text style={styles.since} testID="shift-since">
                                    {`Since ${startedAt}`}
                                </Text>
                            ) : null}
                        </View>
                        <View style={styles.track}>
                            <View
                                style={[
                                    styles.fill,
                                    {
                                        backgroundColor: barColor,
                                        width: `${Math.round(Math.min(Math.max(progress, 0), 1) * 100)}%`,
                                    },
                                ]}
                                testID="shift-progress-fill"
                            />
                        </View>
                    </>
                )}
            </Pressable>
            {children ? <View style={styles.divided}>{children}</View> : null}
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        surface: {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: 16,
            borderWidth: 1,
            elevation: 1,
            overflow: 'hidden',
            shadowColor: theme.surfaceShadow,
            shadowOffset: { width: 0, height: 1 },
            shadowOpacity: 0.06,
            shadowRadius: 3,
        },
        duty: {
            gap: 8,
            paddingHorizontal: 16,
            paddingVertical: 12,
        },
        statusRow: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 10,
            minHeight: 28,
        },
        badge: {
            alignItems: 'center',
            borderRadius: 6,
            height: 28,
            justifyContent: 'center',
            minWidth: 44,
            paddingHorizontal: 8,
        },
        badgeText: {
            color: theme.textInverse,
            fontSize: 12,
            fontWeight: '700',
        },
        dutyLabel: {
            color: theme.textPrimary,
            flex: 1,
            fontSize: 15,
            fontWeight: '500',
        },
        note: {
            color: theme.textSecondary,
            fontSize: 14,
        },
        keyRow: {
            alignItems: 'baseline',
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 6,
        },
        keyNumber: {
            fontSize: 24,
            fontVariant: ['tabular-nums'],
            fontWeight: '700',
            lineHeight: 28,
        },
        keyOf: {
            color: theme.textSecondary,
            flex: 1,
            fontSize: 13,
        },
        since: {
            color: theme.textSecondary,
            fontSize: 12,
            fontWeight: '500',
        },
        track: {
            backgroundColor: theme.border,
            borderRadius: 2,
            height: 4,
            marginTop: 2,
            overflow: 'hidden',
        },
        fill: {
            borderRadius: 2,
            height: 4,
        },
        divided: {
            borderTopColor: theme.border,
            borderTopWidth: 1,
        },
        pressed: {
            opacity: 0.85,
        },
    });
