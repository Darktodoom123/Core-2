import React from 'react';
import {
    ActivityIndicator,
    Pressable,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import type { OutboxItemDisplay } from '../../../services/outboxProjection';
import { useTheme, useThemedStyles } from '../../../theme';
import type { ThemeColors } from '../../../theme';
import { Icon } from '../../common/Icon';
import type { IconName } from '../../common/Icon';
import { outboxItemTone, outboxToneColors } from './outbox-tone';

export interface OutboxItemCardProps {
    item: OutboxItemDisplay;
    onRetryCommand?: (commandId: string) => void;
    onPromptDiscard: () => void;
    onAcceptServerState?: (commandId: string) => void;
    onRetryNewVersion?: (commandId: string, newVersion: number) => void;
    onSignIn?: () => void;
    onRecaptureAttachment?: (commandId: string, oldUri: string) => void;
}

interface NoticeProps {
    icon: IconName;
    color: string;
    text: string;
    testID?: string;
}

const Notice: React.FC<NoticeProps> = ({ icon, color, text, testID }) => {
    const styles = useThemedStyles(createStyles);

    return (
        <View style={styles.notice} testID={testID}>
            <Icon color={color} name={icon} size={14} />
            <Text style={[styles.noticeText, { color }]}>{text}</Text>
        </View>
    );
};

/**
 * One saved action. Its border and badge say what the operator must do; the
 * card body is always the neutral surface so long lists stay readable.
 */
export const OutboxItemCard: React.FC<OutboxItemCardProps> = ({
    item,
    onRetryCommand,
    onPromptDiscard,
    onAcceptServerState,
    onRetryNewVersion,
    onSignIn,
    onRecaptureAttachment,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const tone = outboxToneColors(theme, outboxItemTone(item));
    const isUnresolved = item.state === 'unresolved';
    const isSyncing = item.state === 'syncing';
    const isCompleted = item.state === 'completed';
    const needsAction =
        item.state === 'failed' ||
        isUnresolved ||
        item.isConflict ||
        item.state === 'expired';
    const showActions =
        (item.retryable ||
            item.canDiscard ||
            Boolean(item.canAcknowledgeUnresolved) ||
            item.isConflict ||
            item.isAuthenticationRequired) &&
        !isSyncing &&
        !isCompleted;

    const meta = [
        `Created ${item.formattedCreatedAt}`,
        item.attempts > 0
            ? `${item.attempts} attempt${item.attempts === 1 ? '' : 's'}`
            : null,
        item.completedAt ? `Synced ${item.formattedCompletedAt}` : null,
    ]
        .filter(Boolean)
        .join(' · ');

    return (
        <View
            accessibilityRole={needsAction ? 'alert' : undefined}
            style={styles.card}
            testID={`outbox-item-${item.id}`}
        >
            <View
                style={[
                    styles.iconCircle,
                    {
                        backgroundColor: needsAction
                            ? tone.background
                            : theme.borderSubtle,
                    },
                ]}
                testID={`outbox-item-icon-${item.id}`}
            >
                <Icon
                    color={needsAction ? tone.icon : theme.textPrimary}
                    name={needsAction ? 'alert' : 'file-text'}
                    size={20}
                />
            </View>
            <View style={styles.body}>
                <Text style={styles.title}>{item.title}</Text>
                <Text style={styles.reference}>
                    {item.reference}
                    {item.attachmentCount > 0
                        ? ` · ${item.attachmentCount} photo${item.attachmentCount === 1 ? '' : 's'}`
                        : ''}
                </Text>
                <View style={styles.chipRow}>
                    <View
                        style={[
                            styles.badge,
                            {
                                backgroundColor: tone.background,
                                borderColor: tone.border,
                            },
                        ]}
                        testID={`outbox-item-chip-${item.id}`}
                    >
                        {isSyncing ? (
                            <ActivityIndicator color={tone.icon} size="small" />
                        ) : null}
                        <Text style={[styles.badgeText, { color: tone.text }]}>
                            {item.stateLabel}
                        </Text>
                    </View>
                </View>

                {item.explanation ? (
                    <Text style={styles.explanation}>{item.explanation}</Text>
                ) : null}

                {item.isConflict &&
                item.serverReference &&
                item.serverStatusLabel ? (
                    <Text
                        style={styles.meta}
                        testID={`server-state-${item.id}`}
                    >
                        Server state: {item.serverReference} —{' '}
                        {item.serverStatusLabel}
                    </Text>
                ) : null}
                {item.isConflict && item.isCancelledOnServer ? (
                    <Notice
                        color={theme.hazardRedText}
                        icon="close"
                        testID={`server-cancelled-notice-${item.id}`}
                        text="Job was cancelled on the server. This action cannot be retried."
                    />
                ) : null}
                {item.isConflict && item.isCompletedOnServer ? (
                    <Notice
                        color={theme.textSecondary}
                        icon="check-circle"
                        testID={`server-completed-notice-${item.id}`}
                        text="Job was completed on the server. This action cannot be retried."
                    />
                ) : null}

                {item.isMissingAttachments && item.missingAttachmentUri ? (
                    <Notice
                        color={theme.hazardRedText}
                        icon="camera"
                        testID={`missing-attachment-notice-${item.id}`}
                        text={`Missing file: ${item.missingAttachmentUri}`}
                    />
                ) : null}

                {/* Unresolved items already explain this in their explanation. */}
                {item.isUncertainOutcome && !isUnresolved ? (
                    <Notice
                        color={theme.warningOrangeText}
                        icon="alert"
                        testID={`uncertain-outcome-banner-${item.id}`}
                        text={
                            isUnresolved
                                ? 'Server outcome unresolved: reconcile the original command before changing or discarding its evidence.'
                                : 'Server outcome uncertain: timed out before central acknowledgement.'
                        }
                    />
                ) : null}

                {!item.canDiscard && item.discardBlockReason && needsAction ? (
                    <Notice
                        color={theme.textSecondary}
                        icon="shield"
                        testID={`discard-blocked-notice-${item.id}`}
                        text={item.discardBlockReason}
                    />
                ) : null}

                {isSyncing && item.stage ? (
                    <Text style={styles.meta}>{item.stage}</Text>
                ) : null}

                <Text style={styles.meta}>{meta}</Text>

                {showActions ? (
                    <View style={styles.actionsRow}>
                        {item.isConflict &&
                        onRetryNewVersion &&
                        item.canRetryWithVersion &&
                        item.currentVersion ? (
                            <Pressable
                                accessibilityLabel="Retry with newer version"
                                accessibilityRole="button"
                                onPress={() =>
                                    onRetryNewVersion(
                                        item.id,
                                        item.currentVersion!,
                                    )
                                }
                                style={({ pressed }) => [
                                    styles.button,
                                    styles.secondaryButton,
                                    pressed && styles.pressed,
                                ]}
                                testID={`outbox-retry-version-${item.id}`}
                            >
                                <Text style={styles.secondaryText}>
                                    {`Try mine again (v${item.currentVersion})`}
                                </Text>
                            </Pressable>
                        ) : null}

                        {item.retryable && onRetryCommand ? (
                            <Pressable
                                accessibilityLabel={`Retry ${item.title}`}
                                accessibilityRole="button"
                                onPress={() => onRetryCommand(item.id)}
                                style={({ pressed }) => [
                                    styles.button,
                                    styles.secondaryButton,
                                    pressed && styles.pressed,
                                ]}
                                testID={`outbox-retry-${item.id}`}
                            >
                                <Icon
                                    color={theme.textPrimary}
                                    name="sync"
                                    size={16}
                                />
                                <Text style={styles.secondaryText}>Retry</Text>
                            </Pressable>
                        ) : null}

                        {item.isConflict && onAcceptServerState ? (
                            <Pressable
                                accessibilityLabel="Accept server state"
                                accessibilityRole="button"
                                onPress={() => onAcceptServerState(item.id)}
                                style={({ pressed }) => [
                                    styles.button,
                                    styles.secondaryButton,
                                    pressed && styles.pressed,
                                ]}
                                testID={`outbox-accept-server-${item.id}`}
                            >
                                <Text style={styles.secondaryText}>
                                    Use dispatch's version
                                </Text>
                            </Pressable>
                        ) : null}

                        {item.isMissingAttachments &&
                        !isUnresolved &&
                        item.missingAttachmentUri &&
                        onRecaptureAttachment ? (
                            <Pressable
                                accessibilityLabel="Recapture missing photo"
                                accessibilityRole="button"
                                onPress={() =>
                                    onRecaptureAttachment(
                                        item.id,
                                        item.missingAttachmentUri!,
                                    )
                                }
                                style={({ pressed }) => [
                                    styles.button,
                                    styles.secondaryButton,
                                    pressed && styles.pressed,
                                ]}
                                testID={`outbox-recapture-${item.id}`}
                            >
                                <Icon
                                    color={theme.textPrimary}
                                    name="camera"
                                    size={16}
                                />
                                <Text style={styles.secondaryText}>
                                    Recapture photo
                                </Text>
                            </Pressable>
                        ) : null}

                        {item.isAuthenticationRequired && onSignIn ? (
                            <Pressable
                                accessibilityLabel="Sign in to re-authenticate"
                                accessibilityRole="button"
                                onPress={onSignIn}
                                style={({ pressed }) => [
                                    styles.button,
                                    styles.secondaryButton,
                                    pressed && styles.pressed,
                                ]}
                                testID={`outbox-signin-${item.id}`}
                            >
                                <Text style={styles.secondaryText}>
                                    Sign in
                                </Text>
                            </Pressable>
                        ) : null}

                        {item.canDiscard ? (
                            <Pressable
                                accessibilityLabel={`Discard ${item.title}`}
                                accessibilityRole="button"
                                onPress={onPromptDiscard}
                                style={({ pressed }) => [
                                    styles.button,
                                    styles.discardButton,
                                    pressed && styles.pressed,
                                ]}
                                testID={`outbox-discard-${item.id}`}
                            >
                                <Text style={styles.discardText}>Discard</Text>
                            </Pressable>
                        ) : item.canAcknowledgeUnresolved ? (
                            <Pressable
                                accessibilityLabel={`Acknowledge and remove ${item.title}`}
                                accessibilityRole="button"
                                onPress={onPromptDiscard}
                                style={({ pressed }) => [
                                    styles.button,
                                    styles.discardButton,
                                    pressed && styles.pressed,
                                ]}
                                testID={`outbox-acknowledge-unresolved-${item.id}`}
                            >
                                <Text style={styles.discardText}>
                                    Acknowledge & remove
                                </Text>
                            </Pressable>
                        ) : null}
                    </View>
                ) : null}
            </View>
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        // A row in the section's grouped list.
        card: {
            alignItems: 'flex-start',
            flexDirection: 'row',
            gap: 16,
            paddingHorizontal: 16,
            paddingVertical: 16,
        },
        iconCircle: {
            alignItems: 'center',
            borderRadius: 20,
            height: 40,
            justifyContent: 'center',
            width: 40,
        },
        body: {
            flex: 1,
            gap: 8,
            minWidth: 0,
        },
        title: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        reference: {
            color: theme.textSecondary,
            fontSize: 14,
            marginTop: -6,
        },
        chipRow: {
            flexDirection: 'row',
        },
        badge: {
            alignItems: 'center',
            borderRadius: 999,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 6,
            minHeight: 28,
            paddingHorizontal: 10,
        },
        badgeText: {
            fontSize: 12,
            fontWeight: '700',
        },
        explanation: {
            color: theme.textPrimary,
            fontSize: 14,
            lineHeight: 20,
        },
        notice: {
            alignItems: 'flex-start',
            flexDirection: 'row',
            gap: 6,
        },
        noticeText: {
            flex: 1,
            fontSize: 14,
            lineHeight: 20,
        },
        meta: {
            color: theme.textSecondary,
            fontSize: 12,
        },
        actionsRow: {
            gap: 8,
            marginTop: 4,
        },
        button: {
            alignItems: 'center',
            borderRadius: 12,
            flexDirection: 'row',
            gap: 8,
            justifyContent: 'center',
            minHeight: 48,
            paddingHorizontal: 16,
        },
        secondaryButton: {
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderWidth: 1,
        },
        secondaryText: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        discardButton: {
            backgroundColor: theme.surface,
            borderColor: theme.hazardRed,
            borderWidth: 1,
        },
        discardText: {
            color: theme.hazardRedText,
            fontSize: 16,
            fontWeight: '500',
        },
        pressed: {
            opacity: 0.8,
        },
    });
