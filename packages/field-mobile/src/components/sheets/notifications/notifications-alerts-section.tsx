import { Pressable, Text, View } from 'react-native';
import { Icon } from '../../common/Icon';
import { colors } from '../../nativeStyles';
import { getCommandDisplayInfo } from './notifications-sheet-helpers';
import { styles } from './notifications-sheet-styles';
import type { NotificationsSheetState } from './use-notifications-sheet';

export function NotificationsAlertsSection({
    state,
}: {
    state: NotificationsSheetState;
}) {
    const {
        failedCommands,
        onRetryCommand,
        onDiscardCommand,
        isDarkHud,
        hasAlertsSection,
    } = state;

    return (
        <>
            {/* 1. Sync Attention & Failed Items (Primary - Top of feed) */}
            {hasAlertsSection ? (
                <View style={styles.section}>
                    <Text
                        style={[
                            styles.sectionLabel,
                            isDarkHud && styles.darkSectionLabel,
                        ]}
                    >
                        Actions Requiring Attention ({failedCommands.length})
                    </Text>
                    {failedCommands.map((cmd) => {
                        const display = getCommandDisplayInfo(cmd);

                        return (
                            <View
                                key={cmd.id}
                                style={[
                                    styles.richCard,
                                    styles.failedCard,
                                    isDarkHud && styles.darkFailedCard,
                                ]}
                            >
                                <View style={styles.cardHeaderRow}>
                                    <View
                                        style={[
                                            styles.cardIconWrap,
                                            styles.alertIconWrap,
                                            isDarkHud &&
                                                styles.darkAlertIconWrap,
                                        ]}
                                    >
                                        <Icon
                                            color={
                                                isDarkHud
                                                    ? '#F87171'
                                                    : colors.red
                                            }
                                            name="alert-circle"
                                            size={18}
                                        />
                                    </View>
                                    <View style={styles.cardHeaderCopy}>
                                        <View style={styles.cardTitleTopRow}>
                                            <Text
                                                style={[
                                                    styles.failedTitle,
                                                    isDarkHud &&
                                                        styles.darkFailedTitle,
                                                ]}
                                            >
                                                {display.title}
                                            </Text>
                                            <View
                                                style={[
                                                    styles.pillBadge,
                                                    styles.redPillBadge,
                                                    isDarkHud &&
                                                        styles.darkRedPillBadge,
                                                ]}
                                            >
                                                <Text
                                                    style={[
                                                        styles.redPillBadgeText,
                                                        isDarkHud &&
                                                            styles.darkRedPillBadgeText,
                                                    ]}
                                                >
                                                    {display.badgeLabel}
                                                </Text>
                                            </View>
                                        </View>
                                        <Text
                                            style={[
                                                styles.failedDesc,
                                                isDarkHud &&
                                                    styles.darkFailedDesc,
                                            ]}
                                        >
                                            {display.description}
                                        </Text>
                                    </View>
                                </View>

                                <View style={styles.cardActionsRow}>
                                    {cmd.error?.retryable && onRetryCommand ? (
                                        <Pressable
                                            accessibilityLabel={`Retry action ${display.title}`}
                                            accessibilityRole="button"
                                            hitSlop={{
                                                top: 4,
                                                bottom: 4,
                                                left: 4,
                                                right: 4,
                                            }}
                                            onPress={() =>
                                                onRetryCommand(cmd.id)
                                            }
                                            style={({ pressed }) => [
                                                styles.retryBtn,
                                                pressed && styles.pressed,
                                            ]}
                                            testID={`notification-retry-btn-${cmd.id}`}
                                        >
                                            <Text style={styles.retryBtnText}>
                                                Retry
                                            </Text>
                                        </Pressable>
                                    ) : null}
                                    {onDiscardCommand ? (
                                        <Pressable
                                            accessibilityHint="Permanently removes this unsaved action from this device"
                                            accessibilityLabel={`Discard action ${display.title}`}
                                            accessibilityRole="button"
                                            hitSlop={{
                                                top: 4,
                                                bottom: 4,
                                                left: 4,
                                                right: 4,
                                            }}
                                            onPress={() =>
                                                onDiscardCommand(cmd.id)
                                            }
                                            style={({ pressed }) => [
                                                styles.discardBtn,
                                                isDarkHud &&
                                                    styles.darkDiscardBtn,
                                                pressed && styles.pressed,
                                            ]}
                                            testID={`notification-discard-btn-${cmd.id}`}
                                        >
                                            <Text
                                                style={[
                                                    styles.discardBtnText,
                                                    isDarkHud &&
                                                        styles.darkDiscardBtnText,
                                                ]}
                                            >
                                                Discard
                                            </Text>
                                        </Pressable>
                                    ) : null}
                                </View>
                            </View>
                        );
                    })}
                </View>
            ) : null}
        </>
    );
}
