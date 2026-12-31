import { router } from '@inertiajs/react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DispatchContext } from '@/components/dispatch-detail/dispatch-context';
import type { DispatchDetailPageProps } from '@/types/workspace';

vi.mock('@/components/maplibre/site-location-picker', () => ({
    SiteLocationPicker: ({
        onSaveSlots,
        isSaving,
    }: {
        onSaveSlots: (slots: unknown[]) => void;
        isSaving: boolean;
    }) => (
        <button disabled={isSaving} onClick={() => onSaveSlots([])}>
            Save pins
        </button>
    ),
}));

const job = (version: number) =>
    ({
        id: 42,
        reference: 'DSP-42',
        version,
        site_latitude: 14.5,
        site_longitude: 121,
        planned_crane_slots: [],
        asset_assignments: [],
    }) as unknown as DispatchDetailPageProps['job'];
const view = (version: number) => (
    <DispatchContext job={job(version)} modalOnly pinOpen />
);

afterEach(() => vi.restoreAllMocks());

it('never overwrites pins that somebody else saved while the picker was open', () => {
    const patch = vi.spyOn(router, 'patch').mockImplementation(() => {});
    const reload = vi.spyOn(router, 'reload').mockImplementation(() => {});
    const save = () =>
        fireEvent.click(screen.getByRole('button', { name: 'Save pins' }));
    const { rerender } = render(view(3));

    // A refresh in the background brings a newer dispatch.
    rerender(view(4));
    save();
    expect(patch.mock.calls[0][1]).toMatchObject({ version: 3 });

    let handled: boolean | void;
    act(() => {
        handled = patch.mock.calls[0][2]!.onHttpException!({
            status: 409,
        } as never);
        patch.mock.calls[0][2]!.onFinish!({} as never);
    });
    expect(handled!).toBe(false);
    expect(screen.getByRole('alert')).toHaveTextContent('Not saved');
    expect(screen.getByRole('button', { name: 'Save pins' })).toBeEnabled();

    fireEvent.click(
        screen.getByRole('button', { name: 'Load the latest pins' }),
    );
    act(() => {
        void reload.mock.calls[0][0]!.onSuccess!({
            props: { job: job(4) },
        } as never);
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    save();
    expect(patch.mock.calls[1][1]).toMatchObject({ version: 4 });
});
