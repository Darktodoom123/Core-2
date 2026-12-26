import { act, render, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MultiSlotMapLayer } from '@/components/maplibre/site-location-picker/multi-slot-map-layer';
import { useSiteLocationPicker } from '@/components/maplibre/site-location-picker/use-site-location-picker';

const map = vi.hoisted(() => ({
    on: vi.fn(),
    off: vi.fn(),
    once: vi.fn(),
    isStyleLoaded: vi.fn(() => false),
    getLayer: vi.fn(),
    getSource: vi.fn(),
}));

vi.mock('@/components/maplibre/maplibre-map', () => ({
    MapLibreMap: () => null,
    useMapLibre: () => ({ map, maplibregl: {} }),
}));

function found(latitude: number, longitude: number) {
    return {
        ok: true,
        json: async () => ({ data: { latitude, longitude } }),
    };
}

describe('site location picker', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('lets only the latest address search move the pin', async () => {
        const answers: Array<(value: unknown) => void> = [];
        vi.stubGlobal(
            'fetch',
            vi.fn(() => new Promise((resolve) => answers.push(resolve))),
        );
        const onChange = vi.fn();
        const { result } = renderHook(() =>
            useSiteLocationPicker({
                latitude: null,
                longitude: null,
                onChange,
            }),
        );

        act(() => void result.current.handleCenterOnSite('Makati'));
        act(() => void result.current.handleCenterOnSite('Cebu'));

        await act(async () => answers[1](found(10.3, 123.9)));
        await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
        await act(async () => answers[0](found(14.5, 121)));

        expect(onChange).toHaveBeenCalledTimes(1);
        expect(onChange).toHaveBeenCalledWith({
            latitude: 10.3,
            longitude: 123.9,
        });
        expect(result.current.isSearching).toBe(false);
    });

    it('drops a search that answers after the picker closed', async () => {
        let answer: (value: unknown) => void = () => undefined;
        vi.stubGlobal(
            'fetch',
            vi.fn(() => new Promise((resolve) => (answer = resolve))),
        );
        const onChange = vi.fn();
        const { result, unmount } = renderHook(() =>
            useSiteLocationPicker({
                latitude: null,
                longitude: null,
                onChange,
            }),
        );

        act(() => void result.current.handleCenterOnSite('Makati'));
        unmount();
        await act(async () => answer(found(14.5, 121)));

        expect(onChange).not.toHaveBeenCalled();
    });

    it('stops waiting for the map style when the layer goes away', () => {
        const { unmount } = render(
            <MultiSlotMapLayer
                slots={[]}
                selectedSlotId={null}
                singlePosition={null}
                targetFlyTo={null}
                showJibRadius
                onPinDrop={vi.fn()}
                onSelectSlot={vi.fn()}
            />,
        );
        const [event, listener] = map.once.mock.calls[0];
        unmount();

        expect(event).toBe('styledata');
        expect(map.off).toHaveBeenCalledWith('styledata', listener);
    });
});
