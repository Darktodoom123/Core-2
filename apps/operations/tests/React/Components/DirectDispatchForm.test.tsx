import { router } from '@inertiajs/react';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useDirectDispatchForm } from '@/components/workspace/direct-dispatch/use-direct-dispatch-form';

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
});
