import { router } from '@inertiajs/react';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { focusSavedDraft } from '@/components/workspace/direct-dispatch/focus-saved-draft';
import { useDirectDispatchForm } from '@/components/workspace/direct-dispatch/use-direct-dispatch-form';
import { localDateTimeToIso } from '@/lib/date-utils';

vi.mock('@/components/workspace/direct-dispatch/focus-saved-draft', () => ({
    focusSavedDraft: vi.fn(),
}));

describe('useDirectDispatchForm', () => {
    beforeEach(() => {
        (router as unknown as { on?: unknown }).on = vi.fn(() => vi.fn());
    });

    it('selects a listed requirement instead of adding it twice', () => {
        const { result } = renderHook(() => useDirectDispatchForm());
        const listed = result.current.intakeData.recommendedRequirements[0];
        expect(listed).toBeTruthy();

        act(() => result.current.form.setData('requirements', []));
        act(() =>
            result.current.setCustomRequirement(` ${listed.toUpperCase()} `),
        );
        act(() => result.current.addCustomRequirement());

        expect(result.current.customRequirements).toEqual([]);
        expect(result.current.form.data.requirements).toEqual([listed]);
    });

    it('opens the schedule on the day of the draft it saved, with nothing left to discard', () => {
        const onDirtyChange = vi.fn();
        const { result } = renderHook(() =>
            useDirectDispatchForm({ onDirtyChange }),
        );
        const values = {
            client: 'Northwind Corp.',
            title: 'Night lift',
            site: 'Pier 4',
            scheduled_start: '2026-12-29T22:00',
            scheduled_end: '2026-12-30T04:00',
        };
        Object.entries(values).forEach(([field, value]) =>
            act(() =>
                result.current.form.setData(
                    field as keyof typeof values,
                    value,
                ),
            ),
        );

        const { form } = result.current;
        let sent: Record<string, unknown> = {};
        const transform = vi
            .spyOn(form, 'transform')
            .mockImplementation((change) => {
                sent = change(form.data) as Record<string, unknown>;
            });
        const post = vi.spyOn(form, 'post').mockImplementation(() => undefined);
        act(() => result.current.submit({ preventDefault: vi.fn() } as never));

        expect(transform).toHaveBeenCalledOnce();
        expect(post.mock.calls[0][0]).toBe('/operations/dispatch-jobs');
        expect(sent).toMatchObject({
            open_schedule: true,
            schedule_date: '2026-12-29',
            scheduled_start: localDateTimeToIso(values.scheduled_start),
        });

        onDirtyChange.mockClear();
        act(() => {
            post.mock.calls[0][1]?.onSuccess?.({
                url: '/?view=dispatch&dispatch_job=41',
            } as never);
        });
        expect(onDirtyChange).toHaveBeenCalledWith(false);
        expect(focusSavedDraft).toHaveBeenCalledWith('41');
    });
});
