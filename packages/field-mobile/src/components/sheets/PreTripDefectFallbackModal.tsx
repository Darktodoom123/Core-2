import React from 'react';
import {
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { Icon } from '../common/Icon';
import { ListRow, ListSurface } from '../common/list-row';
import { TileScreenHeader } from '../layout/tile-screen-header';

export interface PreTripDefectFallbackModalProps {
    visible: boolean;
    assetCode?: string;
    /** Opens the request to dispatch for a replacement unit. */
    onRequestReplacement: () => void;
    onStandby: () => void;
    onClose?: () => void;
}

/**
 * The pre-trip safety lockout (frame 32): a full screen with a red band that
 * says the unit failed, what happens next, and the two ways forward. The
 * unit is only locked once the inspection reaches the server.
 */
export const PreTripDefectFallbackModal: React.FC<
    PreTripDefectFallbackModalProps
> = ({ visible, assetCode, onRequestReplacement, onStandby, onClose }) => {
    const { isDarkHud, theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    return (
        <Modal
            animationType="slide"
            onRequestClose={onClose || onStandby}
            visible={visible}
        >
            <SafeAreaView
                edges={['top', 'bottom']}
                style={styles.screen}
                testID="pre-trip-defect-fallback-modal"
            >
                <TileScreenHeader
                    backAccessibilityHint="Closes the lockout screen"
                    backAccessibilityLabel="Dismiss"
                    backIcon="close"
                    backTestID="close-fallback-modal-btn"
                    context={assetCode}
                    onBack={onClose}
                    title="Safety lockout"
                />

                <ScrollView
                    bounces={false}
                    contentContainerStyle={styles.scrollContent}
                    showsVerticalScrollIndicator={false}
                    testID="pre-trip-defect-fallback-scroll"
                >
                    <View
                        style={[styles.band, isDarkHud && styles.darkBand]}
                        testID="safety-lockout-band"
                    >
                        <Icon color={theme.textOnDark} name="alert" size={40} />
                        <Text
                            accessibilityRole="header"
                            style={styles.bandTitle}
                        >
                            Pre-trip safety lockout
                        </Text>
                        <Text style={styles.bandBody}>
                            {`${assetCode ? `Unit ${assetCode}` : 'Your unit'} failed its pre-trip inspection. It is locked out of dispatch once your inspection reaches the server.`}
                        </Text>
                    </View>

                    <View style={styles.body}>
                        <Text accessibilityRole="header" style={styles.heading}>
                            What happens next
                        </Text>
                        <ListSurface>
                            <ListRow
                                icon="clock"
                                subtitle="Hours of Service keeps you clocked in."
                                title="You stay On Duty"
                            />
                            <ListRow
                                icon="lock"
                                subtitle="Until a mechanic verifies the repair."
                                title="Unit stays out of dispatch"
                            />
                            <ListRow
                                icon="crane"
                                subtitle="Your job updates when they do."
                                title="Dispatch assigns a new unit"
                            />
                        </ListSurface>
                    </View>
                </ScrollView>

                <View style={styles.actionBar}>
                    <Pressable
                        accessibilityHint="Keeps you On Duty while dispatch reassigns your work"
                        accessibilityRole="button"
                        onPress={onStandby}
                        style={({ pressed }) => [
                            styles.secondary,
                            pressed && styles.pressed,
                        ]}
                        testID="fallback-standby-btn"
                    >
                        <Text style={styles.secondaryText}>
                            Switch to Standby
                        </Text>
                    </Pressable>
                    <Pressable
                        accessibilityLabel="Ask dispatch for a replacement unit"
                        accessibilityRole="button"
                        onPress={onRequestReplacement}
                        style={({ pressed }) => [
                            styles.primary,
                            pressed && styles.pressed,
                        ]}
                        testID="fallback-request-replacement-btn"
                    >
                        <Text style={styles.primaryText}>
                            Ask dispatch for a replacement
                        </Text>
                    </Pressable>
                </View>
            </SafeAreaView>
        </Modal>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        screen: {
            backgroundColor: theme.canvas,
            flex: 1,
        },
        band: {
            backgroundColor: theme.hazardRed,
            gap: 8,
            paddingBottom: 24,
            paddingHorizontal: 16,
            paddingTop: 24,
        },
        darkBand: {
            backgroundColor: theme.hazardRedLight,
        },
        bandTitle: {
            color: theme.textOnDark,
            fontSize: 22,
            fontWeight: '700',
            marginTop: 8,
        },
        bandBody: {
            color: theme.textOnDark,
            fontSize: 16,
            lineHeight: 22,
        },
        scrollContent: {
            flexGrow: 1,
            paddingBottom: 24,
        },
        body: {
            gap: 8,
            paddingHorizontal: 16,
            paddingTop: 24,
        },
        heading: {
            color: theme.textSecondary,
            fontSize: 14,
            fontWeight: '700',
        },
        actionBar: {
            backgroundColor: theme.surface,
            borderTopColor: theme.border,
            borderTopWidth: 1,
            gap: 12,
            paddingBottom: 16,
            paddingHorizontal: 16,
            paddingTop: 16,
        },
        secondary: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            justifyContent: 'center',
            minHeight: 48,
        },
        secondaryText: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        primary: {
            alignItems: 'center',
            backgroundColor: theme.brandAmber,
            borderRadius: 12,
            justifyContent: 'center',
            minHeight: 56,
        },
        primaryText: {
            color: theme.surfaceDark,
            fontSize: 16,
            fontWeight: '700',
        },
        pressed: {
            opacity: 0.82,
        },
    });
