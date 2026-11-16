import React, { useState } from 'react';
import {
    KeyboardAvoidingView,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { createSelectionStyles } from '../common/selection';
import { DECLINE_REASONS, declineReasonText } from './decline-reason';
import type { DeclineReason } from './decline-reason';

export interface DeclineReasonSheetProps {
    visible: boolean;
    jobReference?: string;
    onCancel: () => void;
    onConfirm: (reason: string) => void;
}

/**
 * Asks why before declining a dispatch, as a bottom sheet. Nothing is sent
 * until a reason is chosen, so dispatch never gets a made-up one.
 */
export const DeclineReasonSheet: React.FC<DeclineReasonSheetProps> = ({
    visible,
    jobReference,
    onCancel,
    onConfirm,
}) => {
    const { theme } = useTheme();
    const insets = useSafeAreaInsets();
    const styles = useThemedStyles(createStyles);
    const selection = useThemedStyles(createSelectionStyles);
    const [reason, setReason] = useState<DeclineReason | null>(null);
    const [note, setNote] = useState('');
    const noteRequired = reason === 'Other';
    const text = declineReasonText(reason, note);

    const close = () => {
        setReason(null);
        setNote('');
        onCancel();
    };

    return (
        <Modal
            animationType="fade"
            onRequestClose={close}
            transparent
            visible={visible}
        >
            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                style={styles.overlay}
                testID="decline-reason-sheet"
            >
                <View
                    style={[
                        styles.dialog,
                        { paddingBottom: Math.max(insets.bottom, 16) },
                    ]}
                >
                    <View style={styles.handle} />
                    <ScrollView keyboardShouldPersistTaps="handled">
                        <Text accessibilityRole="header" style={styles.title}>
                            Decline {jobReference ?? 'this dispatch'}?
                        </Text>
                        <Text style={styles.subtitle}>
                            Dispatch sees your reason and reassigns the job.
                        </Text>

                        <View
                            accessibilityRole="radiogroup"
                            style={styles.list}
                        >
                            {DECLINE_REASONS.map((option, index) => {
                                const selected = option === reason;

                                return (
                                    <Pressable
                                        accessibilityRole="radio"
                                        accessibilityState={{
                                            checked: selected,
                                        }}
                                        key={option}
                                        onPress={() => setReason(option)}
                                        style={({ pressed }) => [
                                            styles.option,
                                            index > 0 && styles.optionDivider,
                                            selected &&
                                                selection.radioRowSelected,
                                            pressed && styles.pressed,
                                        ]}
                                        testID={`decline-reason-${option}`}
                                    >
                                        <View
                                            style={[
                                                selection.radioRing,
                                                selected &&
                                                    selection.radioRingSelected,
                                            ]}
                                            testID={`decline-reason-ring-${option}`}
                                        >
                                            {selected ? (
                                                <View
                                                    style={selection.radioDot}
                                                />
                                            ) : null}
                                        </View>
                                        <Text
                                            style={[
                                                styles.optionText,
                                                selected &&
                                                    styles.optionTextSelected,
                                            ]}
                                        >
                                            {option}
                                        </Text>
                                    </Pressable>
                                );
                            })}
                        </View>

                        <View style={styles.labelRow}>
                            <Text style={styles.label}>
                                Anything dispatch should know
                            </Text>
                            <Text
                                style={[
                                    styles.requirement,
                                    noteRequired && styles.requirementRequired,
                                ]}
                                testID="decline-note-requirement"
                            >
                                {noteRequired ? 'Required' : 'Optional'}
                            </Text>
                        </View>
                        <TextInput
                            accessibilityLabel={
                                noteRequired
                                    ? 'Decline details (Required)'
                                    : 'Decline details'
                            }
                            maxLength={500}
                            multiline
                            onChangeText={setNote}
                            placeholder={
                                noteRequired
                                    ? 'Explain why you are declining (required)'
                                    : 'Add a short note'
                            }
                            placeholderTextColor={theme.textSecondary}
                            style={styles.input}
                            testID="decline-reason-note"
                            value={note}
                        />
                        <Text style={styles.helper}>
                            Required when the reason is Other.
                        </Text>

                        <View style={styles.actions}>
                            <Pressable
                                accessibilityRole="button"
                                onPress={close}
                                style={({ pressed }) => [
                                    styles.cancel,
                                    pressed && styles.pressed,
                                ]}
                                testID="decline-reason-cancel"
                            >
                                <Text style={styles.cancelText}>
                                    Keep assignment
                                </Text>
                            </Pressable>
                            <Pressable
                                accessibilityRole="button"
                                accessibilityState={{ disabled: !text }}
                                disabled={!text}
                                onPress={() => {
                                    if (text) {
                                        setReason(null);
                                        setNote('');
                                        onConfirm(text);
                                    }
                                }}
                                style={({ pressed }) => [
                                    styles.confirm,
                                    !text && styles.disabled,
                                    pressed && styles.pressed,
                                ]}
                                testID="decline-reason-confirm"
                            >
                                <Text style={styles.confirmText}>Decline</Text>
                            </Pressable>
                        </View>
                    </ScrollView>
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        overlay: {
            backgroundColor: `${theme.surfaceDark}B8`,
            flex: 1,
            justifyContent: 'flex-end',
        },
        dialog: {
            backgroundColor: theme.surfaceElevated,
            borderTopLeftRadius: 16,
            borderTopRightRadius: 16,
            maxHeight: '90%',
            paddingBottom: 16,
            paddingHorizontal: 16,
            paddingTop: 8,
            width: '100%',
        },
        handle: {
            alignSelf: 'center',
            backgroundColor: theme.borderStrong,
            borderRadius: 2,
            height: 4,
            marginBottom: 16,
            width: 32,
        },
        title: {
            color: theme.textPrimary,
            fontSize: 18,
            fontWeight: '700',
        },
        subtitle: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 19,
            marginTop: 4,
        },
        // One grouped surface; rows are split by hairlines.
        list: {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: 12,
            borderWidth: 1,
            marginTop: 16,
            overflow: 'hidden',
        },
        option: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 16,
            minHeight: 64,
            paddingHorizontal: 16,
        },
        optionDivider: {
            borderTopColor: theme.border,
            borderTopWidth: 1,
        },
        optionText: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        optionTextSelected: {
            fontWeight: '700',
        },
        labelRow: {
            alignItems: 'center',
            flexDirection: 'row',
            justifyContent: 'space-between',
            marginTop: 16,
        },
        label: {
            color: theme.textPrimary,
            flex: 1,
            fontSize: 14,
            fontWeight: '500',
        },
        requirement: {
            color: theme.textSecondary,
            fontSize: 12,
            fontWeight: '500',
        },
        requirementRequired: {
            color: theme.hazardRedText,
            fontWeight: '700',
        },
        input: {
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            color: theme.textPrimary,
            fontSize: 16,
            marginTop: 8,
            minHeight: 88,
            padding: 12,
            textAlignVertical: 'top',
        },
        helper: {
            color: theme.textSecondary,
            fontSize: 12,
            marginTop: 8,
        },
        actions: {
            flexDirection: 'row',
            gap: 8,
            marginTop: 24,
        },
        cancel: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            flex: 1,
            justifyContent: 'center',
            minHeight: 56,
        },
        cancelText: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        // Declining is destructive for the assignment: the red role.
        confirm: {
            alignItems: 'center',
            backgroundColor: theme.hazardRed,
            borderRadius: 12,
            flex: 1,
            justifyContent: 'center',
            minHeight: 56,
        },
        confirmText: {
            color: theme.textInverse,
            fontSize: 16,
            fontWeight: '700',
        },
        disabled: {
            opacity: 0.45,
        },
        pressed: {
            opacity: 0.78,
        },
    });
