import { act, renderHook } from '@testing-library/react';
import type React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useSiteLocationPicker } from '@/components/maplibre/site-location-picker/use-site-location-picker';

type PickerProps = Parameters<typeof useSiteLocationPicker>[0];

const slot = (key: string, latitude: number) => ({
    slot_key: key,
    name: `Crane ${key}`,
    required_type: 'tower_crane',
    jib_radius_meters: 60,
    site_latitude: latitude,
    site_longitude: 121,
});

const picker = (keys: string[], onSaveSlots = vi.fn()) => {
    const props = {
        latitude: null,
        longitude: null,
        onChange: vi.fn(),
        onSaveSlots,
        plannedSlots: keys.map((key, index) => slot(key, 14 + index)),
    } as unknown as PickerProps;

    return {
        onSaveSlots,
        ...renderHook(() => useSiteLocationPicker(props)),
    };
};

const click = { stopPropagation: vi.fn() } as unknown as React.MouseEvent;
const submit = { preventDefault: vi.fn() } as unknown as React.FormEvent;

describe('Site location picker slot keys', () => {
    it.each([
        ['after removing the first position', ['TC-1', 'TC-2', 'TC-3'], 'TC-1'],
        ['after removing a middle position', ['TC-1', 'TC-2', 'TC-3'], 'TC-2'],
    ])('stay unique when adding %s', (_name, keys, removed) => {
        const { result } = picker(keys);

        act(() => result.current.handleRemoveSlot(removed, click));
        act(() => result.current.handleAddSlot());
        act(() => result.current.handleAddSlot());

        const slots = result.current.slotsState;
        expect(new Set(slots.map((s) => s.id)).size).toBe(4);
        expect(new Set(slots.map((s) => s.slotKey)).size).toBe(4);
        expect(new Set(slots.map((s) => s.name)).size).toBe(4);
        expect(result.current.activeSlot?.id).toBe(slots[3].id);
    });

    it('moves only the new position when it is pinned, and saves distinct keys', () => {
        const { onSaveSlots, result } = picker(['TC-1', 'TC-2', 'TC-3']);

        act(() => result.current.handleRemoveSlot('TC-2', click));
        act(() => result.current.handleAddSlot());
        act(() => result.current.handlePinDrop(10, 120));

        expect(result.current.slotsState.map((s) => s.latitude)).toEqual([
            14, 16, 10,
        ]);

        act(() => result.current.handleApplyCustom(submit));

        const saved = onSaveSlots.mock.calls[0][0] as { slot_key: string }[];
        expect(new Set(saved.map((s) => s.slot_key)).size).toBe(3);
    });

    it('skips a key already used by a position with another name', () => {
        const { result } = picker(['TC-2']);

        act(() => result.current.handleAddSlot());

        expect(result.current.slotsState.map((s) => s.slotKey)).toEqual([
            'TC-2',
            'TC-3',
        ]);
    });

    it('keeps the plain sequence when nothing was removed', () => {
        const { result } = picker(['TC-1']);

        act(() => result.current.handleAddSlot());

        expect(result.current.slotsState[1]).toMatchObject({
            id: 'TC-2',
            name: 'Tower Crane Position 2',
            slotKey: 'TC-2',
        });
    });
});
