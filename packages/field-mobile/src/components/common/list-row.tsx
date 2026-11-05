import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { Icon } from './Icon';
import type { IconName } from './Icon';

export interface ListSurfaceProps {
    children: React.ReactNode;
    testID?: string;
}

/** One white surface holding rows; each row after the first gets a hairline. */
export const ListSurface: React.FC<ListSurfaceProps> = ({
    children,
    testID,
}) => {
    const styles = useThemedStyles(createStyles);
    const rows = React.Children.toArray(children).filter(Boolean);

    return (
        <View style={styles.surface} testID={testID}>
            {rows.map((row, index) => (
                <View
                    key={index}
                    style={index > 0 ? styles.divider : undefined}
                >
                    {row}
                </View>
            ))}
        </View>
    );
};

export interface ListRowProps {
    icon?: IconName;
    title: string;
    subtitle?: string | null;
    /** Extra content under the subtitle, such as a status chip. */
    children?: React.ReactNode;
    /** Content at the row's end, such as a status chip. */
    trailing?: React.ReactNode;
    onPress?: () => void;
    /** Spoken in place of the title and subtitle, e.g. "Equipment: CRN-7". */
    accessibilityLabel?: string;
    accessibilityHint?: string;
    testID?: string;
}

/** A 40dp icon circle, a 16sp title and a grey line under it. */
export const ListRow: React.FC<ListRowProps> = ({
    icon,
    title,
    subtitle,
    children,
    trailing,
    onPress,
    accessibilityLabel,
    accessibilityHint,
    testID,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const body = (
        <>
            {icon ? (
                <View style={styles.leading}>
                    <Icon color={theme.textPrimary} name={icon} size={20} />
                </View>
            ) : null}
            <View style={styles.text}>
                <Text selectable={!onPress} style={styles.title}>
                    {title}
                </Text>
                {subtitle ? (
                    <Text selectable={!onPress} style={styles.subtitle}>
                        {subtitle}
                    </Text>
                ) : null}
                {children}
            </View>
            {trailing}
            {onPress ? (
                <Icon
                    color={theme.textSecondary}
                    name="chevron-right"
                    size={20}
                />
            ) : null}
        </>
    );

    if (!onPress) {
        return (
            <View style={styles.row} testID={testID}>
                {body}
            </View>
        );
    }

    return (
        <Pressable
            accessibilityHint={accessibilityHint}
            accessibilityLabel={accessibilityLabel}
            accessibilityRole="button"
            onPress={onPress}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            testID={testID}
        >
            {body}
        </Pressable>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        surface: {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: 12,
            borderWidth: 1,
            overflow: 'hidden',
        },
        divider: {
            borderTopColor: theme.border,
            borderTopWidth: 1,
        },
        row: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 16,
            minHeight: 68,
            paddingHorizontal: 16,
            paddingVertical: 12,
        },
        leading: {
            alignItems: 'center',
            backgroundColor: theme.borderSubtle,
            borderRadius: 20,
            height: 40,
            justifyContent: 'center',
            width: 40,
        },
        text: {
            flex: 1,
            gap: 4,
        },
        title: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
            lineHeight: 21,
        },
        subtitle: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 19,
        },
        pressed: {
            backgroundColor: theme.surfaceHighlight,
        },
    });
