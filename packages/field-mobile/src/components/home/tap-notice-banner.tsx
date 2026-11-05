import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { JobHistoryDetailSheet } from '../../screens/dispatch/job-history-detail-sheet';
import { useJobHistoryDetail } from '../../screens/dispatch/use-job-history-detail';
import type { FieldApiClient } from '../../services/apiClient';
import { tapNoticeCopy } from '../../services/notification-tap-notice';
import type { TapNotice } from '../../services/notification-tap-notice';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import type { DispatchJob } from '../../types/index';
import { Icon } from '../common/Icon';

export interface TapNoticeBannerProps {
    notice: TapNotice;
    apiClient?: FieldApiClient;
    onDismiss: () => void;
    onOpenDispatch: () => void;
}

interface NoticeAction {
    label: string;
    primary?: boolean;
    onPress: () => void;
}

/**
 * Shown on Home after a notification tap that could not open its job: a
 * band under the context strip saying why, with the next step. The cancelled
 * job's record opens in place from here.
 */
export const TapNoticeBanner: React.FC<TapNoticeBannerProps> = ({
    notice,
    apiClient,
    onDismiss,
    onOpenDispatch,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const record = useJobHistoryDetail(apiClient);
    const copy = tapNoticeCopy(notice);
    const isOffline = notice.kind === 'offline';

    // The record sheet takes the server's copy of the job once it loads.
    const openRecord = () =>
        record.open({
            id: notice.jobId,
            reference: notice.reference,
            title: notice.title ?? '',
            status: { value: 'cancelled', label: 'Cancelled' },
        } as DispatchJob);

    const actions: NoticeAction[] =
        notice.kind === 'cancelled'
            ? [
                  { label: 'View record', onPress: openRecord },
                  { label: 'OK', primary: true, onPress: onDismiss },
              ]
            : isOffline
              ? [
                    { label: 'Open Dispatch', onPress: onOpenDispatch },
                    {
                        label: 'Try again',
                        primary: true,
                        onPress: () => notice.onRetry?.(),
                    },
                ]
              : [
                    { label: 'OK', onPress: onDismiss },
                    {
                        label: 'Open Dispatch',
                        primary: true,
                        onPress: onOpenDispatch,
                    },
                ];

    return (
        <View
            accessibilityLiveRegion="polite"
            accessibilityRole="alert"
            style={[styles.band, isOffline && styles.offline]}
            testID="tap-notice-banner"
        >
            <View style={styles.message}>
                <Icon
                    color={
                        isOffline ? theme.warningOrangeText : theme.textPrimary
                    }
                    name={isOffline ? 'cloud' : 'alert-circle'}
                    size={20}
                />
                <View style={styles.copy}>
                    <Text
                        style={[styles.title, isOffline && styles.offlineText]}
                    >
                        {copy.title}
                    </Text>
                    <Text style={styles.body}>{copy.body}</Text>
                </View>
            </View>
            <View style={styles.actions}>
                {actions.map((action) => (
                    <Pressable
                        accessibilityRole="button"
                        key={action.label}
                        onPress={action.onPress}
                        style={({ pressed }) => [
                            styles.button,
                            action.primary && styles.primary,
                            pressed && styles.pressed,
                        ]}
                    >
                        <Text
                            style={[
                                styles.buttonText,
                                action.primary && styles.primaryText,
                            ]}
                        >
                            {action.label}
                        </Text>
                    </Pressable>
                ))}
            </View>
            <JobHistoryDetailSheet state={record} />
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        band: {
            backgroundColor: theme.surfaceHighlight,
            borderBottomColor: theme.border,
            borderBottomWidth: 1,
            gap: 12,
            paddingHorizontal: 16,
            paddingVertical: 16,
        },
        offline: {
            backgroundColor: theme.warningOrangeLight,
        },
        message: {
            alignItems: 'flex-start',
            flexDirection: 'row',
            gap: 12,
        },
        copy: {
            flex: 1,
            gap: 4,
        },
        title: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '700',
        },
        offlineText: {
            color: theme.warningOrangeText,
        },
        body: {
            color: theme.textPrimary,
            fontSize: 14,
            lineHeight: 20,
        },
        actions: {
            flexDirection: 'row',
            gap: 8,
            marginLeft: 32,
        },
        button: {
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
        primary: {
            backgroundColor: theme.selectionFill,
            borderColor: theme.selectionFill,
        },
        buttonText: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        primaryText: {
            color: theme.selectionText,
            fontWeight: '700',
        },
        pressed: {
            opacity: 0.85,
        },
    });
