import React, { useEffect, useState } from 'react';
import {
    AccessibilityInfo,
    Animated,
    Easing,
    Image,
    StyleSheet,
    Text,
    useWindowDimensions,
} from 'react-native';
import launchArt from '../../../assets/launch-art.png';
import launchPlate from '../../../assets/launch-plate.png';
import { colors } from '../nativeStyles';

/** Penpot frames are drawn on a 390dp-wide phone. */
const DESIGN_WIDTH = 390;

/**
 * The artwork's crop at each beat, as offset from the resolved crop (L4) and
 * scale, in design units. Taken from Penpot frames L2, L3 and L4.
 */
const BEATS = {
    detail: { x: -145, y: -78, scale: 2 },
    daylight: { x: 0.5, y: 12, scale: 475 / 430 },
    resolved: { x: 0, y: 0, scale: 1 },
} as const;

/** Story beats from the "Launch timing" board, in milliseconds. */
export const LAUNCH_TIMING = {
    detailHold: 160,
    detailDissolve: 220,
    daylightHold: 180,
    daylightDissolve: 260,
    resolvedHold: 220,
    identityIn: 200,
    identityHold: 420,
    handoff: 200,
} as const;

export interface LaunchScreenProps {
    onDone: () => void;
}

/**
 * The Alibaton launch: the illustration pulls back from a detail to the full
 * mark, then the wordmark appears and the screen fades into the app. With
 * reduce motion on, it shows the final frame (L6) without movement.
 */
export const LaunchScreen: React.FC<LaunchScreenProps> = ({ onDone }) => {
    const { width } = useWindowDimensions();
    const unit = width / DESIGN_WIDTH;
    const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);
    const [beat] = useState(() => new Animated.Value(0));
    const [identity] = useState(() => new Animated.Value(0));
    const [screen] = useState(() => new Animated.Value(1));

    useEffect(() => {
        let mounted = true;
        void AccessibilityInfo.isReduceMotionEnabled()
            .then((enabled) => {
                if (mounted) {
                    setReduceMotion(enabled);
                }
            })
            .catch(() => {
                if (mounted) {
                    setReduceMotion(true);
                }
            });

        return () => {
            mounted = false;
        };
    }, []);

    useEffect(() => {
        if (reduceMotion === null) {
            return;
        }

        const t = LAUNCH_TIMING;
        const easing = Easing.out(Easing.cubic);
        const fadeOut = Animated.timing(screen, {
            duration: t.handoff,
            toValue: 0,
            useNativeDriver: true,
        });
        const sequence = reduceMotion
            ? Animated.sequence([
                  Animated.delay(t.identityHold),
                  Animated.timing(screen, {
                      duration: 0,
                      toValue: 0,
                      useNativeDriver: true,
                  }),
              ])
            : Animated.sequence([
                  Animated.delay(t.detailHold),
                  Animated.timing(beat, {
                      duration: t.detailDissolve,
                      easing,
                      toValue: 1,
                      useNativeDriver: true,
                  }),
                  Animated.delay(t.daylightHold),
                  Animated.timing(beat, {
                      duration: t.daylightDissolve,
                      easing,
                      toValue: 2,
                      useNativeDriver: true,
                  }),
                  Animated.delay(t.resolvedHold),
                  Animated.timing(identity, {
                      duration: t.identityIn,
                      toValue: 1,
                      useNativeDriver: true,
                  }),
                  Animated.delay(t.identityHold),
                  fadeOut,
              ]);

        if (reduceMotion) {
            beat.setValue(2);
            identity.setValue(1);
        }

        sequence.start(({ finished }) => {
            if (finished) {
                onDone();
            }
        });

        return () => sequence.stop();
    }, [beat, identity, onDone, reduceMotion, screen]);

    const along = (key: 'x' | 'y' | 'scale') =>
        beat.interpolate({
            inputRange: [0, 1, 2],
            outputRange: [
                BEATS.detail[key] * (key === 'scale' ? 1 : unit),
                BEATS.daylight[key] * (key === 'scale' ? 1 : unit),
                BEATS.resolved[key] * (key === 'scale' ? 1 : unit),
            ],
        });

    return (
        <Animated.View
            accessibilityLabel="Starting Alibaton"
            accessibilityRole="image"
            accessible
            style={[styles.screen, { opacity: screen }]}
            testID="launch-screen"
        >
            <Animated.Image
                accessible={false}
                resizeMode="cover"
                source={launchArt}
                style={[
                    styles.art,
                    {
                        height: 764 * unit,
                        left: -20 * unit,
                        width: 430 * unit,
                        transform: [
                            { translateX: along('x') },
                            { translateY: along('y') },
                            { scale: along('scale') },
                        ],
                    },
                ]}
            />
            <Image
                accessible={false}
                resizeMode="stretch"
                source={launchPlate}
                style={[styles.plate, { height: 304 * unit }]}
            />
            <Animated.View
                style={[
                    styles.identity,
                    {
                        bottom: 94 * unit,
                        left: 24 * unit,
                        opacity: identity,
                    },
                ]}
            >
                <Text style={styles.wordmark}>ALIBATON</Text>
                <Text style={styles.descriptor}>Field operations</Text>
            </Animated.View>
        </Animated.View>
    );
};

const styles = StyleSheet.create({
    screen: {
        ...StyleSheet.absoluteFill,
        backgroundColor: colors.background,
        overflow: 'hidden',
    },
    art: {
        position: 'absolute',
        top: 0,
    },
    plate: {
        bottom: 0,
        left: 0,
        position: 'absolute',
        right: 0,
    },
    identity: {
        position: 'absolute',
    },
    wordmark: {
        color: colors.text,
        fontSize: 32,
        fontWeight: '800',
        lineHeight: 48,
    },
    descriptor: {
        color: colors.secondary,
        fontSize: 12,
        fontWeight: '700',
        letterSpacing: 0.8,
        lineHeight: 24,
        textTransform: 'uppercase',
    },
});
