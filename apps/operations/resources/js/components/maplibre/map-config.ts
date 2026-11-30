import { readRuntimeMeta } from '@/lib/runtime-meta';

export type MapStyleVariant = 'light' | 'dark';

const STADIA_ORIGIN = 'https://tiles.stadiamaps.com';

const STADIA_STYLE_URLS: Record<MapStyleVariant, string> = {
    light: `${STADIA_ORIGIN}/styles/alidade_smooth.json`,
    dark: `${STADIA_ORIGIN}/styles/alidade_smooth_dark.json`,
};

const STADIA_ATTRIBUTION =
    '&copy; <a href="https://stadiamaps.com/" target="_blank" rel="noreferrer">Stadia Maps</a> &copy; <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a> &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

type OriginLike = {
    isSameOrigin(other: OriginLike): boolean;
};

type OriginConstructorLike = {
    from(value: string | URL): OriginLike;
};

export type MapProviderConfiguration = {
    provider: string;
    plan: string;
    useCase: string;
    styleUrl: string | null;
    attribution: string;
    isDevelopmentOnly: boolean;
};

function escapeHtmlText(value: string): string {
    return value
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

function isStadiaTileOrigin(url: URL): boolean {
    try {
        if ('Origin' in globalThis) {
            const originCtor = (
                globalThis as unknown as { Origin?: OriginConstructorLike }
            ).Origin;

            if (originCtor && typeof originCtor.from === 'function') {
                return originCtor
                    .from(url)
                    .isSameOrigin(originCtor.from(STADIA_ORIGIN));
            }
        }

        return url.origin !== 'null' && url.origin === STADIA_ORIGIN;
    } catch {
        return false;
    }
}

function sanitizeStyleUrl(rawUrl: string): string | null {
    if (rawUrl.startsWith('/') && !rawUrl.startsWith('//')) {
        return rawUrl;
    }

    let parsed: URL;

    try {
        parsed = new URL(rawUrl);
    } catch {
        return null;
    }

    if (parsed.origin === 'null') {
        return null;
    }

    if (parsed.protocol === 'https:') {
        return parsed.toString();
    }

    if (
        parsed.protocol === 'http:' &&
        LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())
    ) {
        return parsed.toString();
    }

    return null;
}

function resolveStadiaApiKey(): string {
    return (
        readRuntimeMeta('map-stadia-api-key') ||
        import.meta.env.VITE_STADIA_MAPS_API_KEY?.trim() ||
        ''
    );
}

function withStadiaApiKey(styleUrl: string): string {
    const apiKey = resolveStadiaApiKey();

    if (!apiKey) {
        return styleUrl;
    }

    let url: URL;

    try {
        url = new URL(styleUrl);
    } catch {
        return styleUrl;
    }

    if (!isStadiaTileOrigin(url)) {
        return styleUrl;
    }

    url.searchParams.set('api_key', apiKey);

    return url.toString();
}

export function getMapProviderConfiguration(
    variant: MapStyleVariant = 'light',
): MapProviderConfiguration {
    const provider =
        readRuntimeMeta('map-provider') ||
        import.meta.env.VITE_MAP_PROVIDER?.trim() ||
        'stadia';
    const plan =
        readRuntimeMeta('map-plan') ||
        import.meta.env.VITE_MAP_PLAN?.trim() ||
        'free';
    const useCase = (
        readRuntimeMeta('map-use-case') ||
        import.meta.env.VITE_MAP_USE_CASE?.trim() ||
        'commercial'
    ).toLowerCase();
    const rawStyleUrl =
        readRuntimeMeta('map-style-url') ||
        import.meta.env.VITE_MAP_STYLE_URL?.trim() ||
        '';
    const configuredStyleUrl = rawStyleUrl
        ? sanitizeStyleUrl(rawStyleUrl)
        : null;
    const rawCustomAttribution =
        readRuntimeMeta('map-attribution') ||
        import.meta.env.VITE_MAP_ATTRIBUTION?.trim() ||
        '';
    const customAttribution = rawCustomAttribution
        ? escapeHtmlText(rawCustomAttribution)
        : '';

    if (rawStyleUrl) {
        return {
            provider,
            plan,
            useCase,
            styleUrl:
                configuredStyleUrl !== null
                    ? provider === 'stadia'
                        ? withStadiaApiKey(configuredStyleUrl)
                        : configuredStyleUrl
                    : null,
            attribution:
                customAttribution ||
                (provider === 'stadia' ? STADIA_ATTRIBUTION : ''),
            isDevelopmentOnly: provider === 'stadia' && plan === 'free',
        };
    }

    if (provider !== 'stadia') {
        return {
            provider,
            plan,
            useCase,
            styleUrl: null,
            attribution: customAttribution,
            isDevelopmentOnly: false,
        };
    }

    return {
        provider: 'stadia',
        plan,
        useCase,
        styleUrl: withStadiaApiKey(STADIA_STYLE_URLS[variant]),
        attribution: customAttribution || STADIA_ATTRIBUTION,
        isDevelopmentOnly: plan === 'free',
    };
}

export function getMapStyleUrl(
    variant: MapStyleVariant = 'light',
): string | null {
    return getMapProviderConfiguration(variant).styleUrl;
}

export function getMapAttribution(variant: MapStyleVariant = 'light'): string {
    return getMapProviderConfiguration(variant).attribution;
}
