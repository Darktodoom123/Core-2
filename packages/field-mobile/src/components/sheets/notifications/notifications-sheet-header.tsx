import { Pressable, Text, View } from 'react-native';
import { Icon } from '../../common/Icon';
import { styles } from './notifications-sheet-styles';
import type { NotificationsSheetState } from './use-notifications-sheet';

export function NotificationsSheetHeader({
    state,
}: {
    state: NotificationsSheetState;
}) {
    const { isDarkHud, totalAttention, handleClose, panResponder } = state;

    return (
        <>
            {/* Gesture Handle & Header Bar */}
            <View {...panResponder.panHandlers} style={styles.dragZone}>
                <View style={[styles.handle, isDarkHud && styles.darkHandle]} />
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
                                        isDarkHud && styles.darkBadgeText,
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
        </>
    );
}
