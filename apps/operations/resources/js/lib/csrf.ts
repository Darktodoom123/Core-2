/**
 * Read the live URL-decoded XSRF-TOKEN cookie that Laravel refreshes on every
 * web response. Preferred over `<meta name="csrf-token">` because the meta tag
 * is only rendered on full page loads.
 */
export function readXsrfCookie(): string | null {
    if (typeof document === 'undefined' || !document.cookie) {
        return null;
    }

    const cookies = document.cookie.split(';');

    for (const part of cookies) {
        const trimmed = part.trim();

        if (!trimmed.startsWith('XSRF-TOKEN=')) {
            continue;
        }

        const rawValue = trimmed.slice('XSRF-TOKEN='.length);

        if (!rawValue) {
            return null;
        }

        try {
            return decodeURIComponent(rawValue);
        } catch {
            return rawValue;
        }
    }

    return null;
}

/**
 * Fallback reader for `<meta name="csrf-token">` when no XSRF-TOKEN cookie is
 * present (for example in jsdom unit tests).
 */
export function readMetaCsrfToken(): string | null {
    if (typeof document === 'undefined') {
        return null;
    }

    const content = document
        .querySelector<HTMLMetaElement>('meta[name="csrf-token"]')
        ?.getAttribute('content')
        ?.trim();

    return content ? content : null;
}

/**
 * Return the appropriate CSRF request header for Laravel's
 * PreventRequestForgery middleware: `X-XSRF-TOKEN` when the live encrypted
 * cookie is available, falling back to `X-CSRF-TOKEN` from the meta tag.
 */
export function csrfHeaders(): Record<string, string> {
    const xsrfCookie = readXsrfCookie();

    if (xsrfCookie) {
        return { 'X-XSRF-TOKEN': xsrfCookie };
    }

    const metaToken = readMetaCsrfToken();

    if (metaToken) {
        return { 'X-CSRF-TOKEN': metaToken };
    }

    return {};
}
