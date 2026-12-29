import { router } from '@inertiajs/react';
import { act, renderHook } from '@testing-library/react';
import type { FormEvent } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { useDirectDispatchForm } from '@/components/workspace/direct-dispatch/use-direct-dispatch-form';
import { localDateTimeToIso, toLocalDateTimeInput } from '@/lib/date-utils';

describe('localDateTimeToIso', () => {
    it('reads a naive picker value in the browser timezone', () => {
        expect(localDateTimeToIso('2026-09-30T22:00')).toBe(
            new Date(2026, 8, 30, 22, 0).toISOString(),
        );
    });

    it('accepts seconds and the space-separated picker format', () => {
        expect(localDateTimeToIso('2026-09-30T07:30:15')).toBe(
            new Date(2026, 8, 30, 7, 30, 15).toISOString(),
        );
        expect(localDateTimeToIso('2026-09-30 22:00')).toBe(
            new Date(2026, 8, 30, 22, 0).toISOString(),
        );
    });

    it('leaves empty, date-only, offset-aware and invalid values unchanged', () => {
        expect(localDateTimeToIso('')).toBe('');
        expect(localDateTimeToIso('2026-09-30')).toBe('2026-09-30');
        expect(localDateTimeToIso('2026-09-30T14:00:00.000Z')).toBe(
            '2026-09-30T14:00:00.000Z',
        );
        expect(localDateTimeToIso('2026-09-30T22:00+08:00')).toBe(
            '2026-09-30T22:00+08:00',
        );
        expect(localDateTimeToIso('2026-13-45T99:99')).toBe('2026-13-45T99:99');
    });
});

describe('toLocalDateTimeInput', () => {
    it('round-trips a UTC ISO instant back to local datetime-local format', () => {
        const iso = localDateTimeToIso('2026-09-30T22:00');
        expect(toLocalDateTimeInput(iso)).toBe('2026-09-30T22:00');
    });

    it('preserves naive local values and handles empty or invalid strings', () => {
        expect(toLocalDateTimeInput('')).toBe('');
        expect(toLocalDateTimeInput('2026-10-01T08:00')).toBe(
            '2026-10-01T08:00',
        );
        expect(toLocalDateTimeInput('2026-10-01 08:00:30')).toBe(
            '2026-10-01T08:00',
        );
        expect(toLocalDateTimeInput('not-a-date')).toBe('');
    });
});

describe('direct dispatch submission', () => {
    beforeAll(() => {
        // The draft guard subscribes to Inertia navigation events.
        Object.assign(router, { on: vi.fn(() => () => {}) });
    });

    it('posts scheduled times with the browser offset applied', () => {
        const { result } = renderHook(() => useDirectDispatchForm({}));
        const { form: untouched } = result.current;

        act(() =>
            untouched.setData({
                ...untouched.data,
                client: 'Offset Client',
                title: 'Late crane lift',
                site: 'Pasay City',
                scheduled_start: '2026-09-30T22:00',
                scheduled_end: '2026-09-30T23:30',
            }),
        );

        const { form, submit } = result.current;

        act(() => {
            submit({
                preventDefault: () => {},
            } as unknown as FormEvent<HTMLFormElement>);
        });

        expect(form.post).toHaveBeenCalledWith(
            '/operations/dispatch-jobs',
            expect.any(Object),
        );

        const transform = (
            form.transform as unknown as {
                mock: {
                    calls: [(data: typeof form.data) => typeof form.data][];
                };
            }
        ).mock.calls[0][0];
        const payload = transform(form.data);

        expect(payload.scheduled_start).toBe(
            new Date(2026, 8, 30, 22, 0).toISOString(),
        );
        expect(payload.scheduled_end).toBe(
            new Date(2026, 8, 30, 23, 30).toISOString(),
        );
        expect(payload.client).toBe('Offset Client');
    });
});
