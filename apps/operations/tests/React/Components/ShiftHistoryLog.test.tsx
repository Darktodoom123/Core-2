import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    ShiftHistoryLog,
    shiftHistoryParams,
} from '@/components/workspace/assign/shift-history-log';

const replace = vi.fn();
let pageUrl = '/?view=reports&report=hours';

vi.mock('@inertiajs/react', () => ({
    router: { replace: (...args: unknown[]) => replace(...args) },
    usePage: () => ({ url: pageUrl, props: {} }),
}));

function goTo(url: string) {
    pageUrl = url;
    window.history.replaceState({}, '', url);
}

const writtenAddress = () =>
    new URL(
        (replace.mock.calls.at(-1) as [{ url: string }])[0].url,
        'http://localhost',
    ).searchParams;

function shift(
    id: number,
    name: string,
    overrides: Record<string, unknown> = {},
) {
    return {
        id,
        operator: { id: id * 10, name },
        asset: { id: 1, code: 'CRN-01', name: 'Crane' },
        dispatch_job: { id: 42, reference: 'DSP-42' },
        status: { value: 'completed', label: 'Shift Completed' },
        is_open: false,
        started_at: '2026-11-20T07:00:00+08:00',
        ended_at: '2026-11-20T17:00:00+08:00',
        operating_minutes: 300,
        driving_minutes: 60,
        standby_minutes: 30,
        break_minutes: 60,
        counted_minutes: 360,
        near_limit: false,
        cap_reached: false,
        is_certified: true,
        certified_at: '2026-11-20T17:05:00+08:00',
        remarks: null,
        ...overrides,
    };
}

