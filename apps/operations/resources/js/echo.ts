import Echo from 'laravel-echo';
import Pusher from 'pusher-js';
import { csrfHeaders } from './lib/csrf';
import { readRuntimeMeta } from './lib/runtime-meta';

declare global {
    interface Window {
        Pusher: typeof Pusher;
        Echo?: Echo<'reverb'>;
    }
}

if (typeof window !== 'undefined') {
    window.Pusher = Pusher;
}

export function reconnectEcho(force = false): void {
    const echo = getEcho();

    if (!echo) {
        return;
    }

    const pusher = echo.connector.pusher;

    if (
        pusher.connection.state === 'connected' ||
        pusher.connection.state === 'connecting'
    ) {
        if (!force) {
            return;
        }

        pusher.disconnect();
    }

    pusher.connect();
}

export function disconnectEcho(): void {
    if (typeof window === 'undefined' || !window.Echo) {
        return;
    }

    const echo = window.Echo;
    delete window.Echo;

    try {
        echo.leaveAllChannels();
        echo.disconnect();
    } catch {
        // Best-effort teardown during sign-out or session termination.
    }
}

export function getEcho(): Echo<'reverb'> | null {
    if (typeof window === 'undefined') {
        return null;
    }

    if (readRuntimeMeta('broadcasting-enabled') === 'false') {
        return null;
    }

    if (!window.Echo) {
        const port =
            readRuntimeMeta('reverb-port') || import.meta.env.VITE_REVERB_PORT;
        const scheme =
            readRuntimeMeta('reverb-scheme') ||
            import.meta.env.VITE_REVERB_SCHEME ||
            'http';

        window.Echo = new Echo<'reverb'>({
            broadcaster: 'reverb',
            key:
                readRuntimeMeta('reverb-key') ||
                import.meta.env.VITE_REVERB_APP_KEY ||
                'reverb-key',
            // An empty host means "the host serving this page", so one image
            // works from phones, tablets, and other LAN devices.
            wsHost:
                readRuntimeMeta('reverb-host') ||
                import.meta.env.VITE_REVERB_HOST ||
                window.location.hostname,
            wsPort: port ? Number(port) : 8080,
            wssPort: port ? Number(port) : 443,
            forceTLS: scheme === 'https',
            enabledTransports: ['ws', 'wss'],
            channelAuthorization: {
                endpoint: '/broadcasting/auth',
                transport: 'ajax',
                headersProvider: () => ({
                    'X-Requested-With': 'XMLHttpRequest',
                    ...csrfHeaders(),
                }),
            },
        });
    }

    return window.Echo;
}
