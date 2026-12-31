import { useLayoutEffect, useSyncExternalStore } from 'react';

const TICK_MS = 1_000;
/** Network delay and rounding; anything beyond it is a real difference. */
const TOLERANCE_MS = 5_000;

let offsetMs: number | null = null;
let latestServerMs = 0;
/** A sample that made the server look earlier, waiting for a second one to agree. */
let doubtedOffsetMs: number | null = null;
let timer: number | undefined;
const listeners = new Set<() => void>();

function notify(): void {
    listeners.forEach((listener) => listener());
}

/** The browser brought this page back from its history, with the old answer in it. */
function isRestoredPage(): boolean {
    const [entry] = performance.getEntriesByType?.('navigation') ?? [];

    return (
        (entry as PerformanceNavigationTiming | undefined)?.type ===
        'back_forward'
    );
}

/**
 * Learns how far this device's clock is from the server's, from the answer that
 * brought the incidents. An answer held up on the way (a sleeping laptop) only
 * ever makes the server look earlier, which would show too much time left, so
 * such a sample counts only once a second one agrees with it.
 */
export function recordServerTime(serverNow: string | null | undefined): void {
    const server = serverNow ? Date.parse(serverNow) : Number.NaN;

    if (Number.isNaN(server) || server <= latestServerMs) {
        return;
    }

    const isFirst = latestServerMs === 0;
    latestServerMs = server;

    if (isFirst && isRestoredPage()) {
        return;
    }

    const sample = server - Date.now();

    if (
        offsetMs !== null &&
        sample < offsetMs - TOLERANCE_MS &&
        (doubtedOffsetMs === null ||
            Math.abs(sample - doubtedOffsetMs) > TOLERANCE_MS)
    ) {
        doubtedOffsetMs = sample;

        return;
    }

    offsetMs = sample;
    doubtedOffsetMs = null;
    notify();
}

/** Read afresh on every render, so a throttled or sleeping tab never shows an old time. */
function serverSecond(): number {
    return Math.floor((Date.now() + (offsetMs ?? 0)) / TICK_MS) * TICK_MS;
}

function subscribe(listener: () => void): () => void {
    if (listeners.size === 0) {
        timer = window.setInterval(notify, TICK_MS);
        document.addEventListener('visibilitychange', notify);
        window.addEventListener('focus', notify);
    }

    listeners.add(listener);

    return () => {
        listeners.delete(listener);

        if (listeners.size === 0) {
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', notify);
            window.removeEventListener('focus', notify);
        }
    };
}

const neverTicks = () => () => undefined;

/**
 * The server's time in milliseconds, for every SOS age and countdown, so the
 * strip and the SOS page always say the same.
 */
export function useSosNow({
    serverNow,
    ticking = true,
}: {
    /** `server_now` of the incidents on screen. */
    serverNow?: string | null;
    ticking?: boolean;
} = {}): number {
    useLayoutEffect(() => recordServerTime(serverNow), [serverNow]);

    return useSyncExternalStore(ticking ? subscribe : neverTicks, serverSecond);
}
