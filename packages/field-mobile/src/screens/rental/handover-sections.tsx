import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Icon } from '../../components/common/Icon';
import type { IconName } from '../../components/common/Icon';
import {
    createSelectionStyles,
    SelectionCheck,
} from '../../components/common/selection';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';

/** A section's heading, with Required, Optional or a count at its end. */
export const SectionHeading: React.FC<{ title: string; note?: string }> = ({
    title,
    note,
}) => {
    const styles = useThemedStyles(createStyles);

    return (
        <View style={styles.headingRow}>
            <Text accessibilityRole="header" style={styles.heading}>
                {title}
            </Text>
            {note ? <Text style={styles.note}>{note}</Text> : null}
        </View>
    );
};

export interface SegmentOption<T extends string> {
    value: T;
    label: string;
    testID: string;
    accessibilityLabel?: string;
}

/** A two-way choice: the chosen half filled with ink and a check. */
export function Segments<T extends string>({
    options,
    value,
    onChange,
    role = 'radio',
}: {
    options: SegmentOption<T>[];
    value: T;
    onChange: (value: T) => void;
    role?: 'radio' | 'tab';
}) {
    const styles = useThemedStyles(createStyles);
    const selection = useThemedStyles(createSelectionStyles);

    return (
        <View
            accessibilityRole={role === 'tab' ? 'tablist' : 'radiogroup'}
            style={styles.segments}
        >
            {options.map((option) => {
                const selected = option.value === value;

                return (
                    <Pressable
                        accessibilityLabel={
                            option.accessibilityLabel ?? option.label
                        }
                        accessibilityRole={role}
                        accessibilityState={{ selected }}
                        key={option.value}
                        onPress={() => onChange(option.value)}
                        style={({ pressed }) => [
                            styles.segment,
                            selected && selection.segmentSelected,
                            pressed && styles.pressed,
                        ]}
                        testID={option.testID}
                    >
                        {selected ? <SelectionCheck /> : null}
                        <Text
                            style={[
                                styles.segmentText,
                                selected && selection.segmentTextSelected,
                            ]}
                        >
                            {option.label}
                        </Text>
                    </Pressable>
                );
            })}
        </View>
    );
}

/** The unit and client the evidence is for. */
export const UnitClientRow: React.FC<{
    name: string;
    client: string;
    icon?: IconName;
}> = ({ name, client, icon = 'crane' }) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    return (
        <View style={[styles.surface, styles.unitRow]}>
            <View style={styles.iconCircle}>
                <Icon color={theme.textPrimary} name={icon} size={20} />
            </View>
            <View style={styles.flex}>
                <Text style={styles.rowTitle}>{name}</Text>
                {client ? (
                    <Text
                        style={styles.rowSubtitle}
                    >{`Client: ${client}`}</Text>
                ) : null}
            </View>
        </View>
    );
};

/** A big reading typed off the machine, with its unit after it. */
export const ReadingField: React.FC<{
    label: string;
    unit: string;
    value: string;
    onChange: (value: string) => void;
    placeholder: string;
    accessibilityLabel: string;
    testID: string;
}> = ({
    label,
    unit,
    value,
    onChange,
    placeholder,
    accessibilityLabel,
    testID,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    return (
        <View style={styles.reading}>
            <Text style={styles.fieldLabel}>{label}</Text>
            <View style={styles.readingInputRow}>
                <TextInput
                    accessibilityLabel={accessibilityLabel}
                    keyboardType="numeric"
                    onChangeText={onChange}
                    placeholder={placeholder}
                    placeholderTextColor={theme.textSecondary}
                    style={styles.readingInput}
                    testID={testID}
                    value={value}
                />
                <Text style={styles.unit}>{unit}</Text>
            </View>
        </View>
    );
};

/** The client's name and signature, or that it was captured. */
export const SignOffFields: React.FC<{
    signeeName: string;
    onChangeName: (name: string) => void;
    signatureCaptured: boolean;
    onOpenSignature: () => void;
}> = ({ signeeName, onChangeName, signatureCaptured, onOpenSignature }) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    return (
        <View style={[styles.surface, styles.padded]}>
            <Text style={styles.fieldLabel}>Client representative</Text>
            <TextInput
                accessibilityLabel="Client Representative Name"
                onChangeText={onChangeName}
                placeholder="Full name"
                placeholderTextColor={theme.textSecondary}
                style={styles.input}
                testID="input-signee-name"
                value={signeeName}
            />
            <Pressable
                accessibilityLabel={
                    signatureCaptured
                        ? 'Signature captured, tap to redo'
                        : 'Capture Customer Signature'
                }
                accessibilityRole="button"
                onPress={onOpenSignature}
                style={({ pressed }) => [
                    styles.signature,
                    signatureCaptured && styles.signatureDone,
                    pressed && styles.pressed,
                ]}
                testID="open-signature-button"
            >
                <Icon
                    color={
                        signatureCaptured
                            ? theme.successEmeraldText
                            : theme.textPrimary
                    }
                    name={signatureCaptured ? 'check-circle' : 'signature'}
                    size={20}
                />
                <Text
                    style={[
                        styles.signatureText,
                        signatureCaptured && styles.signatureTextDone,
                    ]}
                >
                    {signatureCaptured
                        ? 'Signature captured'
                        : 'Capture signature'}
                </Text>
                {signatureCaptured ? (
                    <Text style={styles.redo}>Tap to redo</Text>
                ) : null}
            </Pressable>
        </View>
    );
};

export type HandoverSyncStatus =
    'idle' | 'saving' | 'queued' | 'submitting' | 'success' | 'failed';

