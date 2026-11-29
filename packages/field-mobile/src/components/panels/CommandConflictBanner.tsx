import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { isCommandDiscardable } from '../../services/outboxProjection';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import type { OutboxCommand } from '../../types/index';
import { Icon } from '../common/Icon';
import { ListRow, ListSurface } from '../common/list-row';

export interface CommandConflictBannerProps {
    conflictedCommands: OutboxCommand[];
    allCommands?: OutboxCommand[];
    onAcceptServerState: (commandId: string) => void;
    onRetryNewVersion: (commandId: string, newVersion: number) => void;
}

/** What the operator's saved update was, in words, never the command type. */
function describeUpdate(command: OutboxCommand): string {
    const status = (command.payload as { status?: unknown } | undefined)
        ?.status;

    if (command.type === 'transition_status' && typeof status === 'string') {
        return `Status change to ${status.replaceAll('_', ' ')}`;
    }

    if (command.type === 'respond_assignment') {
        return 'Assignment reply';
    }

    const words = command.type.replaceAll('_', ' ');

    return words.charAt(0).toUpperCase() + words.slice(1);
}

/** What each choice does, said only for the choices on offer. */
function choiceHint(canDiscard: boolean, canRetry: boolean): string | null {
    const parts = [
        canDiscard ? "Using dispatch's version drops your saved update." : null,
        canRetry
            ? "Trying yours again sends it against dispatch's latest version."
            : null,
    ].filter(Boolean);

    return parts.length > 0 ? parts.join(' ') : null;
}

const ConflictItem: React.FC<{
    command: OutboxCommand;
    allCommands: OutboxCommand[];
    onAcceptServerState: (commandId: string) => void;
    onRetryNewVersion: (commandId: string, newVersion: number) => void;
}> = ({ command, allCommands, onAcceptServerState, onRetryNewVersion }) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const snapshot = command.error?.serverSnapshot;
    const currentVersion = command.error?.currentVersion;
    const isCancelledOnServer = snapshot?.status?.value === 'cancelled';
    const canRetryWithVersion =
        !isCancelledOnServer &&
        typeof currentVersion === 'number' &&
        currentVersion > (command.expectedVersion ?? 0);
    const discardCheck = isCommandDiscardable(command, allCommands);
    const heading = [snapshot?.reference, snapshot?.title]
        .filter(Boolean)
        .join(' · ');
    const hint = choiceHint(discardCheck.canDiscard, canRetryWithVersion);

    return (
        <View style={styles.item} testID={`conflict-item-${command.id}`}>
            {heading ? (
                <Text style={styles.sectionLabel}>{heading}</Text>
            ) : null}
            <ListSurface>
                <ListRow
                    icon="sync"
                    subtitle={`${describeUpdate(command)} · saved on this phone`}
                    title="Your update"
                />
                <ListRow
                    icon="file-text"
                    subtitle={
                        snapshot || typeof currentVersion === 'number'
                            ? 'Their latest version of the job'
                            : "Pull down to refresh and see dispatch's latest version."
                    }
                    title="Dispatch now shows"
                >
                    {snapshot?.status?.label ? (
                        <View style={styles.chipRow}>
                            <View
                                style={styles.chip}
                                testID={`conflict-server-status-${command.id}`}
                            >
                                <Icon
                                    color={theme.textSecondary}
                                    name="clock"
                                    size={14}
                                />
                                <Text style={styles.chipText}>
                                    {snapshot.status.label}
                                </Text>
                            </View>
                        </View>
                    ) : null}
                </ListRow>
            </ListSurface>

            {isCancelledOnServer ? (
                <Text style={styles.cancelledText}>
                    Dispatch cancelled this job, so your update can't be sent.
                </Text>
            ) : null}
            {hint ? <Text style={styles.hint}>{hint}</Text> : null}

            {discardCheck.canDiscard ? null : (
                <View
                    style={styles.protectedNotice}
                    testID={`protected-evidence-${command.id}`}
                >
                    <Text style={styles.protectedNoticeText}>
                        Evidence preserved: {discardCheck.reason}
                    </Text>
                    <Text style={styles.nextActionText}>
                        Required next action:{' '}
                        {canRetryWithVersion
                            ? `Retry with server version v${currentVersion} to reconcile evidence.`
                            : 'Evidence preserved on device. Reconcile with dispatch supervisor.'}
                    </Text>
                </View>
            )}

            {discardCheck.canDiscard || canRetryWithVersion ? (
                <View style={styles.choice}>
                    {snapshot?.reference ? (
                        <Text style={styles.choiceCaption}>
                            {`Choose one for ${snapshot.reference}`}
                        </Text>
                    ) : null}
                    <View style={styles.actions}>
                        {discardCheck.canDiscard ? (
                            <Pressable
                                accessibilityLabel={`Discard this saved action and keep server ${
                                    typeof currentVersion === 'number'
                                        ? `version ${currentVersion}`
                                        : 'state'
                                }`}
                                accessibilityRole="button"
                                onPress={() => onAcceptServerState(command.id)}
                                style={({ pressed }) => [
                                    styles.serverButton,
                                    pressed && styles.pressed,
                                ]}
                                testID={`accept-server-btn-${command.id}`}
                            >
                                <Text style={styles.serverButtonText}>
                                    Use dispatch's version
                                </Text>
                            </Pressable>
                        ) : null}
                        {canRetryWithVersion ? (
                            <Pressable
                                accessibilityLabel={`Retry saved action against server version ${currentVersion}`}
                                accessibilityRole="button"
                                onPress={() =>
                                    onRetryNewVersion(
                                        command.id,
                                        currentVersion!,
                                    )
                                }
                                style={({ pressed }) => [
                                    styles.retryButton,
                                    pressed && styles.pressed,
                                ]}
                                testID={`retry-version-btn-${command.id}`}
                            >
                                <Text style={styles.retryButtonText}>
                                    Try mine again
                                </Text>
                            </Pressable>
                        ) : null}
                    </View>
                </View>
            ) : null}
        </View>
    );
};

