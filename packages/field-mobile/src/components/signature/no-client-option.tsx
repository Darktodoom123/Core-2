import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { Icon } from '../common/Icon';

export interface NoClientOptionProps {
    checked: boolean;
    reason: string;
    onToggle: () => void;
    onChangeReason: (reason: string) => void;
    testID: string;
}

/**
 * Site sign-off is optional (FR-REC-001). When no client is on site the
 * operator completes the job without a signature and says why.
 */
export const NoClientOption: React.FC<NoClientOptionProps> = ({
    checked,
    reason,
    onToggle,
    onChangeReason,
    testID,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    return (
        <View style={styles.wrap}>
            <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked }}
                onPress={onToggle}
                style={[styles.row, checked && styles.rowChecked]}
                testID={`${testID}-no-client`}
            >
                <View style={[styles.box, checked && styles.boxChecked]}>
                    {checked ? (
                        <Icon
                            color={theme.selectionText}
                            name="check"
                            size={16}
                        />
                    ) : null}
                </View>
                <View style={styles.copy}>
                    <Text style={styles.label}>No client on site to sign</Text>
                    <Text style={styles.hint}>
                        Complete the job without a signature
                    </Text>
                </View>
            </Pressable>
            {checked ? (
                <>
                    <View style={styles.labelRow}>
                        <Text style={styles.fieldLabel}>Why no sign-off?</Text>
                        <Text style={styles.hint}>Required</Text>
                    </View>
                    <TextInput
                        accessibilityLabel="Why there is no client sign-off"
                        onChangeText={onChangeReason}
                        placeholder="For example: night shift, site unattended"
                        placeholderTextColor={theme.textMuted}
                        style={styles.input}
                        testID={`${testID}-no-client-reason`}
                        value={reason}
                    />
                </>
            ) : null}
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        wrap: {
            gap: 8,
            marginBottom: 12,
        },
        row: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 12,
            minHeight: 48,
            paddingHorizontal: 14,
            paddingVertical: 8,
        },
        rowChecked: {
            backgroundColor: theme.surfaceHighlight,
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
        copy: {
            flex: 1,
            gap: 2,
        },
        label: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        hint: {
            color: theme.textSecondary,
            fontSize: 12,
        },
        labelRow: {
            alignItems: 'baseline',
            flexDirection: 'row',
            justifyContent: 'space-between',
        },
        fieldLabel: {
            color: theme.textPrimary,
            fontSize: 14,
            fontWeight: '700',
        },
        input: {
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            color: theme.textPrimary,
            fontSize: 16,
            minHeight: 48,
            paddingHorizontal: 12,
        },
    });
