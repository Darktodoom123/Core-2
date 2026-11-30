// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import {
    getMapAttribution,
    getMapProviderConfiguration,
    getMapStyleUrl,
} from '@/components/maplibre/map-config';

function addMeta(name: string, content: string): void {
    const meta = document.createElement('meta');
    meta.name = name;
    meta.content = content;
    document.head.append(meta);
}

afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    document
        .querySelectorAll('meta[name^="map-"]')
        .forEach((meta) => meta.remove());
});

it('prefers server-rendered runtime meta tags over build-time VITE_MAP_* values', () => {
    vi.stubEnv('VITE_MAP_PROVIDER', 'stadia');
    vi.stubEnv('VITE_MAP_PLAN', 'free');
    vi.stubEnv('VITE_MAP_USE_CASE', 'academic');
    vi.stubEnv(
        'VITE_MAP_STYLE_URL',
        'https://tiles.stadiamaps.com/styles/build.json',
    );
    vi.stubEnv('VITE_MAP_ATTRIBUTION', 'Build Attribution');
    vi.stubEnv('VITE_STADIA_MAPS_API_KEY', 'build-key');

    addMeta('map-provider', 'stadia');
    addMeta('map-plan', 'starter');
    addMeta('map-use-case', 'COMMERCIAL');
    addMeta(
        'map-style-url',
        'https://tiles.stadiamaps.com/styles/runtime.json',
    );
    addMeta('map-attribution', 'Runtime Attribution');
    addMeta('map-stadia-api-key', 'runtime-key');

    const config = getMapProviderConfiguration('dark');

    expect(config).toEqual({
        provider: 'stadia',
        plan: 'starter',
        useCase: 'commercial',
        styleUrl:
            'https://tiles.stadiamaps.com/styles/runtime.json?api_key=runtime-key',
        attribution: 'Runtime Attribution',
        isDevelopmentOnly: false,
    });
});

it('falls back to build-time VITE_MAP_* values when runtime meta tags are absent', () => {
    vi.stubEnv('VITE_MAP_PROVIDER', 'stadia');
    vi.stubEnv('VITE_MAP_PLAN', 'starter');
    vi.stubEnv('VITE_MAP_USE_CASE', 'academic');
    vi.stubEnv('VITE_STADIA_MAPS_API_KEY', 'vite-dev-key');

    const config = getMapProviderConfiguration('light');

    expect(config.provider).toBe('stadia');
    expect(config.plan).toBe('starter');
    expect(config.useCase).toBe('academic');
    expect(config.styleUrl).toBe(
        'https://tiles.stadiamaps.com/styles/alidade_smooth.json?api_key=vite-dev-key',
    );
    expect(config.isDevelopmentOnly).toBe(false);
    expect(config.attribution).toContain('stadiamaps.com');
});

it('appends the Stadia API key only to exact https://tiles.stadiamaps.com origins', () => {
    addMeta('map-provider', 'stadia');
    addMeta('map-stadia-api-key', 'secret-browser-key');

    // Non-Stadia HTTPS style URL must never receive the Stadia API key
    addMeta('map-style-url', 'https://maps.example.com/styles/custom.json');
    expect(getMapStyleUrl()).toBe(
        'https://maps.example.com/styles/custom.json',
    );

    // Cleartext http:// to tiles.stadiamaps.com must be rejected (never send key over HTTP)
    document.querySelector('meta[name="map-style-url"]')?.remove();
    addMeta(
        'map-style-url',
        'http://tiles.stadiamaps.com/styles/alidade_smooth.json',
    );
    expect(getMapStyleUrl()).toBeNull();

    // Subdomain spoofing must not receive the Stadia API key
    document.querySelector('meta[name="map-style-url"]')?.remove();
    addMeta(
        'map-style-url',
        'https://tiles.stadiamaps.com.attacker.test/styles/spoof.json',
    );
    expect(getMapStyleUrl()).toBe(
        'https://tiles.stadiamaps.com.attacker.test/styles/spoof.json',
    );
});

it('rejects unsafe custom style URL schemes and allows same-origin relative or loopback dev URLs', () => {
    addMeta('map-provider', 'custom');

    addMeta('map-style-url', 'javascript:alert(1)');
    expect(getMapStyleUrl()).toBeNull();

    document.querySelector('meta[name="map-style-url"]')?.remove();
    addMeta('map-style-url', 'data:application/json,{}');
    expect(getMapStyleUrl()).toBeNull();

    document.querySelector('meta[name="map-style-url"]')?.remove();
    addMeta('map-style-url', '//evil.example/style.json');
    expect(getMapStyleUrl()).toBeNull();

    document.querySelector('meta[name="map-style-url"]')?.remove();
    addMeta('map-style-url', '/maps/local-style.json');
    expect(getMapStyleUrl()).toBe('/maps/local-style.json');

    document.querySelector('meta[name="map-style-url"]')?.remove();
    addMeta('map-style-url', 'http://127.0.0.1:8085/style.json');
    expect(getMapStyleUrl()).toBe('http://127.0.0.1:8085/style.json');
});

it('HTML-escapes custom map attribution to block HTML and CSS injection into MapLibre AttributionControl', () => {
    addMeta(
        'map-attribution',
        '<style>body{display:none}</style><img src=x onerror="alert(1)"> & "Core-2"',
    );

    const attribution = getMapAttribution();

    expect(attribution).toBe(
        '&lt;style&gt;body{display:none}&lt;/style&gt;&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &quot;Core-2&quot;',
    );
    expect(attribution).not.toContain('<style>');
    expect(attribution).not.toContain('<img');
});

it('remains SSR-safe when document is undefined', () => {
    vi.stubGlobal('document', undefined);
    vi.stubEnv('VITE_MAP_PROVIDER', 'stadia');
    vi.stubEnv('VITE_MAP_PLAN', 'starter');
    vi.stubEnv('VITE_MAP_USE_CASE', 'commercial');
    vi.stubEnv('VITE_MAP_STYLE_URL', '');
    vi.stubEnv('VITE_MAP_ATTRIBUTION', '');
    vi.stubEnv('VITE_STADIA_MAPS_API_KEY', '');

    const config = getMapProviderConfiguration('light');

    expect(config.provider).toBe('stadia');
    expect(config.plan).toBe('starter');
    expect(config.styleUrl).toBe(
        'https://tiles.stadiamaps.com/styles/alidade_smooth.json',
    );
});
