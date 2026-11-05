import React, { useState } from 'react';
import {
    KeyboardAvoidingView,
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, useThemedStyles } from '../../../theme';
import type { ThemeColors } from '../../../theme';
import { Icon } from '../../common/Icon';
import { TileScreenHeader } from '../../layout/tile-screen-header';

export interface ReplacementRequestSheetProps {
    visible: boolean;
    /** The unit the operator is assigned to now. */
    assetCode?: string;
    /** The job the request goes with, for the context strip. */
    jobReference?: string;
    /** False when there is no job to attach the request to. */
    canSend: boolean;
    onSend: (note: string) => void;
    onClose: () => void;
}

/**
 * Asks dispatch for a replacement unit. Only dispatch assigns units, so the
 * operator stays on their unit until the job is reassigned.
 */
export const ReplacementRequestSheet: React.FC<ReplacementRequestSheetProps> = (
    props,
) => (props.visible ? <ReplacementRequestBody {...props} /> : null);

const ReplacementRequestBody: React.FC<ReplacementRequestSheetProps> = ({
    assetCode,
    jobReference,
    canSend,
    onSend,
    onClose,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const insets = useSafeAreaInsets();
    const [note, setNote] = useState('');
    const isReady = canSend && note.trim().length > 0;
    const context = [assetCode, jobReference].filter(Boolean).join(' · ');

    return (
        <Modal animationType="slide" onRequestClose={onClose} visible>
            <KeyboardAvoidingView behavior="height" style={styles.root}>
                <View
                    style={[
                        styles.screen,
                        {
                            paddingBottom: Math.max(insets.bottom, 16),
                            paddingTop: insets.top,
                        },
                    ]}
                    testID="replacement-request-sheet"
                >
                    <TileScreenHeader
                        backAccessibilityHint="Closes without sending"
                        backAccessibilityLabel="Close"
                        backIcon="close"
                        backTestID="replacement-request-close"
                        context={context || undefined}
                        onBack={onClose}
                        title="Ask for a replacement unit"
                    />

                    <ScrollView
                        contentContainerStyle={styles.content}
                        keyboardShouldPersistTaps="handled"
                    >
                        <View style={styles.banner}>
                            <Icon
                                color={theme.textSecondary}
                                name="alert-circle"
                                size={20}
                            />
                            <Text style={styles.bannerText}>
                                {`Only dispatch can assign another unit. You stay on ${assetCode ?? 'this unit'} until they do, and your job updates when they reassign it.`}
                            </Text>
                        </View>

                        {canSend ? (
                            <View style={styles.field}>
                                <View style={styles.labelRow}>
                                    <Text style={styles.label}>
                                        What’s wrong with this unit?
                                    </Text>
                                    <Text style={styles.requirement}>
                                        Required
                                    </Text>
                                </View>
                                <TextInput
                                    accessibilityLabel="What’s wrong with this unit"
                                    multiline
                                    onChangeText={setNote}
                                    placeholder="e.g. Hoist brake slipping under load"
                                    placeholderTextColor={theme.textSecondary}
                                    style={styles.input}
                                    testID="replacement-request-note"
                                    value={note}
                                />
                            </View>
                        ) : (
                            <View
                                style={styles.noJob}
                                testID="replacement-request-no-job"
                            >
                                <Icon
                                    color={theme.warningOrangeText}
                                    name="alert"
                                    size={20}
                                />
                                <Text style={styles.noJobText}>
                                    You have no job to send this with. Your
                                    inspection already told dispatch the unit is
                                    locked; go on standby and call dispatch.
                                </Text>
                            </View>
                        )}
                    </ScrollView>

                    <View style={styles.actions}>
                        <Pressable
                            accessibilityRole="button"
                            onPress={onClose}
                            style={({ pressed }) => [
                                styles.cancel,
                                pressed && styles.pressed,
                            ]}
                            testID="replacement-request-cancel"
                        >
                            <Text style={styles.cancelText}>Cancel</Text>
                        </Pressable>
                        {canSend ? (
                            <Pressable
                                accessibilityRole="button"
                                accessibilityState={{ disabled: !isReady }}
                                disabled={!isReady}
                                onPress={() => {
                                    onSend(note.trim());
                                    onClose();
                                }}
                                style={({ pressed }) => [
                                    styles.send,
                                    !isReady && styles.disabled,
                                    pressed && styles.pressed,
                                ]}
                                testID="replacement-request-send"
                            >
                                <Text style={styles.sendText}>
                                    Send to dispatch
                                </Text>
                            </Pressable>
                        ) : null}
                    </View>
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        root: {
            flex: 1,
        },
        screen: {
            backgroundColor: theme.surface,
            flex: 1,
        },
        content: {
            gap: 24,
            padding: 16,
            paddingTop: 24,
        },
        banner: {
            alignItems: 'flex-start',
            backgroundColor: theme.surfaceHighlight,
            borderColor: theme.border,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 12,
            padding: 12,
        },
        bannerText: {
            color: theme.textSecondary,
            flex: 1,
            fontSize: 14,
            lineHeight: 20,
        },
        field: {
            gap: 8,
        },
        labelRow: {
            alignItems: 'baseline',
            flexDirection: 'row',
            justifyContent: 'space-between',
        },
        label: {
            color: theme.textPrimary,
            flex: 1,
            fontSize: 14,
            fontWeight: '700',
        },
        requirement: {
            color: theme.textSecondary,
            fontSize: 12,
            fontWeight: '500',
        },
        input: {
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            color: theme.textPrimary,
            fontSize: 16,
            minHeight: 72,
            padding: 12,
            textAlignVertical: 'top',
        },
        noJob: {
            alignItems: 'flex-start',
            backgroundColor: theme.warningOrangeLight,
            borderColor: theme.warningOrange,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 12,
            padding: 12,
        },
        noJobText: {
            color: theme.textPrimary,
            flex: 1,
            fontSize: 14,
            lineHeight: 20,
        },
        actions: {
            alignItems: 'center',
            borderTopColor: theme.border,
            borderTopWidth: 1,
            flexDirection: 'row',
            gap: 12,
            paddingHorizontal: 16,
            paddingTop: 16,
        },
        cancel: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            flex: 1,
            justifyContent: 'center',
            minHeight: 48,
        },
        cancelText: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        send: {
            alignItems: 'center',
            backgroundColor: theme.brandAmber,
            borderRadius: 12,
            flex: 2,
            justifyContent: 'center',
            minHeight: 56,
        },
        sendText: {
            color: theme.surfaceDark,
            fontSize: 16,
            fontWeight: '700',
        },
        disabled: {
            opacity: 0.45,
        },
        pressed: {
            transform: [{ scale: 0.985 }],
        },
    });
