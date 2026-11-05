import React, { useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Pressable,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import { Icon } from '../../../components/common/Icon';
import type { IconName } from '../../../components/common/Icon';
import type { FieldApiClient } from '../../../services/apiClient';
import { useTheme, useThemedStyles } from '../../../theme';
import type { ThemeColors } from '../../../theme';
import type {
    ActiveSessionItem,
    SecurityActivityItem,
    SecurityActivityResponse,
} from '../../../types/account';

const getSessionIcon = (platform?: string, deviceType?: string): IconName => {
    const p = (platform || '').toLowerCase();
    const d = (deviceType || '').toLowerCase();

    if (d === 'tablet') {
        return 'tablet';
    }

    if (
        d === 'desktop' ||
        p.includes('windows') ||
        p.includes('mac') ||
        p.includes('linux')
    ) {
        return 'laptop';
    }

    if (p.includes('android')) {
        return 'logo-android';
    }

    if (
        p.includes('ios') ||
        p.includes('apple') ||
        p.includes('iphone') ||
        p.includes('ipad')
    ) {
        return 'logo-apple';
    }

    return 'laptop';
};

export interface ActivityTabProps {
    sessions: ActiveSessionItem[];
    recentActivity: SecurityActivityResponse;
    apiClient: FieldApiClient;
    onRevokeOthersClick: () => void;
    onSessionsUpdated: () => void;
}

export const ActivityTab: React.FC<ActivityTabProps> = ({
    sessions,
    recentActivity,
    apiClient,
    onRevokeOthersClick,
    onSessionsUpdated,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const [revokingSessionId, setRevokingSessionId] = useState<string | null>(
        null,
    );
    const [prevRecentActivity, setPrevRecentActivity] =
        useState(recentActivity);
    const [activityList, setActivityList] = useState<SecurityActivityItem[]>(
        recentActivity.data || [],
    );
    const [currentPage, setCurrentPage] = useState(
        recentActivity.current_page || 1,
    );
    const [lastPage, setLastPage] = useState(recentActivity.last_page || 1);
    const [isLoadingMoreActivity, setIsLoadingMoreActivity] = useState(false);
    const [feedback, setFeedback] = useState<string | null>(null);

    if (recentActivity !== prevRecentActivity) {
        setPrevRecentActivity(recentActivity);
        setActivityList(recentActivity.data || []);
        setCurrentPage(recentActivity.current_page || 1);
        setLastPage(recentActivity.last_page || 1);
    }

    const executeRevokeSingleSession = async (sessionId: string) => {
        setRevokingSessionId(sessionId);
        setFeedback(null);

        try {
            await apiClient.revokeSession(sessionId);
            setFeedback('Session revoked successfully.');
            setTimeout(() => setFeedback(null), 3000);
            onSessionsUpdated();
        } catch (err: any) {
            setFeedback(err.message || 'Failed to revoke session.');
        } finally {
            setRevokingSessionId(null);
        }
    };

    const handleRevokeSingleSession = (
        sessionId: string,
        sessionLabel?: string,
    ) => {
        Alert.alert(
            'Sign Out Session',
            `Are you sure you want to sign out ${sessionLabel || 'this session'}?`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Sign Out',
                    style: 'destructive',
                    onPress: () => void executeRevokeSingleSession(sessionId),
                },
            ],
        );
    };

    const handleLoadMoreActivity = async () => {
        if (currentPage >= lastPage || isLoadingMoreActivity) {
            return;
        }

        setIsLoadingMoreActivity(true);

        try {
            const nextPage = currentPage + 1;
            const res = await apiClient.getAccountActivity({ page: nextPage });
            const items = Array.isArray(res) ? res : res?.data || [];
            setActivityList((prev) => [...prev, ...items]);

            if (!Array.isArray(res) && res?.current_page !== undefined) {
                setCurrentPage(res.current_page);
                setLastPage(res.last_page || lastPage);
            } else {
                setCurrentPage(nextPage);
            }
        } catch (err: any) {
            setFeedback(err.message || 'Failed to load more activity.');
        } finally {
            setIsLoadingMoreActivity(false);
        }
    };

    const currentSession = sessions.find((s) => s.is_current) || sessions[0];
    const otherSessions = currentSession
        ? sessions.filter((s) => s.id !== currentSession.id)
        : [];

    const deviceLine = (session: ActiveSessionItem) =>
        [session.browser, session.platform, session.location]
            .filter(Boolean)
            .join(' · ');

    return (
        <View style={styles.container} testID="activity-tab">
            {feedback ? (
                <View
                    style={[
                        styles.feedbackBanner,
                        feedback.includes('successfully')
                            ? styles.feedbackSuccess
                            : styles.feedbackError,
                    ]}
                >
                    <Text
                        style={[
                            styles.feedbackText,
                            feedback.includes('successfully')
                                ? styles.feedbackSuccessText
                                : styles.feedbackErrorText,
                        ]}
                    >
                        {feedback}
                    </Text>
                </View>
            ) : null}

            {currentSession ? (
                <>
                    <Text accessibilityRole="header" style={styles.heading}>
                        This phone
                    </Text>
                    <View style={styles.surface}>
                        <View style={styles.row}>
                            <View style={styles.iconCircle}>
                                <Icon
                                    color={theme.textPrimary}
                                    name={getSessionIcon(
                                        currentSession.platform,
                                        currentSession.device_type,
                                    )}
                                    size={20}
                                />
                            </View>
                            <View style={styles.flex}>
                                <Text style={styles.rowTitle}>
                                    {currentSession.device_label ||
                                        'This phone'}
                                </Text>
                                <Text style={styles.secondary}>
                                    {deviceLine(currentSession)}
                                </Text>
                            </View>
                            <View style={[styles.chip, styles.okChip]}>
                                <Text style={[styles.chipText, styles.okText]}>
                                    Active now
                                </Text>
                            </View>
                        </View>
                    </View>
                </>
            ) : null}

            {otherSessions.length > 0 ? (
                <>
                    <Text accessibilityRole="header" style={styles.heading}>
                        {`Other sessions (${otherSessions.length})`}
                    </Text>
                    <View style={styles.surface}>
                        {otherSessions.map((session, index) => {
                            const isRevoking = revokingSessionId === session.id;

                            return (
                                <View
                                    key={session.id}
                                    style={[
                                        styles.row,
                                        index > 0 && styles.divider,
                                    ]}
                                    testID={`session-item-${session.id}`}
                                >
                                    <View style={styles.iconCircle}>
                                        <Icon
                                            color={theme.textPrimary}
                                            name={getSessionIcon(
                                                session.platform,
                                                session.device_type,
                                            )}
                                            size={20}
                                        />
                                    </View>
                                    <View style={styles.flex}>
                                        <Text style={styles.rowTitle}>
                                            {session.device_label ||
                                                'Web / Device'}
                                        </Text>
                                        <Text style={styles.secondary}>
                                            {deviceLine(session)}
                                        </Text>
                                        {session.last_active_human ? (
                                            <Text style={styles.secondary}>
                                                {`Active ${session.last_active_human}`}
                                            </Text>
                                        ) : null}
                                    </View>
                                    <Pressable
                                        accessibilityLabel={`Sign out session ${session.device_label}`}
                                        accessibilityRole="button"
                                        disabled={isRevoking}
                                        onPress={() =>
                                            handleRevokeSingleSession(
                                                session.id,
                                                session.device_label,
                                            )
                                        }
                                        style={({ pressed }) => [
                                            styles.textButton,
                                            pressed && styles.pressed,
                                        ]}
                                        testID={`revoke-session-${session.id}`}
                                    >
                                        {isRevoking ? (
                                            <ActivityIndicator
                                                color={theme.hazardRed}
                                                size="small"
                                            />
                                        ) : (
                                            <Text style={styles.dangerText}>
                                                Sign out
                                            </Text>
                                        )}
                                    </Pressable>
                                </View>
                            );
                        })}
                        <Pressable
                            accessibilityLabel="Revoke other sessions"
                            accessibilityRole="button"
                            onPress={onRevokeOthersClick}
                            style={({ pressed }) => [
                                styles.row,
                                styles.divider,
                                styles.compactRow,
                                pressed && styles.rowPressed,
                            ]}
                            testID="btn-revoke-others"
                        >
                            <View
                                style={[styles.iconCircle, styles.dangerCircle]}
                            >
                                <Icon
                                    color={theme.hazardRedText}
                                    name="log-out"
                                    size={20}
                                />
                            </View>
                            <Text style={[styles.rowTitle, styles.dangerTitle]}>
                                Sign out everywhere else
                            </Text>
                        </Pressable>
                    </View>
                </>
            ) : null}

            <Text accessibilityRole="header" style={styles.heading}>
                Recent activity
            </Text>
            <View style={styles.surface}>
                {activityList.length === 0 ? (
                    <Text style={styles.empty}>
                        No security activity events recorded yet.
                    </Text>
                ) : (
                    activityList.map((item, index) => {
                        const isSuccess = item.outcome === 'success';

                        return (
                            <View
                                key={item.id}
                                style={[
                                    styles.row,
                                    index > 0 && styles.divider,
                                ]}
                                testID={`activity-item-${item.id}`}
                            >
                                <View style={styles.iconCircle}>
                                    <Icon
                                        color={theme.textPrimary}
                                        name={
                                            isSuccess ? 'shield-check' : 'alert'
                                        }
                                        size={20}
                                    />
                                </View>
                                <View style={styles.flex}>
                                    <Text style={styles.rowTitle}>
                                        {item.event_label || item.action}
                                    </Text>
                                    <Text style={styles.secondary}>
                                        {[
                                            item.device_label,
                                            item.occurred_at_human,
                                        ]
                                            .filter(Boolean)
                                            .join(' · ')}
                                    </Text>
                                </View>
                                <View
                                    style={[
                                        styles.chip,
                                        isSuccess
                                            ? styles.okChip
                                            : styles.badChip,
                                    ]}
                                >
                                    <Text
                                        style={[
                                            styles.chipText,
                                            isSuccess
                                                ? styles.okText
                                                : styles.badText,
                                        ]}
                                    >
                                        {isSuccess ? 'Success' : 'Failed'}
                                    </Text>
                                </View>
                            </View>
                        );
                    })
                )}
            </View>

            {currentPage < lastPage ? (
                <Pressable
                    accessibilityLabel="Load more activity"
                    accessibilityRole="button"
                    disabled={isLoadingMoreActivity}
                    onPress={handleLoadMoreActivity}
                    style={({ pressed }) => [
                        styles.loadMore,
                        pressed && styles.pressed,
                    ]}
                    testID="load-more-activity-btn"
                >
                    {isLoadingMoreActivity ? (
                        <ActivityIndicator
                            color={theme.textSecondary}
                            size="small"
                        />
                    ) : (
                        <Text style={styles.loadMoreText}>
                            Load more activity
                        </Text>
                    )}
                </Pressable>
            ) : null}
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        container: {
            gap: 8,
        },
        flex: {
            flex: 1,
            minWidth: 0,
        },
        feedbackBanner: {
            borderRadius: 12,
            borderWidth: 1,
            padding: 12,
        },
        feedbackSuccess: {
            backgroundColor: theme.successEmeraldLight,
            borderColor: theme.successEmerald,
        },
        feedbackError: {
            backgroundColor: theme.hazardRedLight,
            borderColor: theme.hazardRed,
        },
        feedbackText: {
            fontSize: 14,
            fontWeight: '500',
        },
        feedbackSuccessText: {
            color: theme.successEmeraldText,
        },
        feedbackErrorText: {
            color: theme.hazardRedText,
        },
        heading: {
            color: theme.textSecondary,
            fontSize: 14,
            fontWeight: '700',
            marginTop: 16,
        },
        surface: {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: 12,
            borderWidth: 1,
            overflow: 'hidden',
        },
        row: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 16,
            minHeight: 72,
            paddingHorizontal: 16,
            paddingVertical: 12,
        },
        compactRow: {
            minHeight: 56,
        },
        rowPressed: {
            backgroundColor: theme.surfaceHighlight,
        },
        divider: {
            borderTopColor: theme.border,
            borderTopWidth: 1,
        },
        iconCircle: {
            alignItems: 'center',
            backgroundColor: theme.borderSubtle,
            borderRadius: 20,
            height: 40,
            justifyContent: 'center',
            width: 40,
        },
        dangerCircle: {
            backgroundColor: theme.hazardRedLight,
        },
        rowTitle: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        dangerTitle: {
            color: theme.hazardRedText,
            flex: 1,
        },
        secondary: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 19,
        },
        chip: {
            alignItems: 'center',
            borderRadius: 999,
            justifyContent: 'center',
            minHeight: 28,
            paddingHorizontal: 10,
        },
        chipText: {
            fontSize: 12,
            fontWeight: '700',
        },
        okChip: { backgroundColor: theme.successEmeraldLight },
        okText: { color: theme.successEmeraldText },
        badChip: { backgroundColor: theme.hazardRedLight },
        badText: { color: theme.hazardRedText },
        textButton: {
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 48,
            minWidth: 72,
            paddingHorizontal: 8,
        },
        dangerText: {
            color: theme.hazardRedText,
            fontSize: 14,
            fontWeight: '700',
        },
        empty: {
            color: theme.textSecondary,
            fontSize: 14,
            padding: 16,
        },
        loadMore: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            justifyContent: 'center',
            marginTop: 8,
            minHeight: 56,
        },
        loadMoreText: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        pressed: {
            opacity: 0.7,
        },
    });
