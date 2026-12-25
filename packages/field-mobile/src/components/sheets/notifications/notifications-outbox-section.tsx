import { Pressable, Text, View } from 'react-native';
import { styles } from './notifications-sheet-styles';
import type { NotificationsSheetState } from './use-notifications-sheet';

export function NotificationsOutboxSection({
    state,
}: {
    state: NotificationsSheetState;
}) {
    const { queuedCount, onSyncNow, isOnline, isDarkHud, hasOutboxSection } =
        state;

    return (
        <>
            {/* 3. Connection & Outbox Sync Banner (Third - only when queued items exist or on Outbox tab) */}
            {hasOutboxSection ? (
                <View style={styles.section}>
                    <Text
                        style={[
                            styles.sectionLabel,
                            isDarkHud && styles.darkSectionLabel,
                        ]}
                    >
                        System Status & Outbox
                    </Text>
                    <View
                        style={[
                            styles.statusCard,
                            isDarkHud && styles.darkStatusCard,
                        ]}
                    >
                        <View style={styles.statusRow}>
                            <View style={styles.statusLeft}>
                                <View
                                    style={[
                                        styles.statusDot,
                                        isOnline === false
                                            ? styles.statusDotOffline
                                            : styles.statusDotOnline,
                                    ]}
                                />
                                <Text
                                    style={[
                                        styles.statusTitle,
                                        isDarkHud && styles.darkStatusTitle,
                                    ]}
                                >
                                    {isOnline === false
                                        ? 'Offline Mode'
                                        : 'Connected to Network'}
                                </Text>
                            </View>
                            <Text
                                style={[
                                    styles.statusMeta,
                                    isDarkHud && styles.darkStatusMeta,
                                ]}
                            >
                                {isOnline === false
                                    ? 'Saved locally'
                                    : 'Online'}
                            </Text>
                        </View>

                        {queuedCount > 0 ? (
                            <View
                                style={[
                                    styles.outboxNotice,
                                    isDarkHud && styles.darkOutboxNotice,
                                ]}
                            >
                                <Text
                                    style={[
                                        styles.outboxNoticeText,
                                        isDarkHud &&
                                            styles.darkOutboxNoticeText,
                                    ]}
                                >
                                    ⏳ {queuedCount} action
                                    {queuedCount > 1 ? 's' : ''} queued for
                                    upload
                                </Text>
                                {isOnline !== false && onSyncNow ? (
                                    <Pressable
                                        accessibilityLabel="Sync now"
                                        accessibilityRole="button"
                                        hitSlop={{
                                            top: 6,
                                            bottom: 6,
                                            left: 6,
                                            right: 6,
                                        }}
                                        onPress={onSyncNow}
                                        style={({ pressed }) => [
                                            styles.syncNowBtn,
                                            pressed && styles.pressed,
                                        ]}
                                    >
                                        <Text style={styles.syncNowBtnText}>
                                            Sync now
                                        </Text>
                                    </Pressable>
                                ) : null}
                            </View>
                        ) : null}
                    </View>
                </View>
            ) : null}
        </>
    );
}
