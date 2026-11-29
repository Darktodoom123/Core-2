import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Icon } from '../../components/common/Icon';
import type { IconName } from '../../components/common/Icon';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';

export type MachineDvirStatus = 'pending' | 'cleared' | 'passed' | 'defect';

export interface MachineReadinessProps {
    status: MachineDvirStatus;
}

interface ReadinessCopy {
    label: string;
    detail: string;
    icon: IconName;
    tone: 'success' | 'warning' | 'critical';
}

const COPY: Record<MachineDvirStatus, ReadinessCopy> = {
    cleared: {
        label: 'Cleared for operation',
        detail: "Today's pre-trip inspection passed.",
        icon: 'check-circle',
        tone: 'success',
    },
    passed: {
        label: 'Cleared for operation',
        detail: "Today's pre-trip inspection passed.",
        icon: 'check-circle',
        tone: 'success',
    },
    pending: {
        label: 'Pre-trip inspection due',
        detail: 'Complete the walkaround before operating this machine.',
        icon: 'alert',
        tone: 'warning',
    },
    defect: {
        label: 'Locked out: under maintenance',
        detail: 'A critical defect was reported. Do not operate this machine until maintenance releases it.',
        icon: 'alert-circle',
        tone: 'critical',
    },
};

/** Whether the operator may use this machine now, and what to do if not. */
export const MachineReadiness: React.FC<MachineReadinessProps> = ({
    status,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const copy = COPY[status];
    const colors = {
        success: {
            bg: theme.successEmeraldLight,
            edge: theme.successEmerald,
            text: theme.successEmeraldText,
        },
        warning: {
            bg: theme.warningOrangeLight,
            edge: theme.warningOrange,
            text: theme.warningOrangeText,
        },
        critical: {
            bg: theme.hazardRedLight,
            edge: theme.hazardRed,
            text: theme.hazardRedText,
        },
    }[copy.tone];

    return (
        <View
            accessibilityRole={copy.tone === 'success' ? 'summary' : 'alert'}
            style={[
                styles.card,
                { backgroundColor: colors.bg, borderColor: colors.edge },
            ]}
            testID="machine-readiness"
        >
            <Icon color={colors.text} name={copy.icon} size={20} />
            <View style={styles.copy}>
                <Text style={[styles.label, { color: colors.text }]}>
                    {copy.label}
                </Text>
                <Text style={styles.detail}>{copy.detail}</Text>
            </View>
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        // A status band under the context strip, edge to edge.
        card: {
            alignItems: 'flex-start',
            borderBottomWidth: 1,
            flexDirection: 'row',
            gap: 16,
            marginBottom: 24,
            marginHorizontal: -16,
            marginTop: -16,
            paddingHorizontal: 16,
            paddingVertical: 16,
        },
        copy: {
            flex: 1,
            gap: 4,
        },
        label: {
            fontSize: 16,
            fontWeight: '700',
        },
        detail: {
            color: theme.textPrimary,
            fontSize: 14,
            lineHeight: 20,
        },
    });
