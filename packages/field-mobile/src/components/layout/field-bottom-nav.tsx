import React, { useContext } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { Icon } from '../common/Icon';
import type { IconName } from '../common/Icon';
import { EmergencySosButton } from '../sos/emergency-sos-button';

export type FieldNavItem = 'today' | 'profile';
export type FieldScreen = FieldNavItem;

export interface FieldBottomNavProps {
    activeItem: FieldScreen;
    onSelect: (item: FieldNavItem) => void;
    onSosHoldComplete: () => void;
    sosDisabled?: boolean;
}

interface NavTabProps {
    item: FieldNavItem;
    label: string;
    icon: IconName;
    selected: boolean;
    onSelect: (item: FieldNavItem) => void;
    testID: string;
}

/** One tab: an ink line on the top edge marks the open one (tab selection rule). */
const NavTab: React.FC<NavTabProps> = ({
    item,
    label,
    icon,
    selected,
    onSelect,
    testID,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const color = selected ? theme.textPrimary : theme.textSecondary;

    return (
        <Pressable
            accessibilityLabel={label}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onSelect(item)}
            style={({ pressed }) => [styles.item, pressed && styles.pressed]}
            testID={testID}
        >
            <View style={[styles.marker, selected && styles.markerOn]} />
            <Icon color={color} name={icon} size={24} />
            <Text style={[styles.label, selected && styles.labelOn]}>
                {label}
            </Text>
        </Pressable>
    );
};

/**
 * The bottom bar (frame 3): a flat, full-width bar on the surface colour
 * with Home, the raised SOS button, and Profile.
 */
export const FieldBottomNav: React.FC<FieldBottomNavProps> = ({
    activeItem,
    onSelect,
    onSosHoldComplete,
    sosDisabled = false,
}) => {
    const insets = useContext(SafeAreaInsetsContext);
    const bottomInset = insets?.bottom ?? 0;
    const styles = useThemedStyles(createStyles);

    return (
        <View
            accessibilityLabel="Field mobile navigation"
            style={[styles.bar, { paddingBottom: Math.max(12, bottomInset) }]}
            testID="field-bottom-nav-dock"
        >
            <View style={styles.row} testID="bottom-nav-bar">
                <NavTab
                    icon="home"
                    item="today"
                    label="Home"
                    onSelect={onSelect}
                    selected={activeItem === 'today'}
                    testID="bottom-nav-home"
                />
                <View style={styles.sosItem} testID="bottom-nav-sos-slot">
                    <EmergencySosButton
                        disabled={sosDisabled}
                        onHoldComplete={onSosHoldComplete}
                    />
                </View>
                <NavTab
                    icon="profile"
                    item="profile"
                    label="Profile"
                    onSelect={onSelect}
                    selected={activeItem === 'profile'}
                    testID="bottom-nav-profile"
                />
            </View>
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        bar: {
            backgroundColor: theme.surfaceDock,
            borderTopColor: theme.border,
            borderTopWidth: 1,
            elevation: 6,
            overflow: 'visible',
            shadowColor: theme.surfaceShadow,
            shadowOffset: { width: 0, height: -2 },
            shadowOpacity: 0.08,
            shadowRadius: 6,
        },
        row: {
            alignItems: 'flex-start',
            flexDirection: 'row',
            overflow: 'visible',
        },
        item: {
            alignItems: 'center',
            flex: 1,
            gap: 2,
            minHeight: 64,
            paddingBottom: 6,
        },
        marker: {
            backgroundColor: 'transparent',
            borderBottomLeftRadius: 2,
            borderBottomRightRadius: 2,
            height: 3,
            marginBottom: 7,
            width: 48,
        },
        markerOn: {
            backgroundColor: theme.selectionFill,
        },
        label: {
            color: theme.textSecondary,
            fontSize: 12,
            fontWeight: '500',
        },
        labelOn: {
            color: theme.textPrimary,
            fontWeight: '700',
        },
        sosItem: {
            alignItems: 'center',
            overflow: 'visible',
            paddingHorizontal: 8,
            zIndex: 10,
        },
        pressed: {
            opacity: 0.75,
        },
    });
