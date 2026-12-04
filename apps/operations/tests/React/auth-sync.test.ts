// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const routerListeners = new Map<string, Set<(event: unknown) => void>>();

const routerMock = vi.hoisted(() => ({
    post: vi.fn(),
    on: vi.fn((eventName: string, callback: (event: unknown) => void) => {
        let bucket = routerListeners.get(eventName);

        if (!bucket) {
            bucket = new Set();
            routerListeners.set(eventName, bucket);
        }

        bucket.add(callback);

        return () => {
            bucket?.delete(callback);
        };
    }),
}));

const disconnectEchoMock = vi.hoisted(() => vi.fn());

vi.mock('@inertiajs/react', () => ({
    router: routerMock,
}));

vi.mock('@/echo', () => ({
    disconnectEcho: disconnectEchoMock,
}));

import {
    AUTH_SYNC_CHANNEL,
    AUTH_SYNC_STORAGE_KEY,
    broadcastLogout,
    getAuthSyncTabId,
    installInertiaAuthSync,
    isGuestAuthPath,
    signOut,
    subscribeToCrossTabLogout,
} from '@/lib/auth-sync';

class MockBroadcastChannel {
    static instances = new Set<MockBroadcastChannel>();
    readonly name: string;
    private listeners = new Set<(event: MessageEvent) => void>();
    closed = false;

    constructor(name: string) {
        this.name = name;
        MockBroadcastChannel.instances.add(this);
    }

    addEventListener(
        type: string,
        listener: (event: MessageEvent) => void,
    ): void {
        if (type === 'message') {
            this.listeners.add(listener);
        }
    }

    removeEventListener(
        type: string,
        listener: (event: MessageEvent) => void,
    ): void {
        if (type === 'message') {
            this.listeners.delete(listener);
        }
    }

    postMessage(data: unknown): void {
        if (this.closed) {
            throw new Error('Channel is closed');
        }

        for (const peer of MockBroadcastChannel.instances) {
            if (peer === this || peer.closed || peer.name !== this.name) {
                continue;
            }

            const event = new MessageEvent('message', { data });

            for (const listener of peer.listeners) {
                listener(event);
            }
        }
    }

    close(): void {
        this.closed = true;
        this.listeners.clear();
        MockBroadcastChannel.instances.delete(this);
    }
}

function emitRouterEvent(eventName: string, event: unknown): void {
    const listeners = routerListeners.get(eventName);

    if (!listeners) {
        return;
    }

    for (const listener of listeners) {
        listener(event);
    }
}