export const CommandConflictBanner: React.FC<CommandConflictBannerProps> = ({
    conflictedCommands,
    allCommands,
    onAcceptServerState,
    onRetryNewVersion,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    if (conflictedCommands.length === 0) {
        return null;
    }

    return (
        <View style={styles.root} testID="conflict-banner-container">
            <View
                accessible
                accessibilityLiveRegion="assertive"
                accessibilityRole="alert"
                style={styles.banner}
            >
                <Icon color={theme.warningOrangeText} name="alert" size={20} />
                <View style={styles.bannerText}>
                    <Text accessibilityRole="header" style={styles.heading}>
                        Dispatch changed this job
                    </Text>
                    <Text style={styles.description}>
                        Your saved update reached dispatch after they changed
                        the job. Choose which one to keep.
                    </Text>
                </View>
            </View>

            {conflictedCommands.map((command) => (
                <ConflictItem
                    allCommands={allCommands || conflictedCommands}
                    command={command}
                    key={command.id}
                    onAcceptServerState={onAcceptServerState}
                    onRetryNewVersion={onRetryNewVersion}
                />
            ))}
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        root: {
            gap: 16,
            marginBottom: 16,
        },
        banner: {
            alignItems: 'flex-start',
            backgroundColor: theme.warningOrangeLight,
            borderColor: theme.warningOrange,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 12,
            padding: 16,
        },
        bannerText: {
            flex: 1,
            gap: 4,
        },
        heading: {
            color: theme.warningOrangeText,
            fontSize: 16,
            fontWeight: '700',
        },
        description: {
            color: theme.textPrimary,
            fontSize: 14,
            lineHeight: 20,
        },
        item: {
            gap: 8,
        },
        sectionLabel: {
            color: theme.textSecondary,
            fontSize: 14,
            fontWeight: '700',
        },
        chipRow: {
            flexDirection: 'row',
            marginTop: 4,
        },
        chip: {
            alignItems: 'center',
            backgroundColor: theme.surfaceHighlight,
            borderColor: theme.borderStrong,
            borderRadius: 999,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 6,
            minHeight: 28,
            paddingHorizontal: 10,
        },
        chipText: {
            color: theme.textSecondary,
            fontSize: 12,
            fontWeight: '700',
        },
        cancelledText: {
            color: theme.hazardRedText,
            fontSize: 14,
            fontWeight: '700',
            lineHeight: 20,
        },
        hint: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 20,
        },
        protectedNotice: {
            backgroundColor: theme.warningOrangeLight,
            borderColor: theme.warningOrange,
            borderRadius: 12,
            borderWidth: 1,
            gap: 4,
            padding: 12,
        },
        protectedNoticeText: {
            color: theme.warningOrangeText,
            fontSize: 14,
            fontWeight: '700',
            lineHeight: 20,
        },
        nextActionText: {
            color: theme.textSecondary,
            fontSize: 12,
            fontWeight: '500',
            lineHeight: 16,
        },
        choice: {
            gap: 8,
            marginTop: 8,
        },
        choiceCaption: {
            color: theme.textSecondary,
            fontSize: 12,
            fontWeight: '500',
        },
        actions: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 12,
        },
        serverButton: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            flex: 1,
            justifyContent: 'center',
            minHeight: 48,
            paddingHorizontal: 12,
        },
        serverButtonText: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
            textAlign: 'center',
        },
        retryButton: {
            alignItems: 'center',
            backgroundColor: theme.brandAmber,
            borderRadius: 12,
            flex: 1,
            justifyContent: 'center',
            minHeight: 56,
            paddingHorizontal: 12,
        },
        retryButtonText: {
            color: theme.surfaceDark,
            fontSize: 16,
            fontWeight: '700',
        },
        pressed: {
            transform: [{ scale: 0.985 }],
        },
    });
