import { router } from '@inertiajs/react';
import { disconnectEcho } from '@/echo';

export const AUTH_SYNC_CHANNEL = 'core2-auth-sync';
export const AUTH_SYNC_STORAGE_KEY = 'core2-auth-logout';
export const LOGIN_PATH = '/login';

export type LogoutReason = 'logout' | 'session_ended';

export interface AuthSyncMessage {
    type: 'logout';
    tabId: string;
    reason: LogoutReason;
    at: number;
}

export interface CrossTabLogoutOptions {
    onRemoteLogout?: (reason: LogoutReason) => void;
    getCurrentPathname?: () => string;
}

export interface InertiaAuthSyncOptions {
    redirectTo?: (url: string) => void;
    getCurrentPathname?: () => string;
    getCurrentOrigin?: () => string;
}

const GUEST_AUTH_EXACT_PATHS = new Set([
    '/login',
    '/login/challenge',
    '/forgot-password',
    '/reset-password',
]);

let cachedTabId: string | null = null;
let sharedBroadcastChannel: BroadcastChannel | null = null;
let lastBroadcastTimestamp = 0;

function generateTabId(): string {
    if (
        typeof crypto !== 'undefined' &&
        typeof crypto.randomUUID === 'function'
    ) {
        return crypto.randomUUID();
    }

    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getAuthSyncTabId(): string {
    if (!cachedTabId) {
        cachedTabId = generateTabId();
    }

    return cachedTabId;
}

function normalizePathname(pathname: string): string {
    if (!pathname) {
        return '/';
    }

    const stripped = pathname.replace(/\/+$/, '');

    return stripped || '/';
}

export function isGuestAuthPath(pathname: string): boolean {
    const normalized = normalizePathname(pathname);

    return (
        GUEST_AUTH_EXACT_PATHS.has(normalized) ||
        normalized.startsWith('/reset-password/')
    );
}

function parseAuthSyncMessage(raw: unknown): AuthSyncMessage | null {
    if (typeof raw !== 'object' || raw === null) {
        return null;
    }

    const candidate = raw as Record<string, unknown>;

    if (
        candidate.type !== 'logout' ||
        typeof candidate.tabId !== 'string' ||
        candidate.tabId.length === 0 ||
        (candidate.reason !== 'logout' &&
            candidate.reason !== 'session_ended') ||
        typeof candidate.at !== 'number' ||
        !Number.isFinite(candidate.at)
    ) {
        return null;
    }

    return {
        type: 'logout',
        tabId: candidate.tabId,
        reason: candidate.reason,
        at: candidate.at,
    };
}

function defaultRedirectTo(url: string): void {
    if (typeof window !== 'undefined') {
        window.location.replace(url);
    }
}

function defaultGetCurrentPathname(): string {
    return typeof window !== 'undefined' ? window.location.pathname : '/';
}

function defaultGetCurrentOrigin(): string {
    return typeof window !== 'undefined' ? window.location.origin : '';
}

/**
 * Clear per-tab drafts, scroll positions, and Inertia's history encryption key
 * without disturbing non-sensitive preferences stored in localStorage (such as theme).
 */
export function clearTabSessionState(): void {
    if (typeof window === 'undefined') {
        return;
    }

    try {
        window.sessionStorage.clear();
    } catch {
        // Ignore storage errors in privacy-restricted browser contexts.
    }
}

export function performLocalAuthTeardown(): void {
    disconnectEcho();
    clearTabSessionState();
}

/**
 * Tear down local Echo/sessionStorage state and notify every other open tab on
 * the same origin that authentication has ended. Uses BroadcastChannel as the
 * primary transport with a localStorage `storage`-event fallback.
 */
export function broadcastLogout(reason: LogoutReason = 'logout'): void {
    if (typeof window === 'undefined') {
        return;
    }

    performLocalAuthTeardown();

    const now = Date.now();
    const timestamp =
        now <= lastBroadcastTimestamp ? lastBroadcastTimestamp + 1 : now;
    lastBroadcastTimestamp = timestamp;

    const payload: AuthSyncMessage = {
        type: 'logout',
        tabId: getAuthSyncTabId(),
        reason,
        at: timestamp,
    };

    if (typeof BroadcastChannel === 'function') {
        try {
            if (sharedBroadcastChannel) {
                sharedBroadcastChannel.postMessage(payload);
            } else {
                const channel = new BroadcastChannel(AUTH_SYNC_CHANNEL);
                channel.postMessage(payload);
                channel.close();
            }
        } catch {
            // Fall through to the localStorage storage-event fallback.
        }
    }

    try {
        window.localStorage.setItem(
            AUTH_SYNC_STORAGE_KEY,
            JSON.stringify(payload),
        );
        window.localStorage.removeItem(AUTH_SYNC_STORAGE_KEY);
    } catch {
        // Ignore storage errors when browser storage is unavailable.
    }
}

/**
 * Listen for logout notifications from other tabs via BroadcastChannel and
 * `window` storage events. Deduplicates dual-transport deliveries using the
 * sender's `(tabId, at)` pair.
 */
export function subscribeToCrossTabLogout(
    options: CrossTabLogoutOptions = {},
): () => void {
    if (typeof window === 'undefined') {
        return () => undefined;
    }

    const onRemoteLogout =
        options.onRemoteLogout ?? (() => defaultRedirectTo(LOGIN_PATH));
    const getCurrentPathname =
        options.getCurrentPathname ?? defaultGetCurrentPathname;
    const ownTabId = getAuthSyncTabId();

    let lastHandledKey: string | null = null;

    const handleIncoming = (raw: unknown): void => {
        const message = parseAuthSyncMessage(raw);

        if (!message || message.tabId === ownTabId) {
            return;
        }

        const eventKey = `${message.tabId}:${message.at}`;

        if (eventKey === lastHandledKey) {
            return;
        }

        lastHandledKey = eventKey;
        performLocalAuthTeardown();

        if (!isGuestAuthPath(getCurrentPathname())) {
            onRemoteLogout(message.reason);
        }
    };

    let channel: BroadcastChannel | null = null;
    const handleChannelMessage = (event: MessageEvent): void => {
        handleIncoming(event.data);
    };

    if (typeof BroadcastChannel === 'function') {
        try {
            channel = new BroadcastChannel(AUTH_SYNC_CHANNEL);
            channel.addEventListener('message', handleChannelMessage);
            sharedBroadcastChannel = channel;
        } catch {
            channel = null;
        }
    }

    const handleStorage = (event: StorageEvent): void => {
        if (event.key !== AUTH_SYNC_STORAGE_KEY || !event.newValue) {
            return;
        }

        try {
            handleIncoming(JSON.parse(event.newValue));
        } catch {
            // Ignore malformed storage values.
        }
    };

    window.addEventListener('storage', handleStorage);

    return () => {
        window.removeEventListener('storage', handleStorage);

        if (channel) {
            channel.removeEventListener('message', handleChannelMessage);

            if (sharedBroadcastChannel === channel) {
                sharedBroadcastChannel = null;
            }

            try {
                channel.close();
            } catch {
                // Ignore close errors if channel was already closed.
            }
        }
    };
}

/**
 * Wire cross-tab logout listening and Inertia lifecycle listeners so any web
 * logout or server-side session termination cleanly tears down local state,
 * notifies other tabs, and performs a full navigation to `/login`.
 */
export function installInertiaAuthSync(
    options: InertiaAuthSyncOptions = {},
): () => void {
    if (typeof window === 'undefined') {
        return () => undefined;
    }

    const redirectTo = options.redirectTo ?? defaultRedirectTo;
    const getCurrentPathname =
        options.getCurrentPathname ?? defaultGetCurrentPathname;
    const getCurrentOrigin =
        options.getCurrentOrigin ?? defaultGetCurrentOrigin;

    let wasAuthenticated = false;

    const unsubscribeCrossTab = subscribeToCrossTabLogout({
        getCurrentPathname,
        onRemoteLogout: () => redirectTo(LOGIN_PATH),
    });

    const removeLocationListener = router.on('location', (event) => {
        const { url, versionChange } = event.detail;

        if (versionChange) {
            return;
        }

        const currentOrigin = getCurrentOrigin();
        const isSameOrigin = !currentOrigin || url.origin === currentOrigin;

        if (
            isSameOrigin &&
            isGuestAuthPath(url.pathname) &&
            !isGuestAuthPath(getCurrentPathname())
        ) {
            wasAuthenticated = false;
            broadcastLogout('logout');
            event.preventDefault();
            redirectTo(url.href);
        }
    });

    const removeNavigateListener = router.on('navigate', (event) => {
        const props = event.detail.page.props as {
            auth?: { user?: unknown };
        };
        const isAuthenticated = Boolean(props?.auth?.user);
        const targetOrigin = getCurrentOrigin() || 'http://localhost';
        let pathname = getCurrentPathname();

        try {
            pathname = new URL(event.detail.page.url, targetOrigin).pathname;
        } catch {
            // Keep fallback pathname when URL parsing fails.
        }

        if (wasAuthenticated && !isAuthenticated && isGuestAuthPath(pathname)) {
            wasAuthenticated = false;
            broadcastLogout('session_ended');
            redirectTo(LOGIN_PATH);

            return;
        }

        wasAuthenticated = isAuthenticated;
    });

    const removeHttpExceptionListener = router.on('httpException', (event) => {
        const status = event.detail.response?.status;

        if (status !== 401) {
            return;
        }

        wasAuthenticated = false;
        broadcastLogout('session_ended');
        event.preventDefault();

        if (!isGuestAuthPath(getCurrentPathname())) {
            redirectTo(LOGIN_PATH);
        }
    });

    return () => {
        unsubscribeCrossTab();
        removeLocationListener();
        removeNavigateListener();
        removeHttpExceptionListener();
    };
}

/**
 * Submit the web logout request. Server-side `Inertia::location(route('login'))`
 * triggers the `location` listener once the session is invalidated so other tabs
 * redirect without racing `GET /login`'s `guest` middleware.
 */
export function signOut(options?: { forgetDevice?: boolean }): void {
    if (options?.forgetDevice) {
        router.post('/logout', { forget_device: true });

        return;
    }

    router.post('/logout');
}