describe('auth-sync', () => {
    const originalBroadcastChannel = globalThis.BroadcastChannel;

    beforeEach(() => {
        MockBroadcastChannel.instances.clear();
        routerListeners.clear();
        routerMock.post.mockReset();
        routerMock.on.mockClear();
        disconnectEchoMock.mockReset();
        window.sessionStorage.clear();
        window.localStorage.clear();
        globalThis.BroadcastChannel =
            MockBroadcastChannel as unknown as typeof BroadcastChannel;
    });

    afterEach(() => {
        MockBroadcastChannel.instances.clear();
        globalThis.BroadcastChannel = originalBroadcastChannel;
    });

    it('identifies guest auth routes accurately', () => {
        expect(isGuestAuthPath('/login')).toBe(true);
        expect(isGuestAuthPath('/login/')).toBe(true);
        expect(isGuestAuthPath('/login/challenge')).toBe(true);
        expect(isGuestAuthPath('/forgot-password')).toBe(true);
        expect(isGuestAuthPath('/reset-password/token-123')).toBe(true);

        expect(isGuestAuthPath('/')).toBe(false);
        expect(isGuestAuthPath('/operations')).toBe(false);
        expect(isGuestAuthPath('/account')).toBe(false);
        expect(isGuestAuthPath('/verify-email')).toBe(false);
    });

    it('clears sessionStorage drafts and disconnects Echo without wiping theme preference on broadcastLogout', () => {
        window.sessionStorage.setItem('core2:draft:sos-contact-add', '{"name":"Ops"}');
        window.localStorage.setItem('core2-theme-preference', 'dark');

        const peer = new MockBroadcastChannel(AUTH_SYNC_CHANNEL);
        const received: unknown[] = [];
        peer.addEventListener('message', (event) => received.push(event.data));

        broadcastLogout('logout');

        expect(disconnectEchoMock).toHaveBeenCalledTimes(1);
        expect(window.sessionStorage.length).toBe(0);
        expect(window.localStorage.getItem('core2-theme-preference')).toBe('dark');
        expect(window.localStorage.getItem(AUTH_SYNC_STORAGE_KEY)).toBeNull();
        expect(received).toHaveLength(1);
        expect(received[0]).toMatchObject({
            type: 'logout',
            tabId: getAuthSyncTabId(),
            reason: 'logout',
        });

        peer.close();
    });

    it('notifies authenticated tabs via BroadcastChannel and deduplicates storage fallback', () => {
        const onRemoteLogout = vi.fn();
        window.sessionStorage.setItem('draft-key', 'value');

        const unsubscribe = subscribeToCrossTabLogout({
            getCurrentPathname: () => '/operations',
            onRemoteLogout,
        });

        const payload = {
            type: 'logout' as const,
            tabId: 'remote-tab-1',
            reason: 'logout' as const,
            at: 1796370000001,
        };

        const sender = new MockBroadcastChannel(AUTH_SYNC_CHANNEL);
        sender.postMessage(payload);

        // Duplicate delivery over the localStorage storage event for the same logout.
        window.dispatchEvent(
            new StorageEvent('storage', {
                key: AUTH_SYNC_STORAGE_KEY,
                newValue: JSON.stringify(payload),
            }),
        );

        expect(onRemoteLogout).toHaveBeenCalledTimes(1);
        expect(onRemoteLogout).toHaveBeenCalledWith('logout');
        expect(disconnectEchoMock).toHaveBeenCalledTimes(1);
        expect(window.sessionStorage.length).toBe(0);

        sender.close();
        unsubscribe();
    });

    it('falls back to window storage events when BroadcastChannel is unavailable', () => {
        // @ts-expect-error simulate browser without BroadcastChannel
        delete globalThis.BroadcastChannel;

        const onRemoteLogout = vi.fn();
        const unsubscribe = subscribeToCrossTabLogout({
            getCurrentPathname: () => '/account',
            onRemoteLogout,
        });

        window.dispatchEvent(
            new StorageEvent('storage', {
                key: AUTH_SYNC_STORAGE_KEY,
                newValue: JSON.stringify({
                    type: 'logout',
                    tabId: 'remote-tab-2',
                    reason: 'session_ended',
                    at: 1796370000002,
                }),
            }),
        );

        expect(onRemoteLogout).toHaveBeenCalledTimes(1);
        expect(onRemoteLogout).toHaveBeenCalledWith('session_ended');

        unsubscribe();
    });

    it('ignores self-originated logout messages and avoids redirect loops on /login', () => {
        const onRemoteLogout = vi.fn();

        const unsubscribeLoginTab = subscribeToCrossTabLogout({
            getCurrentPathname: () => '/login',
            onRemoteLogout,
        });

        const sender = new MockBroadcastChannel(AUTH_SYNC_CHANNEL);
        sender.postMessage({
            type: 'logout',
            tabId: getAuthSyncTabId(),
            reason: 'logout',
            at: 1796370000003,
        });
        sender.postMessage({
            type: 'logout',
            tabId: 'remote-tab-3',
            reason: 'logout',
            at: 1796370000004,
        });

        // On /login, remote logout should tear down state but never trigger a reload loop.
        expect(onRemoteLogout).not.toHaveBeenCalled();
        expect(disconnectEchoMock).toHaveBeenCalledTimes(1);

        sender.close();
        unsubscribeLoginTab();
    });

    it('broadcasts logout and replaces location on Inertia location redirect to /login', () => {
        const redirectTo = vi.fn();
        const peer = new MockBroadcastChannel(AUTH_SYNC_CHANNEL);
        const received: unknown[] = [];
        peer.addEventListener('message', (event) => received.push(event.data));

        const cleanup = installInertiaAuthSync({
            getCurrentPathname: () => '/operations',
            getCurrentOrigin: () => 'https://ops.example.test',
            redirectTo,
        });

        // Version-change reloads must NOT be treated as logouts.
        const versionPrevent = vi.fn();
        emitRouterEvent('location', {
            detail: {
                url: new URL('https://ops.example.test/login'),
                versionChange: true,
            },
            preventDefault: versionPrevent,
        });
        expect(versionPrevent).not.toHaveBeenCalled();
        expect(received).toHaveLength(0);

        // Actual logout 409 X-Inertia-Location to /login.
        const logoutPrevent = vi.fn();
        emitRouterEvent('location', {
            detail: {
                url: new URL('https://ops.example.test/login'),
                versionChange: false,
            },
            preventDefault: logoutPrevent,
        });

        expect(logoutPrevent).toHaveBeenCalledTimes(1);
        expect(redirectTo).toHaveBeenCalledWith('https://ops.example.test/login');
        expect(received).toHaveLength(1);

        peer.close();
        cleanup();
    });

    it('handles SPA transition from authenticated page to /login and ignores guest-to-login transitions', () => {
        const redirectTo = vi.fn();
        let currentPathname = '/missing-page';

        const cleanup = installInertiaAuthSync({
            getCurrentPathname: () => currentPathname,
            getCurrentOrigin: () => 'https://ops.example.test',
            redirectTo,
        });

        // Initial guest 404 load -> navigate to /login should NOT broadcast logout.
        emitRouterEvent('navigate', {
            detail: { page: { url: '/missing-page', props: { auth: { user: null } } } },
        });
        emitRouterEvent('navigate', {
            detail: { page: { url: '/login', props: { auth: { user: null } } } },
        });
        expect(redirectTo).not.toHaveBeenCalled();

        // Authenticated visit -> SPA redirect to /login SHOULD broadcast and hard-redirect.
        currentPathname = '/operations';
        emitRouterEvent('navigate', {
            detail: {
                page: { url: '/operations', props: { auth: { user: { id: 1 } } } },
            },
        });
        emitRouterEvent('navigate', {
            detail: { page: { url: '/login', props: { auth: { user: null } } } },
        });

        expect(redirectTo).toHaveBeenCalledTimes(1);
        expect(redirectTo).toHaveBeenCalledWith('/login');

        cleanup();
    });

    it('redirects and broadcasts logout on Inertia 401 httpException', () => {
        const redirectTo = vi.fn();
        const cleanup = installInertiaAuthSync({
            getCurrentPathname: () => '/operations',
            getCurrentOrigin: () => 'https://ops.example.test',
            redirectTo,
        });

        const preventDefault = vi.fn();
        emitRouterEvent('httpException', {
            detail: { response: { status: 401 } },
            preventDefault,
        });

        expect(preventDefault).toHaveBeenCalledTimes(1);
        expect(redirectTo).toHaveBeenCalledWith('/login');
        expect(disconnectEchoMock).toHaveBeenCalledTimes(1);

        cleanup();
    });

    it('posts to /logout via signOut helper', () => {
        signOut();
        expect(routerMock.post).toHaveBeenCalledWith('/logout');

        signOut({ forgetDevice: true });
        expect(routerMock.post).toHaveBeenCalledWith('/logout', {
            forget_device: true,
        });
    });
});
