interface ExpoConstantsLike {
    expoConfig?: {
        version?: string | null;
    } | null;
}

let constantsLoadFailed = false;

function loadExpoConstants(): ExpoConstantsLike | null {
    if (constantsLoadFailed) {
        return null;
    }

    try {
        // Synchronous literal require so Metro bundles expo-constants while plain Node
        // unit tests (tsx --test) safely fall back to null without parsing RN Flow syntax.
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const mod = require('expo-constants') as
            { default?: ExpoConstantsLike } | ExpoConstantsLike | null;

        if (!mod) {
            return null;
        }

        return 'default' in mod && mod.default
            ? mod.default
            : (mod as ExpoConstantsLike);
    } catch {
        constantsLoadFailed = true;

        return null;
    }
}

/** The installed build's raw version string from Expo config, or null when unavailable. */
export function rawAppVersion(): string | null {
    const version = loadExpoConstants()?.expoConfig?.version;

    if (typeof version !== 'string') {
        return null;
    }

    const trimmed = version.trim();

    return trimmed.length > 0 ? trimmed : null;
}

/** The installed build's version, read from the app config it was built with. */
export function appVersionLabel(): string {
    const version = rawAppVersion();

    return version ? `v${version}` : 'Version unavailable';
}
