import React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { Icon } from '../common/Icon';
import type { IconName } from '../common/Icon';
import { SyncChip } from './sync-chip';
import { useSyncStatus } from './sync-status-context';

export interface TileScreenHeaderProps {
    /** Kept for callers; the design has no eyebrow above the title. */
    category?: string;
    title: string;
    /** The context strip, e.g. "CRN-2504 · DSP-2026-0104". */
    context?: string;
    /** Used for the strip when no context is given. */
    subtitle?: string | React.ReactNode;
    onBack?: () => void;
    /** A full-screen form closes rather than goes back. */
    backIcon?: Extract<IconName, 'back' | 'close'>;
    backTestID?: string;
    backAccessibilityLabel?: string;
    backAccessibilityHint?: string;
    rightElement?: React.ReactNode;
    subtitleNumberOfLines?: number;
    titleTestID?: string;
    testID?: string;
    style?: StyleProp<ViewStyle>;
}

/**
 * Every tool screen's header: a 56dp app bar (back, title, one action) and a
 * context strip naming the unit and job, with the shared sync chip.
 */
export const TileScreenHeader: React.FC<TileScreenHeaderProps> = ({
    title,
    context,
    subtitle,
    onBack,
    backIcon = 'back',
    backTestID = 'tile-header-back-btn',
    backAccessibilityLabel = 'Back',
    backAccessibilityHint = 'Returns to previous screen',
    rightElement,
    subtitleNumberOfLines = 1,
    titleTestID,
    testID = 'tile-screen-header',
    style,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const sync = useSyncStatus();
    const stripContent = context ?? subtitle;
    const showStrip = Boolean(stripContent) || Boolean(sync);

    return (
        <View style={[styles.header, style]} testID={testID}>
            <View style={styles.appBar} testID="tile-screen-app-bar">
                {onBack ? (
                    <Pressable
                        accessibilityHint={backAccessibilityHint}
                        accessibilityLabel={backAccessibilityLabel}
                        accessibilityRole="button"
                        onPress={onBack}
                        style={({ pressed }) => [
                            styles.backButton,
                            pressed && styles.pressed,
                        ]}
                        testID={backTestID}
                    >
                        <Icon
                            color={theme.textPrimary}
                            name={backIcon}
                            size={24}
                        />
                    </Pressable>
                ) : null}
                <Text
                    accessibilityRole="header"
                    numberOfLines={1}
                    style={[styles.title, !onBack && styles.titleNoBack]}
                    testID={titleTestID}
                >
                    {title}
                </Text>
                {rightElement ? (
                    <View style={styles.rightSlot}>{rightElement}</View>
                ) : null}
            </View>

            {showStrip ? (
                <View style={styles.strip} testID="tile-screen-context">
                    <View style={styles.stripText}>
                        {typeof stripContent === 'string' ? (
                            <Text
                                numberOfLines={subtitleNumberOfLines}
                                style={styles.context}
                            >
                                {stripContent}
                            </Text>
                        ) : (
                            stripContent
                        )}
                    </View>
                    {sync ? (
                        <SyncChip
                            label={sync.label}
                            message={sync.message}
                            onPress={sync.onOpen}
                            tone={sync.tone}
                        />
                    ) : null}
                </View>
            ) : null}
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        header: {
            backgroundColor: theme.surface,
        },
        appBar: {
            alignItems: 'center',
            borderBottomColor: theme.border,
            borderBottomWidth: 1,
            flexDirection: 'row',
            minHeight: 56,
            paddingHorizontal: 4,
        },
        backButton: {
            alignItems: 'center',
            height: 48,
            justifyContent: 'center',
            width: 48,
        },
        pressed: {
            opacity: 0.75,
        },
        title: {
            color: theme.textPrimary,
            flex: 1,
            fontSize: 18,
            fontWeight: '700',
            paddingHorizontal: 4,
        },
        titleNoBack: {
            paddingLeft: 12,
        },
        rightSlot: {
            alignItems: 'center',
            flexDirection: 'row',
            justifyContent: 'flex-end',
            paddingRight: 8,
        },
        strip: {
            alignItems: 'center',
            backgroundColor: theme.surfaceHighlight,
            borderBottomColor: theme.border,
            borderBottomWidth: 1,
            flexDirection: 'row',
            minHeight: 36,
            paddingHorizontal: 16,
        },
        stripText: {
            flex: 1,
            minWidth: 0,
        },
        context: {
            color: theme.textPrimary,
            fontSize: 14,
            fontWeight: '500',
        },
    });