describe('ShiftHistoryLog', () => {
    let fetchMock: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        replace.mockReset();
        goTo('/?view=reports&report=hours');
        fetchMock = vi.fn(async () => ({
            ok: true,
            json: async () => ({
                data: [
                    shift(1, 'Ana Operator', {
                        counted_minutes: 610,
                        near_limit: true,
                        cap_reached: true,
                        is_certified: false,
                        certified_at: null,
                    }),
                    shift(2, 'Ben Driver', {
                        counted_minutes: 560,
                        near_limit: true,
                    }),
                ],
                meta: { total: 2, has_more: false, next: null },
            }),
        }));
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('loads this week and flags the 9h warning and 10h cap', async () => {
        // Wednesday 30 December 2026, Manila.
        vi.useFakeTimers({
            toFake: ['Date'],
            now: new Date('2026-12-30T04:00:00Z'),
        });
        render(<ShiftHistoryLog />);

        expect(await screen.findByText('Ana Operator')).toBeInTheDocument();
        expect(screen.getByText('10h cap reached')).toBeInTheDocument();
        expect(screen.getByText('Past 9h warning')).toBeInTheDocument();
        expect(
            screen.getByText('Not certified', { selector: 'span' }),
        ).toBeInTheDocument();
        expect(screen.getByText('10h 10m counted')).toBeInTheDocument();
        expect(
            screen.getAllByRole('link', { name: 'DSP-42' })[0],
        ).toHaveAttribute(
            'href',
            expect.stringContaining('/operations/dispatch-jobs/42?return_to='),
        );
        // 44px to tap on a phone (WCAG 2.5.5).
        expect(screen.getAllByRole('link', { name: 'DSP-42' })[0]).toHaveClass(
            'max-lg:min-h-11',
        );
        expect(fetchMock).toHaveBeenCalledWith(
            '/operations/hos-shifts?limit=20&from=2026-12-28&to=2027-01-03',
            expect.objectContaining({ credentials: 'same-origin' }),
        );
    });

    it('reloads with the chosen flag and the submitted search', async () => {
        goTo('/?view=reports&report=hours&from=2026-12-01&to=2026-12-05');
        render(<ShiftHistoryLog />);
        await screen.findByText('Ana Operator');

        fireEvent.click(screen.getByRole('button', { name: 'Hit 10h cap' }));
        await waitFor(() =>
            expect(fetchMock).toHaveBeenLastCalledWith(
                '/operations/hos-shifts?limit=20&flag=cap_reached&from=2026-12-01&to=2026-12-05',
                expect.anything(),
            ),
        );

        fireEvent.change(screen.getByLabelText('Operator name'), {
            target: { value: 'Ana' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
        await waitFor(() =>
            expect(fetchMock).toHaveBeenLastCalledWith(
                '/operations/hos-shifts?limit=20&flag=cap_reached&from=2026-12-01&to=2026-12-05&search=Ana',
                expect.anything(),
            ),
        );
    });

    it('reads the operator, flag, period and name from the address', async () => {
        goTo(
            '/?view=reports&report=hours&operator_id=10&flag=open&days=all&search=Ana',
        );
        fetchMock.mockResolvedValue({
            ok: true,
            json: async () => ({
                data: [shift(1, 'Ana Operator')],
                meta: {
                    total: 1,
                    has_more: false,
                    next: null,
                    operator: { id: 10, name: 'Ana Operator' },
                },
            }),
        });
        render(<ShiftHistoryLog />);

        expect(await screen.findByText('Operator: Ana Operator')).toBeVisible();
        expect(fetchMock).toHaveBeenCalledWith(
            '/operations/hos-shifts?limit=20&flag=open&search=Ana&operator_id=10',
            expect.anything(),
        );
        expect(screen.getByLabelText('Operator name')).toHaveValue('Ana');
        // The days come from the period control of all reports.
        expect(screen.queryByLabelText('Period')).not.toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Open now' }),
        ).toHaveAttribute('aria-pressed', 'true');

        fireEvent.click(
            screen.getByRole('button', { name: 'Remove operator filter' }),
        );

        expect(writtenAddress().has('operator_id')).toBe(false);
        expect(writtenAddress().get('report')).toBe('hours');
        expect(writtenAddress().get('flag')).toBe('open');
        await waitFor(() =>
            expect(fetchMock).toHaveBeenLastCalledWith(
                '/operations/hos-shifts?limit=20&flag=open&search=Ana',
                expect.anything(),
            ),
        );
        expect(screen.queryByText(/^Operator:/)).not.toBeInTheDocument();
    });

    it('writes chosen filters to the address and ignores unusable ones', async () => {
        goTo(
            '/?view=reports&report=hours&operator_id=abc&flag=nope&from=2026-12-01&to=2026-12-05',
        );
        render(<ShiftHistoryLog />);
        await screen.findByText('Ana Operator');

        expect(fetchMock).toHaveBeenCalledWith(
            '/operations/hos-shifts?limit=20&from=2026-12-01&to=2026-12-05',
            expect.anything(),
        );
        expect(screen.queryByText(/^Operator:/)).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));

        // Applying a filter keeps the chosen days.
        expect(writtenAddress().get('from')).toBe('2026-12-01');
        expect(writtenAddress().get('to')).toBe('2026-12-05');
        expect(writtenAddress().has('flag')).toBe(false);
        expect(writtenAddress().has('operator_id')).toBe(false);
    });

    it('builds params without defaults', () => {
        expect(
            shiftHistoryParams({
                flag: 'all',
                days: null,
                search: ' ',
                operatorId: null,
            }).toString(),
        ).toBe('limit=20');
    });

    it('renders Force close for open shifts when meta.can_force_close is true and posts CSRF JSON', async () => {
        document.cookie = 'XSRF-TOKEN=test-xsrf-token';
        const openShift = shift(7, 'Carlos Open', {
            status: { value: 'active', label: 'Active' },
            is_open: true,
            ended_at: null,
            is_certified: false,
            certified_at: null,
        });
        let callCount = 0;
        fetchMock.mockImplementation(
            async (url: string, init?: RequestInit) => {
                callCount += 1;

                if (url === '/operations/hos-shifts/7/force-close') {
                    expect(init?.method).toBe('POST');
                    expect(init?.headers).toEqual(
                        expect.objectContaining({
                            'X-XSRF-TOKEN': 'test-xsrf-token',
                            'Content-Type': 'application/json',
                        }),
                    );

                    return {
                        ok: true,
                        json: async () => ({
                            data: { ...openShift, is_open: false },
                            message:
                                'Operator shift force-closed without certification.',
                        }),
                    };
                }

                return {
                    ok: true,
                    json: async () => ({
                        data: [openShift],
                        meta: {
                            total: 1,
                            has_more: false,
                            next: null,
                            can_force_close: true,
                        },
                    }),
                };
            },
        );

        render(<ShiftHistoryLog />);
        await screen.findByText('Carlos Open');

        fireEvent.click(screen.getByRole('button', { name: 'Force close…' }));
        fireEvent.click(
            screen.getByRole('button', { name: 'Force close shift' }),
        );
        expect(screen.getByRole('alert')).toHaveTextContent(
            /at least 6 characters/i,
        );

        fireEvent.change(
            screen.getByLabelText(/Reason \(required, min 6 characters\)/i),
            { target: { value: 'Operator forgot to clock out' } },
        );
        fireEvent.click(
            screen.getByRole('button', { name: 'Force close shift' }),
        );

        await waitFor(() => {
            expect(fetchMock).toHaveBeenCalledWith(
                '/operations/hos-shifts/7/force-close',
                expect.objectContaining({
                    method: 'POST',
                    body: JSON.stringify({
                        reason: 'Operator forgot to clock out',
                    }),
                }),
            );
        });
        expect(callCount).toBeGreaterThanOrEqual(3);
    });
});
