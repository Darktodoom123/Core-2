import { router } from '@inertiajs/react';
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    SOS_WATCH_INTERVAL_MS,
    SOS_WATCH_TIMEOUT_MS,
    useSosWatch,
} from '@/components/sos/use-sos-watch';

const channel = vi.hoisted(() => ({
    changed: null as null | (() => void),
    leave: vi.fn(),
}));

vi.mock('@inertiajs/react', () => ({ router: { reload: vi.fn() } }));
vi.mock('@/echo', () => ({
    getEcho: () => ({
        private: () => ({
            listen: (_: string, run: () => void) => {
                channel.changed = run;
            },
        }),
        leave: channel.leave,
    }),
}));

const reload = vi.mocked(router.reload);
const finish = () =>
    (reload.mock.calls.at(-1)?.[0] as { onFinish: () => void }).onFinish();

describe('useSosWatch', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        reload.mockClear();
        channel.leave.mockClear();
    });
    afterEach(() => vi.useRealTimers());

    it('asks for the strip only, again and again, and keeps form messages', () => {
        renderHook(() => useSosWatch(true));

        vi.advanceTimersByTime(SOS_WATCH_INTERVAL_MS);
        expect(reload).toHaveBeenCalledTimes(1);
        expect(reload.mock.calls[0][0]).toMatchObject({
            only: ['sos_strip'],
            preserveUrl: true,
            preserveErrors: true,
        });

        finish();
        vi.advanceTimersByTime(SOS_WATCH_INTERVAL_MS);
        expect(reload).toHaveBeenCalledTimes(2);
    });

    it('asks at once when an SOS is announced', () => {
        renderHook(() => useSosWatch(true));

        channel.changed?.();

        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('asks once more when an SOS arrives during a check', () => {
        renderHook(() => useSosWatch(true));
        vi.advanceTimersByTime(SOS_WATCH_INTERVAL_MS);

        channel.changed?.();
        expect(reload).toHaveBeenCalledTimes(1);

        finish();
        expect(reload).toHaveBeenCalledTimes(2);
    });

    it('keeps the page when a check fails, but lets a lost session through', () => {
        renderHook(() => useSosWatch(true));
        vi.advanceTimersByTime(SOS_WATCH_INTERVAL_MS);
        const options = reload.mock.calls[0][0] as {
            onHttpException: (response: { status: number }) => unknown;
            onNetworkError: () => unknown;
        };

        for (const status of [403, 404, 429, 500, 503]) {
            expect(options.onHttpException({ status })).toBe(false);
        }

        expect(options.onHttpException({ status: 401 })).not.toBe(false);
        expect(options.onNetworkError()).toBe(false);
    });

    it('gives up a stuck check and asks again', () => {
        renderHook(() => useSosWatch(true));
        channel.changed?.();
        const { onCancelToken } = reload.mock.calls[0][0] as {
            onCancelToken: (token: { cancel: () => void }) => void;
        };
        onCancelToken({ cancel: finish });

        vi.advanceTimersByTime(SOS_WATCH_TIMEOUT_MS);

        expect(reload).toHaveBeenCalledTimes(2);
    });

    it('asks at once when the tab is shown again, one request at a time', () => {
        const visibility = vi.spyOn(document, 'visibilityState', 'get');
        const show = (state: DocumentVisibilityState) => {
            visibility.mockReturnValue(state);
            document.dispatchEvent(new Event('visibilitychange'));
        };
        const { unmount } = renderHook(() => useSosWatch(true));

        show('hidden');
        expect(reload).not.toHaveBeenCalled();

        show('visible');
        show('visible');
        expect(reload).toHaveBeenCalledTimes(1);

        finish();
        expect(reload).toHaveBeenCalledTimes(1);

        unmount();
        show('visible');
        expect(reload).toHaveBeenCalledTimes(1);
        visibility.mockRestore();
    });

    it('stops when the page goes, and never starts when not wanted', () => {
        const { unmount } = renderHook(() => useSosWatch(true));
        unmount();
        renderHook(() => useSosWatch(false));

        vi.advanceTimersByTime(SOS_WATCH_INTERVAL_MS * 3);

        expect(reload).not.toHaveBeenCalled();
        expect(channel.leave).toHaveBeenCalledWith('operations.sos');
    });
});
