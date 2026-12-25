import { Pressable, Text, View } from 'react-native';
import { styles } from './notifications-sheet-styles';
import type { NotificationsSheetState } from './use-notifications-sheet';

export function NotificationsSheetTabs({
    state,
}: {
    state: NotificationsSheetState;
}) {
    const {
        includeSyncItems,
        isDarkHud,
        activeTab,
        setActiveTab,
        totalAlerts,
        totalDispatches,
        totalOutbox,
        totalItems,
    } = state;

    return (
        <>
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
                            All {totalItems > 0 ? `(${totalItems})` : ''}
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
                            Alerts {totalAlerts > 0 ? `(${totalAlerts})` : ''}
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
                            {totalDispatches > 0 ? `(${totalDispatches})` : ''}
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
                            Outbox {totalOutbox > 0 ? `(${totalOutbox})` : ''}
                        </Text>
                    </Pressable>
                </View>
            ) : null}
        </>
    );
}
