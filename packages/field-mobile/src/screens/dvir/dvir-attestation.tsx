import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '../../components/common/Icon';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';

export interface DvirAttestationProps {
    attested: boolean;
    onToggle: () => void;
}

/**
 * The operator confirms the inspection under their own signed-in account.
 * This replaces a drawn signature the server never stored.
 */
export const DvirAttestation: React.FC<DvirAttestationProps> = ({
    attested,
    onToggle,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    // Frame 6: one card with the checkbox, and the account note under it.
    return (
        <View style={styles.wrap}>
            <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: attested }}
                onPress={onToggle}
                style={[styles.row, attested && styles.rowChecked]}
                testID="dvir-attestation"
            >
                <View style={[styles.box, attested && styles.boxChecked]}>
                    {attested ? (
                        <Icon
                            color={theme.selectionText}
                            name="check"
                            size={16}
                        />
                    ) : null}
                </View>
                <Text style={styles.label}>
                    I inspected this unit and the answers above are true.
                </Text>
            </Pressable>
            <Text style={styles.hint}>
                Recorded under your account when you finish.
            </Text>
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        wrap: {
            gap: 8,
            marginBottom: 18,
        },
        row: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 16,
            minHeight: 70,
            paddingHorizontal: 16,
            paddingVertical: 14,
        },
        // Selection role: ink checkbox and ring (matches HoS certification; brand gold stays reserved for actions).
        rowChecked: {
            backgroundColor: theme.surfaceHighlight,
            borderColor: theme.selectionFill,
        },
        box: {
            alignItems: 'center',
            borderColor: theme.borderStrong,
            borderRadius: 6,
            borderWidth: 2,
            height: 24,
            justifyContent: 'center',
            width: 24,
        },
        boxChecked: {
            backgroundColor: theme.selectionFill,
            borderColor: theme.selectionFill,
        },
        label: {
            color: theme.textPrimary,
            flex: 1,
            fontSize: 16,
            fontWeight: '500',
            lineHeight: 21,
        },
        hint: {
            color: theme.textSecondary,
            fontSize: 14,
        },
    });
