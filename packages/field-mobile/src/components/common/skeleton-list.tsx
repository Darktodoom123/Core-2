import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, View } from 'react-native';
import { useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';

export interface SkeletonListProps {
    /** How many placeholder rows to draw. */
    rows?: number;
    /** Spoken to screen readers, e.g. "Loading dispatch orders". */
    label: string;
    testID: string;
}

/**
 * Grey placeholder rows in the shape of the list that is loading: an icon
 * circle and two lines each. They pulse gently, and hold still when the
 * operator has asked for reduced motion.
 */
export const SkeletonList: React.FC<SkeletonListProps> = ({
    rows = 3,
    label,
    testID,
}) => {
    const styles = useThemedStyles(createStyles);
    const [pulse] = useState(() => new Animated.Value(1));

    useEffect(() => {
        let loop: Animated.CompositeAnimation | null = null;
        let mounted = true;

        void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
            if (!mounted || reduce) {
                return;
            }

            loop = Animated.loop(
                Animated.sequence([
                    Animated.timing(pulse, {
                        duration: 700,
                        toValue: 0.5,
                        useNativeDriver: true,
                    }),
                    Animated.timing(pulse, {
                        duration: 700,
                        toValue: 1,
                        useNativeDriver: true,
                    }),
                ]),
            );
            loop.start();
        });

        return () => {
            mounted = false;
            loop?.stop();
        };
    }, [pulse]);

    return (
        <View
            accessibilityLabel={label}
            accessibilityLiveRegion="polite"
            accessibilityRole="progressbar"
            accessible
            style={styles.surface}
            testID={testID}
        >
            {Array.from({ length: rows }, (_, index) => (
                <Animated.View
                    key={index}
                    style={[
                        styles.row,
                        index > 0 && styles.divider,
                        { opacity: pulse },
                    ]}
                    testID={`${testID}-row`}
                >
                    <View style={styles.circle} />
                    <View style={styles.lines}>
                        <View style={[styles.line, styles.lineLong]} />
                        <View style={[styles.line, styles.lineShort]} />
                    </View>
                </Animated.View>
            ))}
        </View>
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
        row: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 16,
            minHeight: 72,
            paddingHorizontal: 16,
        },
        divider: {
            borderTopColor: theme.border,
            borderTopWidth: 1,
        },
        circle: {
            backgroundColor: theme.border,
            borderRadius: 20,
            height: 40,
            width: 40,
        },
        lines: {
            flex: 1,
            gap: 8,
        },
        line: {
            backgroundColor: theme.border,
            borderRadius: 6,
            height: 12,
        },
        lineLong: {
            width: '70%',
        },
        lineShort: {
            width: '45%',
        },
    });
