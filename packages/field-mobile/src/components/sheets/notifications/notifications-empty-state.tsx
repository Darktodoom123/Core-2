import { Text, View } from 'react-native';
import { Icon } from '../../common/Icon';
import { colors } from '../../nativeStyles';
import { styles } from './notifications-sheet-styles';
import type { NotificationsSheetState } from './use-notifications-sheet';

export function NotificationsEmptyState({
    state,
}: {
    state: NotificationsSheetState;
}) {
    const { includeSyncItems, isDarkHud, activeTab, isEmptyTab } = state;

    return (
        <>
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
                            color={isDarkHud ? '#34D399' : colors.greenDark}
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
        </>
    );
}
