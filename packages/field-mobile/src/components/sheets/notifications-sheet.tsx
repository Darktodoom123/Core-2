import React from 'react';
import {
    Animated,
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import type { FieldNotificationItem } from '../../types/index';
import { AssignmentInviteCard } from './assignment-invite-card';
import { NotificationsAlertsSection } from './notifications/notifications-alerts-section';
import { NotificationsEmptyState } from './notifications/notifications-empty-state';
import { NotificationsOutboxSection } from './notifications/notifications-outbox-section';
import { NotificationsSheetHeader } from './notifications/notifications-sheet-header';
import type { NotificationsSheetProps } from './notifications/notifications-sheet-helpers';
import { styles } from './notifications/notifications-sheet-styles';
import { NotificationsSheetTabs } from './notifications/notifications-sheet-tabs';
import { useNotificationsSheet } from './notifications/use-notifications-sheet';

export { getCommandDisplayInfo } from './notifications/notifications-sheet-helpers';
export type {
    NotificationsSheetProps,
    CommandDisplayInfo,
} from './notifications/notifications-sheet-helpers';

export type { FieldNotificationItem };

export const NotificationsSheet: React.FC<NotificationsSheetProps> = (
    props,
) => {
    const state = useNotificationsSheet(props);
    const {
        visible,
        pendingJobs,
        onAcceptJob,
        onDeclineJob,
        isDarkHud,
        bottomInset,
        panY,
        handleClose,
        scrimOpacity,
        hasDispatchesSection,
    } = state;

    return (
        <Modal
            animationType="slide"
            onRequestClose={handleClose}
            statusBarTranslucent
            transparent
            visible={visible}
        >
            <View
                accessibilityViewIsModal
                style={styles.modalRoot}
                testID="notifications-sheet"
            >
                <Animated.View
                    style={[
                        styles.scrim,
                        {
                            backgroundColor: isDarkHud
                                ? '#090D16'
                                : 'rgba(15, 23, 42, 0.45)',
                            opacity: scrimOpacity,
                        },
                    ]}
                >
                    <Pressable
                        accessibilityLabel="Close notifications backdrop"
                        accessibilityRole="button"
                        onPress={handleClose}
                        style={StyleSheet.absoluteFill}
                        testID="notifications-sheet-dismiss"
                    />
                </Animated.View>

                <Animated.View
                    style={[
                        styles.sheet,
                        isDarkHud && styles.darkSheet,
                        {
                            paddingBottom: Math.max(24, bottomInset + 16),
                            transform: [{ translateY: panY }],
                        },
                    ]}
                >
                    <NotificationsSheetHeader state={state} />

                    <NotificationsSheetTabs state={state} />

                    <ScrollView
                        showsVerticalScrollIndicator={false}
                        style={styles.scrollArea}
                    >
                        <NotificationsAlertsSection state={state} />

                        {/* 2. Pending Assignment Notifications (Rich Cards with Accept / Decline) */}
                        {hasDispatchesSection ? (
                            <View style={styles.section}>
                                <Text
                                    style={[
                                        styles.sectionLabel,
                                        isDarkHud && styles.darkSectionLabel,
                                    ]}
                                >
                                    New assignment invites
                                </Text>
                                {pendingJobs.map((job) => (
                                    <AssignmentInviteCard
                                        job={job}
                                        key={job.id}
                                        onAccept={onAcceptJob}
                                        onDecline={onDeclineJob}
                                    />
                                ))}
                            </View>
                        ) : null}

                        <NotificationsOutboxSection state={state} />

                        <NotificationsEmptyState state={state} />
                    </ScrollView>
                </Animated.View>
            </View>
        </Modal>
    );
};
