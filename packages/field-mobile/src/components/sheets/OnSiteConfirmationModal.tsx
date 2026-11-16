import React from 'react';
import {
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { Icon } from '../common/Icon';

export interface OnSiteConfirmationModalProps {
    visible: boolean;
    assetCode?: string;
    onConfirm: () => void;
    onCancel: () => void;
}

/**
 * Confirms the operator is at the unit before it starts, as a bottom sheet.
 * Starting the unit is not jobsite arrival: "on site" means the jobsite only.
 */
export const OnSiteConfirmationModal: React.FC<
    OnSiteConfirmationModalProps
> = ({ visible, assetCode = 'your unit', onConfirm, onCancel }) => {
    const { theme } = useTheme();
    const insets = useSafeAreaInsets();
    const styles = useThemedStyles(createStyles);

    return (
        <Modal
            animationType="slide"
            onRequestClose={onCancel}
            transparent
            visible={visible}
        >
            <View style={styles.overlay} testID="on-site-confirmation-modal">
                <View style={[styles.sheet, { paddingBottom: insets.bottom }]}>
                    <View style={styles.handle} />
                    <ScrollView
                        bounces={false}
                        style={styles.bodyScroll}
                        testID="on-site-confirmation-scroll"
                    >
                        <View style={styles.body}>
                            <View style={styles.titleRow}>
                                <View style={styles.iconCircle}>
                                    <Icon
                                        color={theme.successEmeraldText}
                                        name="pin"
                                        size={24}
                                    />
                                </View>
                                <Text
                                    accessibilityRole="header"
                                    style={styles.title}
                                >
                                    Start {assetCode}?
                                </Text>
                            </View>

                            <Text style={styles.prompt}>
                                Confirm you're at {assetCode}. Location sharing
                                turns on for this unit.
                            </Text>

                            <View
                                style={styles.privacy}
                                testID="on-site-privacy-note"
                            >
                                <Icon
                                    color={theme.textSecondary}
                                    name="alert-circle"
                                    size={20}
                                />
                                <Text style={styles.privacyText}>
                                    Your location isn't shared on the way here,
                                    only while you run this unit.
                                </Text>
                            </View>
                        </View>
                    </ScrollView>

                    <View style={styles.actions}>
                        <Pressable
                            accessibilityLabel="Cancel starting the unit"
                            accessibilityRole="button"
                            onPress={onCancel}
                            style={({ pressed }) => [
                                styles.cancel,
                                pressed && styles.pressed,
                            ]}
                            testID="cancel-on-site-btn"
                        >
                            <Text style={styles.cancelText}>Cancel</Text>
                        </Pressable>
                        <Pressable
                            accessibilityLabel="Start unit"
                            accessibilityRole="button"
                            onPress={onConfirm}
                            style={({ pressed }) => [
                                styles.confirm,
                                pressed && styles.pressed,
                            ]}
                            testID="confirm-on-site-btn"
                        >
                            <Text style={styles.confirmText}>Start unit</Text>
                        </Pressable>
                    </View>
                </View>
            </View>
        </Modal>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        overlay: {
            backgroundColor: `${theme.surfaceDark}B8`,
            flex: 1,
            justifyContent: 'flex-end',
        },
        sheet: {
            backgroundColor: theme.surfaceElevated,
            borderTopLeftRadius: 16,
            borderTopRightRadius: 16,
            maxHeight: '90%',
            paddingTop: 8,
        },
        bodyScroll: {
            flexShrink: 1,
        },
        handle: {
            alignSelf: 'center',
            backgroundColor: theme.borderStrong,
            borderRadius: 2,
            height: 4,
            marginBottom: 12,
            width: 32,
        },
        body: {
            gap: 12,
            paddingBottom: 24,
            paddingHorizontal: 16,
        },
        titleRow: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 12,
        },
        iconCircle: {
            alignItems: 'center',
            backgroundColor: theme.successEmeraldLight,
            borderRadius: 20,
            height: 40,
            justifyContent: 'center',
            width: 40,
        },
        title: {
            color: theme.textPrimary,
            flex: 1,
            fontSize: 18,
            fontWeight: '700',
        },
        prompt: {
            color: theme.textPrimary,
            fontSize: 16,
            lineHeight: 22,
        },
        privacy: {
            alignItems: 'flex-start',
            backgroundColor: theme.surfaceHighlight,
            borderColor: theme.border,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 12,
            padding: 12,
        },
        privacyText: {
            color: theme.textSecondary,
            flex: 1,
            fontSize: 14,
            lineHeight: 20,
        },
        actions: {
            alignItems: 'center',
            borderTopColor: theme.border,
            borderTopWidth: 1,
            flexDirection: 'row',
            gap: 12,
            padding: 16,
        },
        cancel: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            flex: 1,
            justifyContent: 'center',
            minHeight: 48,
        },
        cancelText: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        confirm: {
            alignItems: 'center',
            backgroundColor: theme.brandAmber,
            borderRadius: 12,
            flex: 2,
            justifyContent: 'center',
            minHeight: 56,
        },
        confirmText: {
            color: theme.surfaceDark,
            fontSize: 16,
            fontWeight: '700',
        },
        pressed: {
            transform: [{ scale: 0.985 }],
        },
    });
