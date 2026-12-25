import { useContext, useEffect, useMemo, useState } from 'react';
import { Animated, PanResponder } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { useTheme } from '../../../theme';
import type { NotificationTab } from '../../../types/index';
import type { NotificationsSheetProps } from './notifications-sheet-helpers';

export function useNotificationsSheet({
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
}: NotificationsSheetProps) {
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

    return {
        visible,
        onClose,
        queuedCount,
        failedCount,
        conflictCount,
        pendingResponseCount,
        failedCommands,
        pendingJobs,
        onRetryCommand,
        onDiscardCommand,
        onSyncNow,
        onAcceptJob,
        onDeclineJob,
        isOnline,
        includeSyncItems,
        isDarkHud,
        insets,
        bottomInset,
        activeTab,
        setActiveTab,
        totalAlerts,
        totalDispatches,
        totalOutbox,
        totalAttention,
        totalItems,
        panY,
        handleClose,
        panResponder,
        scrimOpacity,
        hasAlertsSection,
        hasDispatchesSection,
        hasOutboxSection,
        isEmptyTab,
    };
}

export type NotificationsSheetState = ReturnType<typeof useNotificationsSheet>;