/** Where the saved evidence stands; never claims the office has it early. */
export const HandoverSyncBanner: React.FC<{
    status: HandoverSyncStatus;
    serverConfirmed: boolean;
    errorMessage: string | null;
    onRetry: () => void;
}> = ({ status, serverConfirmed, errorMessage, onRetry }) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    if (status === 'idle') {
        return null;
    }

    const sending = status === 'saving' || status === 'submitting';
    const tone = sending
        ? {
              bg: theme.actionCobaltLight,
              edge: theme.actionCobaltLight,
              icon: theme.actionCobalt,
              name: 'sync' as const,
          }
        : status === 'queued'
          ? {
                bg: theme.actionCobaltLight,
                edge: theme.actionCobaltLight,
                icon: theme.actionCobalt,
                name: 'clock' as const,
            }
          : status === 'success'
            ? {
                  bg: theme.successEmeraldLight,
                  edge: theme.successEmerald,
                  icon: theme.successEmeraldText,
                  name: 'check-circle' as const,
              }
            : {
                  bg: theme.hazardRedLight,
                  edge: theme.hazardRed,
                  icon: theme.hazardRedText,
                  name: 'alert-circle' as const,
              };
    const title = sending
        ? 'Saving and sending…'
        : status === 'queued'
          ? 'Saved on this phone'
          : status === 'success'
            ? serverConfirmed
                ? 'Server confirmed'
                : 'Saved for synchronization'
            : 'Submission failed';
    const body = sending
        ? 'Sending the handover evidence to the operations desk.'
        : status === 'queued'
          ? 'It sends to the office on its own when the phone is online.'
          : status === 'success'
            ? serverConfirmed
                ? 'Operations confirmed receipt of this handover evidence.'
                : 'Handover evidence was saved to the outbox. Check synchronization status for server receipt.'
            : errorMessage ||
              'Unable to complete submission. Tap retry to re-attempt.';

    return (
        <View
            accessibilityLiveRegion="polite"
            accessibilityRole={status === 'failed' ? 'alert' : 'summary'}
            style={[
                styles.banner,
                { backgroundColor: tone.bg, borderColor: tone.edge },
            ]}
            testID="sync-status-banner"
        >
            <Icon color={tone.icon} name={tone.name} size={20} />
            <View style={styles.flex}>
                <Text style={styles.bannerTitle}>{title}</Text>
                <Text style={styles.bannerBody}>{body}</Text>
            </View>
            {status === 'failed' ? (
                <Pressable
                    accessibilityLabel="Retry synchronization"
                    accessibilityRole="button"
                    onPress={onRetry}
                    style={({ pressed }) => [
                        styles.retry,
                        pressed && styles.pressed,
                    ]}
                    testID="sync-retry-button"
                >
                    <Text style={styles.retryText}>Retry</Text>
                </Pressable>
            ) : null}
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        flex: {
            flex: 1,
        },
        headingRow: {
            alignItems: 'baseline',
            flexDirection: 'row',
            justifyContent: 'space-between',
            marginBottom: 8,
            marginTop: 24,
        },
        heading: {
            color: theme.textSecondary,
            flex: 1,
            fontSize: 14,
            fontWeight: '700',
        },
        note: {
            color: theme.textSecondary,
            fontSize: 12,
        },
        // Frame 10: one segmented control with a 4dp inset ink fill.
        segments: {
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            padding: 3,
        },
        segment: {
            alignItems: 'center',
            borderRadius: 9,
            flex: 1,
            flexDirection: 'row',
            gap: 8,
            justifyContent: 'center',
            minHeight: 48,
            paddingHorizontal: 12,
        },
        segmentText: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        pressed: {
            opacity: 0.85,
        },
        surface: {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: 12,
            borderWidth: 1,
        },
        padded: {
            gap: 12,
            padding: 16,
        },
        unitRow: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 16,
            minHeight: 72,
            paddingHorizontal: 16,
            paddingVertical: 12,
        },
        iconCircle: {
            alignItems: 'center',
            backgroundColor: theme.borderSubtle,
            borderRadius: 20,
            height: 40,
            justifyContent: 'center',
            width: 40,
        },
        rowTitle: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        rowSubtitle: {
            color: theme.textSecondary,
            fontSize: 14,
            marginTop: 2,
        },
        reading: {
            gap: 8,
        },
        fieldLabel: {
            color: theme.textPrimary,
            fontSize: 14,
            fontWeight: '700',
        },
        readingInputRow: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            minHeight: 72,
            paddingHorizontal: 16,
        },
        readingInput: {
            color: theme.textPrimary,
            flex: 1,
            fontSize: 32,
            fontVariant: ['tabular-nums'],
            fontWeight: '700',
            paddingVertical: 8,
        },
        unit: {
            color: theme.textSecondary,
            fontSize: 16,
            fontWeight: '500',
        },
        input: {
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            color: theme.textPrimary,
            fontSize: 16,
            minHeight: 52,
            paddingHorizontal: 16,
        },
        signature: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 8,
            justifyContent: 'center',
            minHeight: 56,
            paddingHorizontal: 16,
        },
        signatureDone: {
            backgroundColor: theme.successEmeraldLight,
            borderColor: theme.successEmerald,
            borderStyle: 'solid',
        },
        signatureText: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        signatureTextDone: {
            color: theme.successEmeraldText,
            fontWeight: '700',
        },
        redo: {
            color: theme.successEmeraldText,
            fontSize: 14,
            marginLeft: 'auto',
        },
        banner: {
            alignItems: 'flex-start',
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 12,
            marginTop: 24,
            padding: 16,
        },
        bannerTitle: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '700',
        },
        bannerBody: {
            color: theme.textPrimary,
            fontSize: 14,
            lineHeight: 20,
            marginTop: 2,
        },
        retry: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            justifyContent: 'center',
            minHeight: 48,
            paddingHorizontal: 16,
        },
        retryText: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
    });
