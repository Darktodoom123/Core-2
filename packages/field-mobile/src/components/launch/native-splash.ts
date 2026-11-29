import * as SplashScreen from 'expo-splash-screen';

/**
 * Keeps Android's system splash up until the launch artwork has decoded, so
 * the hand-over is splash → artwork instead of splash → blank → artwork.
 * Call once at module scope, before the first render.
 */
export function holdNativeSplash(): void {
    try {
        SplashScreen.preventAutoHideAsync().catch(() => {
            // The splash was already gone; the launch plays as before.
        });
    } catch {
        // No native splash module (tests, web): nothing to hold.
    }
}

/** Lets the system splash go. Safe to call more than once. */
export function releaseNativeSplash(): void {
    try {
        SplashScreen.hide();
    } catch {
        // No native splash module (tests, web): nothing to release.
    }
}
