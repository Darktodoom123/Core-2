// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { disconnectEcho, getEcho, reconnectEcho } from '@/echo';

afterEach(() => {
    document
        .querySelectorAll(
            'meta[name="broadcasting-enabled"], meta[name^="reverb-"], meta[name="csrf-token"]',
        )
        .forEach((meta) => meta.remove());
    document.cookie = 'XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
    disconnectEcho();
});

function addMeta(name: string, content: string): void {
    const meta = document.createElement('meta');
    meta.name = name;
    meta.content = content;
    document.head.append(meta);
}

it('prefers the Reverb endpoint rendered by the server over build-time values', () => {
    addMeta('reverb-key', 'server-key');
    addMeta('reverb-host', 'ws.example.test');
    addMeta('reverb-port', '443');
    addMeta('reverb-scheme', 'https');

    const options = getEcho()?.options;

    expect(options).toMatchObject({
        key: 'server-key',
        wsHost: 'ws.example.test',
        wsPort: 443,
        wssPort: 443,
        forceTLS: true,
    });
});

it('connects to the page host when the server leaves the host empty', () => {
    addMeta('reverb-key', 'server-key');
    addMeta('reverb-host', '');
    addMeta('reverb-port', '443');
    addMeta('reverb-scheme', 'https');

    expect(getEcho()?.options.wsHost).toBe(window.location.hostname);
});

it('does not start Reverb when the server disables broadcasting', () => {
    const marker = document.createElement('meta');
    marker.name = 'broadcasting-enabled';
    marker.content = 'false';
    document.head.append(marker);

    expect(getEcho()).toBeNull();
    expect(() => reconnectEcho()).not.toThrow();
    expect(window.Echo).toBeUndefined();
});

it('forces disconnect and reconnect on channel error even when socket is connected', () => {
    addMeta('reverb-key', 'server-key');
    addMeta('reverb-host', 'ws.example.test');

    const echo = getEcho();
    expect(echo).not.toBeNull();

    const pusher = echo!.connector.pusher;
    pusher.connection.state = 'connected';
    const disconnectSpy = vi
        .spyOn(pusher, 'disconnect')
        .mockImplementation(() => undefined);
    const connectSpy = vi
        .spyOn(pusher, 'connect')
        .mockImplementation(() => undefined);

    reconnectEcho();
    expect(disconnectSpy).not.toHaveBeenCalled();
    expect(connectSpy).not.toHaveBeenCalled();

    reconnectEcho(true);
    expect(disconnectSpy).toHaveBeenCalledTimes(1);
    expect(connectSpy).toHaveBeenCalledTimes(1);
});

it('disconnectEcho leaves channels, disconnects Echo, and clears the window singleton', () => {
    addMeta('reverb-key', 'server-key');
    addMeta('reverb-host', 'ws.example.test');

    const echo = getEcho();
    expect(echo).not.toBeNull();

    const leaveAllSpy = vi
        .spyOn(echo!, 'leaveAllChannels')
        .mockImplementation(() => undefined);
    const disconnectSpy = vi
        .spyOn(echo!, 'disconnect')
        .mockImplementation(() => undefined);

    disconnectEcho();

    expect(leaveAllSpy).toHaveBeenCalledTimes(1);
    expect(disconnectSpy).toHaveBeenCalledTimes(1);
    expect(window.Echo).toBeUndefined();
});

it('reads live CSRF headers dynamically for private channel authorization', () => {
    addMeta('reverb-key', 'server-key');
    addMeta('reverb-host', 'ws.example.test');
    addMeta('csrf-token', 'initial-meta-token');

    const echo = getEcho();
    const channelAuth = echo?.options.channelAuthorization as
        | { headersProvider?: () => Record<string, string> }
        | undefined;

    expect(channelAuth?.headersProvider).toBeTypeOf('function');
    expect(channelAuth?.headersProvider?.()).toMatchObject({
        'X-Requested-With': 'XMLHttpRequest',
        'X-CSRF-TOKEN': 'initial-meta-token',
    });

    // When Laravel refreshes the XSRF-TOKEN cookie, Echo sends the fresh cookie header dynamically.
    document.cookie = 'XSRF-TOKEN=fresh%2Bxsrf%3Dtoken; path=/';

    expect(channelAuth?.headersProvider?.()).toMatchObject({
        'X-Requested-With': 'XMLHttpRequest',
        'X-XSRF-TOKEN': 'fresh+xsrf=token',
    });
    expect(channelAuth?.headersProvider?.()).not.toHaveProperty('X-CSRF-TOKEN');
});
