import {
    act,
    fireEvent,
    render,
    renderHook,
    screen,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    AvailabilityAnnouncer,
    AvailabilityHint,
    availabilityLines,
} from '@/components/workspace/direct-dispatch/availability/availability-hint';
import { useDispatchAvailability } from '@/components/workspace/direct-dispatch/availability/use-dispatch-availability';
import type { AvailabilityState } from '@/components/workspace/direct-dispatch/availability/use-dispatch-availability';
import { localDateTimeToIso } from '@/lib/date-utils';
import type { DispatchAvailabilityViewModel } from '@/types/workspace';

const data = (free: number): DispatchAvailabilityViewModel => ({
    starts_at: '',
    ends_at: '',
    personnel: {
        driver: { free: 1, total: 1 },
        crane_operator: { free: 4, total: 9 },
    },
    // "crane" already includes the mobile cranes.
    assets: {
        mobile_crane: {
            label: 'Mobile Crane',
            free,
            not_ready: 0,
            total: 5,
        },
        crane: { label: 'Crane', free: free + 1, not_ready: 0, total: 7 },
    },
});
const answer = (free: number) => ({
    ok: true,
    json: async () => ({ data: data(free) }),
});
const start = '2026-12-28T08:00';
const end = '2026-12-28T12:00';

describe('useDispatchAvailability', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    const settle = () => act(() => vi.advanceTimersByTimeAsync(400));

    it('asks nothing for a window that cannot be answered', async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
        const { result, rerender } = renderHook(useDispatchAvailability, {
            initialProps: { start, end: '' },
        });

        expect(result.current.status).toBe('no_window');
        rerender({ start, end: start });
        expect(result.current.status).toBe('wrong_order');
        rerender({ start, end: '2027-01-29T08:00' });
        expect(result.current.status).toBe('too_long');
        await settle();
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('counts the crew and units of the dispatch being moved as free', async () => {
        const fetchMock = vi.fn(async () => answer(3));
        vi.stubGlobal('fetch', fetchMock);
        renderHook(() =>
            useDispatchAvailability({ start, end, excludeJobId: 42 }),
        );
        await settle();

        expect(fetchMock).toHaveBeenCalledWith(
            expect.stringMatching(/&exclude_job=42$/),
            expect.anything(),
        );
    });

    it('waits for the last change, stops the older request and ignores its answer', async () => {
        let answerFirst: (value: unknown) => void = () => {};
        const fetchMock = vi
            .fn()
            .mockImplementationOnce(
                () => new Promise((resolve) => (answerFirst = resolve)),
            )
            .mockResolvedValue(answer(3));
        vi.stubGlobal('fetch', fetchMock);
        const { result, rerender } = renderHook(useDispatchAvailability, {
            initialProps: { start, end: '2026-12-28T09:00' },
        });

        rerender({ start, end: '2026-12-28T10:00' });
        await settle();
        expect(fetchMock).toHaveBeenCalledTimes(1);

        rerender({ start, end });
        expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
        expect(result.current.status).toBe('loading');
        await settle();
        await act(async () => answerFirst(answer(0)));

        const url = new URL(fetchMock.mock.calls[1][0], 'http://localhost');
        expect(url.pathname).toBe('/operations/dispatch-availability');
        expect(url.searchParams.get('starts_at')).toBe(
            localDateTimeToIso(start),
        );
        expect(url.searchParams.get('ends_at')).toBe(localDateTimeToIso(end));
        expect(result.current).toEqual({ status: 'ready', data: data(3) });
    });

    it('says when it fails and asks again on retry', async () => {
        vi.stubGlobal(
            'fetch',
            vi
                .fn()
                .mockResolvedValueOnce({ ok: false, status: 429 })
                .mockResolvedValueOnce(answer(2)),
        );
        const { result } = renderHook(() =>
            useDispatchAvailability({ start, end }),
        );
        await settle();
        expect(result.current.status).toBe('error');

        act(() => {
            if (result.current.status === 'error') {
                result.current.retry();
            }
        });
        expect(result.current.status).toBe('loading');
        await settle();
        expect(result.current.status).toBe('ready');
    });
});

describe('AvailabilityHint', () => {
    const requested = (cranes: number) => ({
        personnel: { crane_operator: 1 },
        assets: { mobile_crane: cranes },
    });
    const show = (state: AvailabilityState, cranes = 1) =>
        render(
            <>
                <AvailabilityHint state={state} requested={requested(cranes)} />
                <AvailabilityAnnouncer
                    state={state}
                    requested={requested(cranes)}
                />
            </>,
        );
    const hint = () => screen.getByRole('region', { name: 'Availability' });

    it('lists only what was asked for, and says nothing is reserved', () => {
        show({ status: 'ready', data: data(3) });

        expect(hint()).toHaveTextContent(
            'Free then: 3 of 5 mobile cranes · 4 of 9 crane operators',
        );
        expect(hint()).not.toHaveTextContent('driver');
        expect(hint()).not.toHaveTextContent('of 7');
        expect(hint()).toHaveTextContent(
            'Nothing is reserved until you assign',
        );
        expect(hint()).not.toHaveClass('bg-warning-soft');
        expect(screen.getByRole('status')).toHaveTextContent(/^Free then:/);
    });

    it('warns in words when fewer are free than asked for', () => {
        show({ status: 'ready', data: data(1) }, 2);

        expect(hint()).toHaveTextContent('1 of 5 mobile cranes, 2 needed');
        expect(hint()).toHaveClass('bg-warning-soft');
    });

    it.each(['no_window', 'loading'] as const)(
        'does not announce the %s state',
        (status) => {
            show({ status });

            expect(hint()).not.toBeEmptyDOMElement();
            expect(screen.getByRole('status')).toBeEmptyDOMElement();
        },
    );

    it('offers a retry without stopping the form', () => {
        const retry = vi.fn();
        show({ status: 'error', retry });

        expect(hint()).toHaveTextContent('You can still save.');
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
        expect(retry).toHaveBeenCalledOnce();
    });
});

describe('units that are free but not ready', () => {
    it('says how many of the free units cannot be sent yet', () => {
        const answered = data(2);
        const lines = availabilityLines(
            {
                ...answered,
                assets: {
                    mobile_crane: {
                        label: 'Mobile Crane',
                        free: 2,
                        not_ready: 1,
                        total: 4,
                    },
                },
            },
            { personnel: {}, assets: { mobile_crane: 1 } },
        );

        expect(lines).toEqual([
            {
                key: 'mobile_crane',
                text: "2 of 4 mobile cranes, 1 can't be sent yet",
                isShort: false,
            },
        ]);
    });
});
