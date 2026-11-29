import React, { useCallback, useEffect, useState } from 'react';
import {
    AccessibilityInfo,
    ActivityIndicator,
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
import { releaseNativeSplash } from './native-splash';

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

/**
 * Limits on waiting, in milliseconds. The artwork normally decodes well
 * before ARTWORK_WAIT; the launch never covers the app for longer than
 * READY_WAIT past the wordmark, even if the app is still loading.
 */
export const LAUNCH_WAIT = {
    artwork: 1500,
    ready: 6000,
} as const;

export interface LaunchScreenProps {
    onDone: () => void;
    /**
     * False while the app behind is still loading (signing in, first jobs).
     * The launch holds on the wordmark until it turns true.
     */
    isAppReady?: boolean;
}

/**
 * The Alibaton launch: the illustration pulls back from a detail to the full
 * mark, then the wordmark appears and the screen fades into the app. With
 * reduce motion on, it shows the final frame (L6) without movement.
 *
 * It starts only once the artwork has decoded (the system splash stays up
 * until then), and it hands off only once the app behind is ready, so the
 * operator never sees a blank screen, a spinner or a half-loaded Home.
 */
export const LaunchScreen: React.FC<LaunchScreenProps> = ({
    onDone,
    isAppReady = true,
}) => {
    const { width } = useWindowDimensions();
    const unit = width / DESIGN_WIDTH;
    const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);
    const [beat] = useState(() => new Animated.Value(0));
    const [identity] = useState(() => new Animated.Value(0));
    const [screen] = useState(() => new Animated.Value(1));
    const [isArtReady, setIsArtReady] = useState(false);
    const [isIntroDone, setIsIntroDone] = useState(false);
    const [isWaitOver, setIsWaitOver] = useState(false);
    const markArtReady = useCallback(() => setIsArtReady(true), []);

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

    // A slow decode must not keep the system splash up for good.
    useEffect(() => {
        const timer = setTimeout(markArtReady, LAUNCH_WAIT.artwork);

        return () => clearTimeout(timer);
    }, [markArtReady]);

    useEffect(() => {
        if (isArtReady) {
            releaseNativeSplash();
        }
    }, [isArtReady]);

    useEffect(() => {
        if (reduceMotion === null || !isArtReady) {
            return;
        }

        const t = LAUNCH_TIMING;
        const easing = Easing.out(Easing.cubic);
        const sequence = reduceMotion
            ? Animated.delay(t.identityHold)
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
              ]);

        if (reduceMotion) {
            beat.setValue(2);
            identity.setValue(1);
        }

        sequence.start(({ finished }) => {
            if (finished) {
                setIsIntroDone(true);
            }
        });

        return () => sequence.stop();
    }, [beat, identity, isArtReady, reduceMotion]);

    useEffect(() => {
        if (!isIntroDone || isAppReady) {
            return;
        }

        const timer = setTimeout(() => setIsWaitOver(true), LAUNCH_WAIT.ready);

        return () => clearTimeout(timer);
    }, [isAppReady, isIntroDone]);

    const isHandingOff = isIntroDone && (isAppReady || isWaitOver);

    useEffect(() => {
        if (!isHandingOff) {
            return;
        }

        const fadeOut = Animated.timing(screen, {
            duration: reduceMotion ? 0 : LAUNCH_TIMING.handoff,
            toValue: 0,
            useNativeDriver: true,
        });

        fadeOut.start(({ finished }) => {
            if (finished) {
                onDone();
            }
        });

        return () => fadeOut.stop();
    }, [isHandingOff, onDone, reduceMotion, screen]);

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
                fadeDuration={0}
                onError={markArtReady}
                onLoad={markArtReady}
                resizeMode="cover"
                source={launchArt}
                testID="launch-art"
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
                fadeDuration={0}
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
                {isIntroDone && !isHandingOff ? (
                    <ActivityIndicator
                        color={colors.secondary}
                        style={styles.waiting}
                        testID="launch-waiting"
                    />
                ) : null}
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
    waiting: {
        alignSelf: 'flex-start',
        marginTop: 16,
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
