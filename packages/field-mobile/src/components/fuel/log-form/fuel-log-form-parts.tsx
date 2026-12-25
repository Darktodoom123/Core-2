import { Pressable, StyleSheet, Text } from 'react-native';
import { useTheme } from '../../../theme';
import { Icon } from '../../common/Icon';

export function SmallAction({
    icon,
    title,
    onPress,
    disabled,
    testID,
}: {
    icon: 'camera' | 'trash';
    title: string;
    onPress: () => void;
    disabled: boolean;
    testID: string;
}) {
    const { theme } = useTheme();

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${title} receipt photo`}
            accessibilityState={{ disabled }}
            onPress={onPress}
            disabled={disabled}
            testID={testID}
            style={({ pressed }) => [
                styles.smallAction,
                { borderColor: theme.borderStrong },
                (pressed || disabled) && { opacity: disabled ? 0.5 : 0.8 },
            ]}
        >
            <Icon name={icon} size={16} color={theme.textPrimary} />
            <Text style={{ color: theme.textPrimary, fontWeight: '700' }}>
                {title}
            </Text>
        </Pressable>
    );
}

export const styles = StyleSheet.create({
    moreRow: {
        alignItems: 'center',
        borderBottomWidth: 1,
        borderTopWidth: 1,
        flexDirection: 'row',
        justifyContent: 'space-between',
        minHeight: 56,
    },
    moreText: {
        fontSize: 16,
        fontWeight: '500',
    },
    context: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    reference: { fontSize: 18, fontWeight: '700' },
    referenceCode: { fontSize: 12, fontWeight: '500' },
    group: { fontSize: 15, fontWeight: '700' },
    attached: { flexDirection: 'row', gap: 12, alignItems: 'center' },
    thumb: { width: 72, height: 88, borderRadius: 8 },
    reasonRow: {
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 48,
        borderTopWidth: 1,
        paddingTop: 6,
    },
    smallAction: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        minHeight: 48,
        paddingHorizontal: 12,
        borderRadius: 8,
        borderWidth: 1,
    },
});
