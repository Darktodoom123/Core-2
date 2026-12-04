type OriginInstance = {
    readonly opaque: boolean;
    isSameOrigin(other: OriginInstance): boolean;
};

type OriginConstructor = {
    from(value: unknown): OriginInstance;
};

export interface SafeUrlOptions {
    currentOrigin?: string;
}

const SAFE_ATTACHMENT_BASE_ORIGIN = 'https://attachment.invalid';

const ALLOWED_ATTACHMENT_PATH_PATTERNS = [
    /^\/operations\/attachments\/\d+\/download$/,
    /^\/api\/v1\/attachments\/\d+\/download$/,
    /^\/storage\/[^?#]+$/,
] as const;

function hasControlCharacters(value: string): boolean {
    for (let index = 0; index < value.length; index += 1) {
        const code = value.charCodeAt(index);

        if (code <= 0x1f || code === 0x7f) {
            return true;
        }
    }

    return false;
}

function getOriginApi(): OriginConstructor | null {
    const candidate = (globalThis as { Origin?: Partial<OriginConstructor> })
        .Origin;

    if (
        (typeof candidate === 'function' ||
            (typeof candidate === 'object' && candidate !== null)) &&
        typeof candidate.from === 'function'
    ) {
        return candidate as OriginConstructor;
    }

    return null;
}

function hasValidNonOpaqueOrigin(parsed: URL): boolean {
    try {
        const OriginApi = getOriginApi();

        if (OriginApi) {
            return !OriginApi.from(parsed).opaque;
        }

        return parsed.origin !== 'null';
    } catch {
        return false;
    }
}

function parseHttpOriginUrl(origin: string): URL | null {
    const trimmed = origin.trim();

    if (trimmed === '' || hasControlCharacters(trimmed)) {
        return null;
    }

    try {
        const parsed = new URL(trimmed);

        if (
            (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
            parsed.username !== '' ||
            parsed.password !== '' ||
            !hasValidNonOpaqueOrigin(parsed)
        ) {
            return null;
        }

        return parsed;
    } catch {
        return null;
    }
}

function isSameOriginUrl(
    parsed: URL,
    referenceUrl: URL,
    useWindowSelf: boolean,
): boolean {
    try {
        const OriginApi = getOriginApi();

        if (OriginApi) {
            const candidateOrigin = OriginApi.from(parsed);
            const currentOrigin = useWindowSelf
                ? OriginApi.from(
                      typeof self !== 'undefined' ? self : globalThis,
                  )
                : OriginApi.from(referenceUrl);

            return (
                !candidateOrigin.opaque &&
                !currentOrigin.opaque &&
                candidateOrigin.isSameOrigin(currentOrigin)
            );
        }

        return (
            parsed.origin !== 'null' &&
            referenceUrl.origin !== 'null' &&
            parsed.origin === referenceUrl.origin
        );
    } catch {
        return false;
    }
}

function extractRawPathname(trimmedUrl: string): string | null {
    const withoutQueryOrHash = trimmedUrl.split(/[?#]/, 1)[0] ?? '';

    if (withoutQueryOrHash.startsWith('/')) {
        return withoutQueryOrHash;
    }

    const schemeAuthorityMatch = /^https?:\/\/[^/]+(\/.*)?$/i.exec(
        withoutQueryOrHash,
    );

    if (!schemeAuthorityMatch) {
        return null;
    }

    return schemeAuthorityMatch[1] ?? '/';
}

function isUnsafeDecodedSegment(segment: string): boolean {
    return (
        segment === '' ||
        segment === '.' ||
        segment === '..' ||
        segment.includes('/') ||
        segment.includes('\\') ||
        hasControlCharacters(segment)
    );
}

function hasUnsafePathSegment(pathname: string): boolean {
    if (!pathname.startsWith('/')) {
        return true;
    }

    const segments = pathname.slice(1).split('/');

    for (const rawSegment of segments) {
        if (isUnsafeDecodedSegment(rawSegment)) {
            return true;
        }

        let decoded: string;

        try {
            decoded = decodeURIComponent(rawSegment);
        } catch {
            return true;
        }

        if (isUnsafeDecodedSegment(decoded)) {
            return true;
        }

        if (decoded.includes('%')) {
            try {
                const doubleDecoded = decodeURIComponent(decoded);

                if (isUnsafeDecodedSegment(doubleDecoded)) {
                    return true;
                }
            } catch {
                // Legitimate percent-encoded literal '%' (e.g. "100%25_ok.pdf").
            }
        }
    }

    return false;
}

function hasTemporaryUrlQueryParam(searchParams: URLSearchParams): boolean {
    for (const [key] of searchParams.entries()) {
        const normalized = key.trim().toLowerCase().replace(/[\s.]/g, '_');

        if (
            normalized === 'temporary_url' ||
            normalized.startsWith('temporary_url[')
        ) {
            return true;
        }
    }

    return false;
}

/**
 * Validates that a URL points to a same-origin HTTP(S) path suitable for
 * inline <iframe> previews and attachment downloads, returning a normalized
 * origin-relative path (never protocol-relative `//...`).
 */
export function resolveSafeSameOriginUrl(
    rawUrl: unknown,
    options?: SafeUrlOptions,
): string | null {
    if (typeof rawUrl !== 'string') {
        return null;
    }

    const trimmed = rawUrl.trim();

    if (
        trimmed === '' ||
        hasControlCharacters(trimmed) ||
        trimmed.startsWith('//') ||
        trimmed.includes('\\')
    ) {
        return null;
    }

    const isRootRelative = trimmed.startsWith('/');
    const isHttpScheme = /^https?:\/\//i.test(trimmed);

    if (!isRootRelative && !isHttpScheme) {
        return null;
    }

    const hasExplicitOrigin = options?.currentOrigin !== undefined;

    if (!hasExplicitOrigin && typeof window === 'undefined') {
        return isRootRelative ? trimmed : null;
    }

    try {
        const referenceUrl = hasExplicitOrigin
            ? parseHttpOriginUrl(options.currentOrigin ?? '')
            : new URL(window.location.href);

        if (referenceUrl === null) {
            return null;
        }

        const parsed = new URL(trimmed, referenceUrl.origin);

        if (
            (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
            parsed.username !== '' ||
            parsed.password !== '' ||
            !isSameOriginUrl(parsed, referenceUrl, !hasExplicitOrigin) ||
            parsed.pathname.startsWith('//')
        ) {
            return null;
        }

        return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    } catch {
        return null;
    }
}

/**
 * Validates that a URL targets an explicit same-origin attachment or storage
 * download route without path traversal or external `temporary_url` redirects.
 */
export function resolveSafeAttachmentUrl(
    rawUrl: unknown,
    options?: SafeUrlOptions,
): string | null {
    const sameOriginUrl = resolveSafeSameOriginUrl(rawUrl, options);

    if (sameOriginUrl === null || typeof rawUrl !== 'string') {
        return null;
    }

    const rawPathname = extractRawPathname(rawUrl.trim());

    if (rawPathname === null || hasUnsafePathSegment(rawPathname)) {
        return null;
    }

    try {
        const parsed = new URL(sameOriginUrl, SAFE_ATTACHMENT_BASE_ORIGIN);

        if (
            hasUnsafePathSegment(parsed.pathname) ||
            !ALLOWED_ATTACHMENT_PATH_PATTERNS.some((pattern) =>
                pattern.test(parsed.pathname),
            ) ||
            hasTemporaryUrlQueryParam(parsed.searchParams)
        ) {
            return null;
        }

        return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    } catch {
        return null;
    }
}

/**
 * Validates URLs rendered in non-framed media previews (<img>) and new-tab
 * links: accepts same-origin paths or explicit credential-free HTTPS URLs.
 */
export function resolveSafePreviewMediaUrl(
    rawUrl: unknown,
    options?: SafeUrlOptions,
): string | null {
    const sameOrigin = resolveSafeSameOriginUrl(rawUrl, options);

    if (sameOrigin !== null) {
        return sameOrigin;
    }

    if (typeof rawUrl !== 'string') {
        return null;
    }

    const trimmed = rawUrl.trim();

    if (
        trimmed === '' ||
        hasControlCharacters(trimmed) ||
        trimmed.startsWith('//') ||
        trimmed.includes('\\') ||
        !/^https:\/\//i.test(trimmed)
    ) {
        return null;
    }

    try {
        const parsed = new URL(trimmed);

        if (
            parsed.protocol !== 'https:' ||
            parsed.username !== '' ||
            parsed.password !== '' ||
            !hasValidNonOpaqueOrigin(parsed)
        ) {
            return null;
        }

        return parsed.toString();
    } catch {
        return null;
    }
}
