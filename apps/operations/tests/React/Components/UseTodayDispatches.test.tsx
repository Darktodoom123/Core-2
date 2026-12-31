import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useTodayDispatches } from '@/components/dashboards/manager/use-today-dispatches';

const MONDAY = new Date(2026, 11, 28).getTime();
const TUESDAY = new Date(2026, 11, 29).getTime();
const fetchMock = vi.fn();
const answer = (jobs: unknown[]) => ({
    ok: true,
    status: 200,
    json: () => Promise.resolve({ jobs, total: jobs.length }),
});

beforeEach(() => vi.stubGlobal('fetch', fetchMock));
afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
});

it('keeps the list but reports the error when a later check fails', async () => {
    fetchMock.mockResolvedValueOnce(answer([{ id: 1 }]));
    const { result } = renderHook(() =>
        useTodayDispatches({
            dayStart: MONDAY,
            enabled: true,
            refreshKey: 'a',
        }),
    );
    await waitFor(() => expect(result.current.status).toBe('ready'));

    fetchMock.mockResolvedValueOnce({ ok: false, status: 500 });
    act(() => result.current.retry());

    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.status).toBe('ready');
    expect(result.current.jobs).toHaveLength(1);
});

it("never shows yesterday's jobs as today's after midnight", async () => {
    fetchMock.mockResolvedValueOnce(answer([{ id: 1 }]));
    const { result, rerender } = renderHook(
        ({ dayStart }) =>
            useTodayDispatches({ dayStart, enabled: true, refreshKey: 'a' }),
        { initialProps: { dayStart: MONDAY } },
    );
    await waitFor(() => expect(result.current.status).toBe('ready'));

    fetchMock.mockResolvedValueOnce({ ok: false, status: 500 });
    rerender({ dayStart: TUESDAY });
    expect(result.current.status).toBe('loading');
    expect(result.current.jobs).toHaveLength(0);

    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.jobs).toHaveLength(0);
});

it('stops waiting for an answer that does not come', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(
        (_url: string, { signal }: { signal: AbortSignal }) =>
            new Promise((_resolve, reject) => {
                signal.addEventListener('abort', () =>
                    reject(new Error('aborted')),
                );
            }),
    );
    const { result } = renderHook(() =>
        useTodayDispatches({
            dayStart: MONDAY,
            enabled: true,
            refreshKey: 'a',
        }),
    );

    await act(() => vi.advanceTimersByTimeAsync(14_000));
    expect(result.current.status).toBe('loading');

    await act(() => vi.advanceTimersByTimeAsync(2_000));
    expect(result.current.status).toBe('error');
    vi.useRealTimers();
});
