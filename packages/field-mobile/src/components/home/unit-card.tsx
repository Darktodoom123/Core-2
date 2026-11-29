import React from 'react';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { Icon } from '../common/Icon';
import type { IconName } from '../common/Icon';

export type DvirReadinessStatus = 'cleared' | 'pending' | 'defect';

export interface UnitCardProps {
    assetCode: string;
    assetName: string;
    ratedCapacity?: string;
    dvirStatus: DvirReadinessStatus;
    /** Engine hours from the server; no reading says so. */
    engineHours?: number | null;
    /** Opens the machine profile from the unit's name. */
    onPress?: () => void;
    /** The stage's actions, drawn at the bottom of the card. */
    children?: ReactNode;
}

interface ChipLook {
    label: string;
    surface: string;
    text: string;
    icon: IconName;
}

const chipLook = (
    theme: ThemeColors,
    status: DvirReadinessStatus,
): ChipLook => {
    switch (status) {
        case 'cleared':
            return {
                label: 'In service',
                surface: theme.successEmeraldLight,
                text: theme.successEmeraldText,
                icon: 'check',
            };
        case 'defect':
            return {
                label: 'Defect flagged',
                surface: theme.hazardRedLight,
                text: theme.hazardRedText,
                icon: 'alert',
            };
        case 'pending':
        default:
            return {
                label: 'Pre-trip due',
                surface: theme.warningOrangeLight,
                text: theme.warningOrangeText,
                icon: 'alert',
            };
    }
};

/** Home's unit card: which unit, its inspection state, and what to do next. */
export const UnitCard: React.FC<UnitCardProps> = ({
    assetCode,
    assetName,
    ratedCapacity,
    dvirStatus,
    engineHours,
    onPress,
    children,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const chip = chipLook(theme, dvirStatus);
    const meter =
        engineHours !== null && engineHours !== undefined
            ? `Meter: ${engineHours.toLocaleString()} engine hours`
            : 'Meter: no reading yet';

    return (
        <View style={styles.surface} testID="hero-vehicle-card">
            <Pressable
                accessibilityHint={
                    onPress ? 'Opens the machine profile' : undefined
                }
                accessibilityLabel={`Your unit ${assetCode}, ${assetName}, ${chip.label}`}
                accessibilityRole={onPress ? 'button' : undefined}
                disabled={!onPress}
                onPress={onPress}
                style={({ pressed }) => [pressed && styles.pressed]}
            >
                <View style={styles.header}>
                    <View style={styles.identity}>
                        <Text style={styles.code} testID="vehicle-card-code">
                            {assetCode}
                        </Text>
                        <Text style={styles.name}>
                            {ratedCapacity
                                ? `${assetName} · ${ratedCapacity}`
                                : assetName}
                        </Text>
                    </View>
                    <View
                        style={[styles.chip, { backgroundColor: chip.surface }]}
                        testID="vehicle-card-dvir-status"
                    >
                        <Icon color={chip.text} name={chip.icon} size={14} />
                        <Text style={[styles.chipText, { color: chip.text }]}>
                            {chip.label}
                        </Text>
                    </View>
                </View>
                <View style={styles.meta}>
                    <Icon color={theme.textSecondary} name="clock" size={16} />
                    <Text style={styles.metaText}>{meter}</Text>
                </View>
            </Pressable>
            {children}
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
            padding: 14,
            shadowColor: theme.surfaceShadow,
            shadowOffset: { width: 0, height: 1 },
            shadowOpacity: 0.06,
            shadowRadius: 3,
        },
        header: {
            alignItems: 'flex-start',
            flexDirection: 'row',
            gap: 12,
        },
        identity: {
            flex: 1,
            gap: 2,
        },
        // Asset codes are monospace (DESIGN.md "Telemetry"; frame 3).
        code: {
            color: theme.textPrimary,
            fontFamily: 'monospace',
            fontSize: 22,
            fontVariant: ['tabular-nums'],
            fontWeight: '700',
        },
        name: {
            color: theme.textSecondary,
            fontSize: 14,
        },
        chip: {
            alignItems: 'center',
            borderRadius: 999,
            flexDirection: 'row',
            gap: 6,
            height: 28,
            paddingHorizontal: 10,
        },
        chipText: {
            fontSize: 12,
            fontWeight: '700',
        },
        meta: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 8,
            marginTop: 8,
        },
        metaText: {
            color: theme.textSecondary,
            fontSize: 14,
        },
        pressed: {
            opacity: 0.85,
        },
    });
