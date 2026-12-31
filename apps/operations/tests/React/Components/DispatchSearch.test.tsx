import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    readDispatchDeskState,
    useDispatchDeskState,
} from '@/components/workspace/dispatch-desk/use-dispatch-desk-state';
import {
    dispatchSearchParams,
    useDispatchSearch,
} from '@/components/workspace/dispatch-desk/use-dispatch-search';

const history = readDispatchDeskState('?dispatch_view=history');
const response = (total: number) => ({
    ok: true,
    json: async () => ({
        jobs: [],
        total,
        current_page: 1,
        last_page: Math.max(1, Math.ceil(total / 25)),
        per_page: 25,
        attention_total: 0,
        needs_assignment_total: 0,
    }),
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe('complete dispatch search', () => {
    it('keeps a new local view when an older deferred URL arrives and still accepts browser back', () => {
        const original = '/?view=dispatch';
        window.history.replaceState({}, '', original);
        const { result, rerender } = renderHook(
            ({ url }) => useDispatchDeskState(undefined, url),
            { initialProps: { url: original } },
        );
        act(() => result.current.setView('incoming'));
        const newer = window.location.pathname + window.location.search;
        rerender({ url: newer });
        rerender({ url: original });
        expect(result.current.state.view).toBe('incoming');
        expect(window.location.search).toContain('dispatch_view=incoming');
        act(() => {
            window.history.replaceState({}, '', original);
            window.dispatchEvent(new PopStateEvent('popstate'));
        });
        expect(result.current.state.view).toBe('schedule');
    });

    it('applies atomic view+intake updates without superseding identical local URLs', () => {
        const original = '/?view=dispatch';
        window.history.replaceState({}, '', original);
        const { result, rerender } = renderHook(
            ({ url }) => useDispatchDeskState(undefined, url),
            { initialProps: { url: original } },
        );

        act(() =>
            result.current.updateState({
                view: 'incoming',
                showIntake: true,
                intakeMode: null,
            }),
        );

        const newer = window.location.pathname + window.location.search;
        expect(newer).toContain('dispatch_view=incoming');
        expect(newer).toContain('dispatch_intake=1');

        // Re-applying an identical state (e.g. intakeMode: null) must not mark `newer` superseded.
        act(() => result.current.setIntakeMode(null));
        rerender({ url: newer });
        expect(result.current.state.view).toBe('incoming');
        expect(result.current.state.showIntake).toBe(true);
    });
    const paramsFor = (url: string) =>
        new URLSearchParams(dispatchSearchParams(readDispatchDeskState(url)));

    it('sends the local day, search and page of a list to the server', () => {
        const params = paramsFor(
            '?dispatch_date=2026-09-05&dispatch_page=3&dispatch_q=old',
        );

        expect(params.get('ends_after')).toBe(
            new Date(2026, 8, 5).toISOString(),
        );
        expect(params.get('starts_before')).toBe(
            new Date(2026, 8, 6).toISOString(),
        );
        expect(params.get('page')).toBe('3');
        expect(params.get('q')).toBe('old');
        expect(params.has('calendar')).toBe(false);
    });

    it('asks for every dispatch of the weeks a month board draws', () => {
        const params = paramsFor(
            '?dispatch_date=2026-09-05&dispatch_mode=calendar&dispatch_period=month',
        );

        // 1 September 2026 is a Tuesday, so the board starts on Monday 31 August.
        expect(params.get('calendar')).toBe('1');
        expect(params.get('ends_after')).toBe(
            new Date(2026, 7, 31).toISOString(),
        );
        expect(
            Date.parse(params.get('starts_before')!) -
                Date.parse(params.get('ends_after')!),
        ).toBe(42 * 86_400_000);
    });

    it.each(['day', 'week', 'month'])(
        'never lets a filter change what a %s board is told',
        (period) => {
            const board = `?dispatch_date=2026-09-05&dispatch_mode=calendar&dispatch_period=${period}`;

            expect(
                paramsFor(
                    `${board}&dispatch_attention=1&dispatch_q=old&dispatch_source=manual&dispatch_needs_assignment=1&dispatch_page=3`,
                ).toString(),
            ).toBe(paramsFor(board).toString());
        },
    );

    it('resets pagination for a new filter while selection preserves the page', () => {
        const { result } = renderHook(() =>
            useDispatchDeskState(
                undefined,
                '/?dispatch_view=history&dispatch_page=4',
            ),
        );
        act(() => result.current.setSelectedJobId(99));
        expect(result.current.state.page).toBe(4);
        act(() => result.current.setQuery('older job'));
        expect(result.current.state.page).toBe(1);
    });

    it('debounces queries and ignores a late result from a cancelled search', async () => {
        vi.useFakeTimers();
        let finishOld: (value: ReturnType<typeof response>) => void = () => {};
        const fetcher = vi
            .fn()
            .mockImplementationOnce(
                () =>
                    new Promise((resolve) => {
                        finishOld = resolve;
                    }),
            )
            .mockResolvedValueOnce(response(2));
        vi.stubGlobal('fetch', fetcher);
        const { result, rerender } = renderHook(
            ({ query }) => useDispatchSearch({ ...history, query }, [], false),
            { initialProps: { query: 'old' } },
        );
        await act(async () => {
            await vi.advanceTimersByTimeAsync(250);
        });
        rerender({ query: 'new' });
        expect(fetcher.mock.calls[0][1].signal.aborted).toBe(true);
        await act(async () => {
            await vi.advanceTimersByTimeAsync(250);
        });
        expect(result.current.page?.total).toBe(2);
        await act(async () => {
            finishOld(response(99));
        });
        expect(result.current.page?.total).toBe(2);
        expect(fetcher.mock.calls[1][0]).toContain('q=new');
    });

    it('exposes failure and recovers when the user retries', async () => {
        vi.useFakeTimers();
        vi.stubGlobal(
            'fetch',
            vi
                .fn()
                .mockRejectedValueOnce(new Error('offline'))
                .mockResolvedValueOnce(response(0)),
        );
        const { result } = renderHook(() =>
            useDispatchSearch(history, [], false),
        );
        await act(async () => {
            await vi.advanceTimersByTimeAsync(250);
        });
        expect(result.current.error).toContain('Retry');
        expect(result.current.page).toBeNull();
        act(() => result.current.retry());
        await act(async () => {
            await vi.advanceTimersByTimeAsync(250);
        });
        expect(result.current.error).toBeNull();
        expect(result.current.page?.total).toBe(0);
    });

    it('does not query the daily desk while using incoming work or resource coverage', async () => {
        vi.useFakeTimers();
        const fetcher = vi.fn();
        vi.stubGlobal('fetch', fetcher);
        renderHook(() =>
            useDispatchSearch({ ...history, view: 'incoming' }, [], false),
        );
        renderHook(() =>
            useDispatchSearch(
                { ...history, view: 'schedule', mode: 'resources' },
                [],
                false,
            ),
        );
        await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
        });
        expect(fetcher).not.toHaveBeenCalled();
    });

    it('sends delayed=1 and stage on in-progress and outcome on history without leaking attention=1', () => {
        const inProgressParams = new URLSearchParams(
            dispatchSearchParams(
                readDispatchDeskState(
                    '?dispatch_view=in-progress&dispatch_delayed=1&dispatch_stage=en_route&dispatch_attention=1',
                ),
            ),
        );
        expect(inProgressParams.get('view')).toBe('in-progress');
        expect(inProgressParams.get('delayed')).toBe('1');
        expect(inProgressParams.get('stage')).toBe('en_route');
        expect(inProgressParams.get('attention')).toBeNull();

        const historyParams = new URLSearchParams(
            dispatchSearchParams(
                readDispatchDeskState(
                    '?dispatch_view=history&dispatch_outcome=cancelled',
                ),
            ),
        );
        expect(historyParams.get('view')).toBe('history');
        expect(historyParams.get('outcome')).toBe('cancelled');
    });
});
