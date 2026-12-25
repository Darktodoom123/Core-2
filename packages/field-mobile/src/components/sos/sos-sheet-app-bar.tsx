import { Pressable, Text, View } from 'react-native';
import { Icon } from '../common/Icon';
import type { EmergencySosSheetState } from './use-emergency-sos-sheet';

export function SosSheetAppBar({ state }: { state: EmergencySosSheetState }) {
    const { onClose, theme, styles, topInset } = state;

    return (
        <View style={[styles.appBar, { paddingTop: topInset }]}>
            <Text accessibilityRole="header" style={styles.title}>
                Emergency SOS
            </Text>
            <Pressable
                accessibilityLabel="Close Emergency SOS"
                accessibilityRole="button"
                onPress={onClose}
                style={({ pressed }) => [
                    styles.close,
                    pressed && styles.pressed,
                ]}
            >
                <Icon color={theme.textPrimary} name="close" size={24} />
            </Pressable>
        </View>
    );
}
