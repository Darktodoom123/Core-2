// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { csrfHeaders, readMetaCsrfToken, readXsrfCookie } from '@/lib/csrf';

function clearCsrfState(): void {
    document
        .querySelectorAll('meta[name="csrf-token"]')
        .forEach((node) => node.remove());
    document.cookie =
        'XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
}

function setMetaToken(value: string): void {
    const meta = document.createElement('meta');
    meta.name = 'csrf-token';
    meta.content = value;
    document.head.append(meta);
}

describe('csrf helpers', () => {
    afterEach(() => {
        clearCsrfState();
    });

    it('prefers the live URL-decoded XSRF-TOKEN cookie over the static meta tag', () => {
        setMetaToken('stale-meta-token');
        document.cookie = 'XSRF-TOKEN=encrypted%2Bcookie%3Dvalue; path=/';

        expect(readXsrfCookie()).toBe('encrypted+cookie=value');
        expect(csrfHeaders()).toEqual({
            'X-XSRF-TOKEN': 'encrypted+cookie=value',
        });
    });

    it('falls back to the meta csrf-token when no XSRF-TOKEN cookie exists', () => {
        setMetaToken('meta-token-123');

        expect(readXsrfCookie()).toBeNull();
        expect(readMetaCsrfToken()).toBe('meta-token-123');
        expect(csrfHeaders()).toEqual({
            'X-CSRF-TOKEN': 'meta-token-123',
        });
    });

    it('returns an empty header map when neither cookie nor meta token is present', () => {
        expect(csrfHeaders()).toEqual({});
    });
});
