import React, { useContext, useEffect, useMemo, useState } from 'react';
import {
    Animated,
    Modal,
    PanResponder,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { useTheme } from '../../theme';
import type { FieldNotificationItem, NotificationTab } from '../../types/index';
import { Icon } from '../common/Icon';
import { colors } from '../nativeStyles';
import { AssignmentInviteCard } from './assignment-invite-card';
import { getCommandDisplayInfo } from './notifications/notifications-sheet-helpers';
import type { NotificationsSheetProps } from './notifications/notifications-sheet-helpers';
import { styles } from './notifications/notifications-sheet-styles';
export { getCommandDisplayInfo } from './notifications/notifications-sheet-helpers';
export type {
    NotificationsSheetProps,
    CommandDisplayInfo,
} from './notifications/notifications-sheet-helpers';

export type { FieldNotificationItem };

export const NotificationsSheet: React.FC<NotificationsSheetProps> = ({
    visible,
    onClose,
    queuedCount = 0,
    failedCount = 0,
    conflictCount = 0,
    pendingResponseCount = 0,
    failedCommands = [],
    pendingJobs = [],
    onRetryCommand,
    onDiscardCommand,
    onSyncNow,
    onAcceptJob,
    onDeclineJob,
    isOnline,
    includeSyncItems = true,
}) => {
    const { isDarkHud } = useTheme();
    const insets = useContext(SafeAreaInsetsContext);
    const bottomInset = insets?.bottom ?? 0;
    const [activeTab, setActiveTab] = useState<NotificationTab>('all');

    const totalAlerts = includeSyncItems ? failedCount + conflictCount : 0;
    const totalDispatches = pendingJobs.length || pendingResponseCount;
    const totalOutbox = includeSyncItems ? queuedCount : 0;
    const totalAttention = totalAlerts + totalDispatches;
    const totalItems = totalAlerts + totalDispatches + totalOutbox;

    const panY = useMemo(() => new Animated.Value(0), []);

    useEffect(() => {
        if (visible) {
            panY.setValue(0);
        }
    }, [visible, panY]);

    const handleClose = () => {
        setActiveTab('all');
        onClose();
    };

    const panResponder = useMemo(
        () =>
            PanResponder.create({
                onStartShouldSetPanResponder: () => false,
                onMoveShouldSetPanResponder: (_, gestureState) =>
                    gestureState.dy > 8 && Math.abs(gestureState.dx) < 20,
                onPanResponderMove: (_, gestureState) => {
                    if (gestureState.dy > 0) {
                        panY.setValue(gestureState.dy);
                    }
                },
                onPanResponderRelease: (_, gestureState) => {
                    if (gestureState.dy > 80 || gestureState.vy > 0.5) {
                        Animated.timing(panY, {
                            duration: 150,
                            toValue: 500,
                            useNativeDriver: true,
                        }).start(() => {
                            setActiveTab('all');
                            onClose();
                            panY.setValue(0);
                        });
                    } else {
                        Animated.spring(panY, {
                            bounciness: 4,
                            toValue: 0,
                            useNativeDriver: true,
                        }).start();
                    }
                },
            }),
        [onClose, panY],
    );

    const scrimOpacity = panY.interpolate({
        inputRange: [0, 250],
        outputRange: [isDarkHud ? 0.75 : 0.45, 0],
        extrapolate: 'clamp',
    });

    const hasAlertsSection =
        includeSyncItems &&
        (activeTab === 'all' || activeTab === 'alerts') &&
        failedCommands.length > 0;
    const hasDispatchesSection =
        (activeTab === 'all' || activeTab === 'dispatches') &&
        pendingJobs.length > 0;
    const hasOutboxSection =
        includeSyncItems &&
        (activeTab === 'outbox' || (activeTab === 'all' && queuedCount > 0));

    const isEmptyTab =
        (activeTab === 'all' &&
            totalItems === 0 &&
            (!includeSyncItems || failedCommands.length === 0) &&
            pendingJobs.length === 0 &&
            (!includeSyncItems || queuedCount === 0)) ||
        (activeTab === 'alerts' && failedCommands.length === 0) ||
        (activeTab === 'dispatches' && pendingJobs.length === 0) ||
        (activeTab === 'outbox' && queuedCount === 0);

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
                    {/* Gesture Handle & Header Bar */}
                    <View {...panResponder.panHandlers} style={styles.dragZone}>
                        <View
                            style={[
                                styles.handle,
                                isDarkHud && styles.darkHandle,
                            ]}
                        />
                        <View style={styles.sheetHeader}>
                            <View style={styles.titleRow}>
                                <Text
                                    accessibilityRole="header"
                                    style={[
                                        styles.title,
                                        isDarkHud && styles.darkTitle,
                                    ]}
                                >
                                    Notifications & Alerts
                                </Text>
                                {totalAttention > 0 ? (
                                    <View
                                        style={[
                                            styles.badge,
                                            isDarkHud && styles.darkBadge,
                                        ]}
                                    >
                                        <Text
                                            style={[
                                                styles.badgeText,
                                                isDarkHud &&
                                                    styles.darkBadgeText,
                                            ]}
                                        >
                                            {totalAttention} action
                                            {totalAttention > 1 ? 's' : ''}
                                        </Text>
                                    </View>
                                ) : null}
                            </View>
                            <Pressable
                                accessibilityLabel="Close notifications sheet"
                                accessibilityRole="button"
                                hitSlop={{
                                    top: 8,
                                    bottom: 8,
                                    left: 8,
                                    right: 8,
                                }}
                                onPress={handleClose}
                                style={({ pressed }) => [
                                    styles.closeButton,
                                    isDarkHud && styles.darkCloseButton,
                                    pressed && styles.pressed,
                                ]}
                                testID="notifications-sheet-close"
                            >
                                <Icon
                                    color={isDarkHud ? '#CBD5E1' : '#0F172A'}
                                    name="close"
                                    size={24}
                                />
                            </Pressable>
                        </View>
                    </View>

                    {/* Segmented Filter Tab Controls (only when sync items are included) */}
                    {includeSyncItems ? (
                        <View
                            accessibilityRole="tablist"
                            style={[
                                styles.segmentedBar,
                                isDarkHud && styles.darkSegmentedBar,
                            ]}
                        >
                            <Pressable
                                accessibilityLabel={`All notifications, ${totalItems} items`}
                                accessibilityRole="tab"
                                accessibilityState={{
                                    selected: activeTab === 'all',
                                }}
                                onPress={() => setActiveTab('all')}
                                style={[
                                    styles.tabPill,
                                    activeTab === 'all' &&
                                        (isDarkHud
                                            ? styles.darkTabPillActive
                                            : styles.tabPillActive),
                                ]}
                                testID="notification-tab-all"
                            >
                                <Text
                                    style={[
                                        styles.tabText,
                                        isDarkHud && styles.darkTabText,
                                        activeTab === 'all' &&
                                            (isDarkHud
                                                ? styles.darkTabTextActive
                                                : styles.tabTextActive),
                                    ]}
                                >
                                    All{' '}
                                    {totalItems > 0 ? `(${totalItems})` : ''}
                                </Text>
                            </Pressable>

                            <Pressable
                                accessibilityLabel={`Alerts, ${totalAlerts} items`}
                                accessibilityRole="tab"
                                accessibilityState={{
                                    selected: activeTab === 'alerts',
                                }}
                                onPress={() => setActiveTab('alerts')}
                                style={[
                                    styles.tabPill,
                                    activeTab === 'alerts' &&
                                        (isDarkHud
                                            ? styles.darkTabPillActive
                                            : styles.tabPillActive),
                                ]}
                                testID="notification-tab-alerts"
                            >
                                <Text
                                    style={[
                                        styles.tabText,
                                        isDarkHud && styles.darkTabText,
                                        activeTab === 'alerts' &&
                                            (isDarkHud
                                                ? styles.darkTabTextActive
                                                : styles.tabTextActive),
                                    ]}
                                >
                                    Alerts{' '}
                                    {totalAlerts > 0 ? `(${totalAlerts})` : ''}
                                </Text>
                            </Pressable>

                            <Pressable
                                accessibilityLabel={`Dispatches, ${totalDispatches} invites`}
                                accessibilityRole="tab"
                                accessibilityState={{
                                    selected: activeTab === 'dispatches',
                                }}
                                onPress={() => setActiveTab('dispatches')}
                                style={[
                                    styles.tabPill,
                                    activeTab === 'dispatches' &&
                                        (isDarkHud
                                            ? styles.darkTabPillActive
                                            : styles.tabPillActive),
                                ]}
                                testID="notification-tab-dispatches"
                            >
                                <Text
                                    style={[
                                        styles.tabText,
                                        isDarkHud && styles.darkTabText,
                                        activeTab === 'dispatches' &&
                                            (isDarkHud
                                                ? styles.darkTabTextActive
                                                : styles.tabTextActive),
                                    ]}
                                >
                                    Dispatches{' '}
                                    {totalDispatches > 0
                                        ? `(${totalDispatches})`
                                        : ''}
                                </Text>
                            </Pressable>

                            <Pressable
                                accessibilityLabel={`Outbox, ${totalOutbox} items`}
                                accessibilityRole="tab"
                                accessibilityState={{
                                    selected: activeTab === 'outbox',
                                }}
                                onPress={() => setActiveTab('outbox')}
                                style={[
                                    styles.tabPill,
                                    activeTab === 'outbox' &&
                                        (isDarkHud
                                            ? styles.darkTabPillActive
                                            : styles.tabPillActive),
                                ]}
                                testID="notification-tab-outbox"
                            >
                                <Text
                                    style={[
                                        styles.tabText,
                                        isDarkHud && styles.darkTabText,
                                        activeTab === 'outbox' &&
                                            (isDarkHud
                                                ? styles.darkTabTextActive
                                                : styles.tabTextActive),
                                    ]}
                                >
                                    Outbox{' '}
                                    {totalOutbox > 0 ? `(${totalOutbox})` : ''}
                                </Text>
                            </Pressable>
                        </View>
                    ) : null}

                    <ScrollView
                        showsVerticalScrollIndicator={false}
                        style={styles.scrollArea}
                    >
                        {/* 1. Sync Attention & Failed Items (Primary - Top of feed) */}
                        {hasAlertsSection ? (
                            <View style={styles.section}>
                                <Text
                                    style={[
                                        styles.sectionLabel,
                                        isDarkHud && styles.darkSectionLabel,
                                    ]}
                                >
                                    Actions Requiring Attention (
                                    {failedCommands.length})
                                </Text>
                                {failedCommands.map((cmd) => {
                                    const display = getCommandDisplayInfo(cmd);

                                    return (
                                        <View
                                            key={cmd.id}
                                            style={[
                                                styles.richCard,
                                                styles.failedCard,
                                                isDarkHud &&
                                                    styles.darkFailedCard,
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
                                                <View
                                                    style={
                                                        styles.cardHeaderCopy
                                                    }
                                                >
                                                    <View
                                                        style={
                                                            styles.cardTitleTopRow
                                                        }
                                                    >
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
                                                                {
                                                                    display.badgeLabel
                                                                }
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
                                                {cmd.error?.retryable &&
                                                onRetryCommand ? (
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
                                                            onRetryCommand(
                                                                cmd.id,
                                                            )
                                                        }
                                                        style={({
                                                            pressed,
                                                        }) => [
                                                            styles.retryBtn,
                                                            pressed &&
                                                                styles.pressed,
                                                        ]}
                                                        testID={`notification-retry-btn-${cmd.id}`}
                                                    >
                                                        <Text
                                                            style={
                                                                styles.retryBtnText
                                                            }
                                                        >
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
                                                            onDiscardCommand(
                                                                cmd.id,
                                                            )
                                                        }
                                                        style={({
                                                            pressed,
                                                        }) => [
                                                            styles.discardBtn,
                                                            isDarkHud &&
                                                                styles.darkDiscardBtn,
                                                            pressed &&
                                                                styles.pressed,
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
                                                    isDarkHud &&
                                                        styles.darkStatusTitle,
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
                                                isDarkHud &&
                                                    styles.darkStatusMeta,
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
                                                isDarkHud &&
                                                    styles.darkOutboxNotice,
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
                                                {queuedCount > 1
                                                    ? 's'
                                                    : ''}{' '}
                                                queued for upload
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
                                                        pressed &&
                                                            styles.pressed,
                                                    ]}
                                                >
                                                    <Text
                                                        style={
                                                            styles.syncNowBtnText
                                                        }
                                                    >
                                                        Sync now
                                                    </Text>
                                                </Pressable>
                                            ) : null}
                                        </View>
                                    ) : null}
                                </View>
                            </View>
                        ) : null}

                        {/* 4. Empty State when current view is all clear */}
                        {isEmptyTab ? (
                            <View
                                style={[
                                    styles.emptyCard,
                                    isDarkHud && styles.darkEmptyCard,
                                ]}
                                testID="notification-empty-state"
                            >
                                <View
                                    style={[
                                        styles.emptyIconCircle,
                                        isDarkHud && styles.darkEmptyIconCircle,
                                    ]}
                                >
                                    <Icon
                                        color={
                                            isDarkHud
                                                ? '#34D399'
                                                : colors.greenDark
                                        }
                                        name="shield-check"
                                        size={28}
                                    />
                                </View>
                                <Text
                                    style={[
                                        styles.emptyTitle,
                                        isDarkHud && styles.darkEmptyTitle,
                                    ]}
                                >
                                    {!includeSyncItems
                                        ? 'Nothing waiting for you'
                                        : activeTab === 'dispatches'
                                          ? 'No Pending Dispatches'
                                          : activeTab === 'alerts'
                                            ? 'No Active Alerts'
                                            : activeTab === 'outbox'
                                              ? 'Outbox Synchronized'
                                              : "You're all caught up!"}
                                </Text>
                                <Text
                                    style={[
                                        styles.emptyBody,
                                        isDarkHud && styles.darkEmptyBody,
                                    ]}
                                >
                                    {!includeSyncItems
                                        ? 'Assignments that need your reply appear here. Saved actions and sync problems show in the status strip at the top of Home.'
                                        : activeTab === 'dispatches'
                                          ? 'All dispatch assignments have been reviewed and accepted.'
                                          : activeTab === 'alerts'
                                            ? 'No safety warnings, errors, or failed sync commands.'
                                            : activeTab === 'outbox'
                                              ? 'All local field actions and telemetry logs have been synced to dispatch.'
                                              : 'No pending alerts or unsynced actions. All field operations are up to date.'}
                                </Text>
                            </View>
                        ) : null}
                    </ScrollView>
                </Animated.View>
            </View>
        </Modal>
    );
};
