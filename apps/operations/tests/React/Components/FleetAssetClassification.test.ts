import { describe, expect, it } from 'vitest';
import {
    classifyFleetAsset,
    describeFleetKinds,
    filterFleetLocationsByCategory,
    filterFleetLocationsByScope,
    getFleetAssetCategoryLabel,
} from '@/components/workspace/fleet/fleet-asset-classification';

describe('fleet asset categories', () => {
    it.each([
        [{ kind: 'tower_crane', subtype: null }, 'tower_cranes'],
        [{ kind: 'crane', subtype: 'Tower_Crane' }, 'tower_cranes'],
        [{ kind: 'mobile_crane', subtype: null }, 'mobile_cranes'],
        [
            { kind: 'crane', subtype: 'All-terrain Mobile Crane' },
            'mobile_cranes',
        ],
        [{ kind: 'equipment', subtype: 'Wheel loader' }, 'heavy_equipment'],
        [{ kind: 'forklift', subtype: null }, 'heavy_equipment'],
        [{ kind: 'truck', subtype: null }, 'transport'],
        [{ kind: 'vehicle', subtype: 'Flatbed trailer' }, 'transport'],
        [{ kind: 'unclassified', subtype: 'special purpose asset' }, 'other'],
    ] as const)('resolves legacy kind/subtype %o to %s', (asset, category) => {
        expect(classifyFleetAsset({ ...asset, category: null })).toBe(category);
    });

    it('uses the canonical category when present and keeps asset rows in sync with a category filter', () => {
        const locations = [
            {
                id: 1,
                asset: {
                    id: 1,
                    code: 'TC-01',
                    name: 'Tower crane',
                    kind: 'crane',
                    subtype: 'Tower crane',
                    category: 'tower_cranes',
                },
            },
            {
                id: 2,
                asset: {
                    id: 2,
                    code: 'TR-01',
                    name: 'Truck',
                    kind: 'truck',
                    subtype: null,
                    category: 'transport',
                },
            },
            { id: 3, asset: null },
        ];

        expect(
            classifyFleetAsset({
                kind: 'truck',
                subtype: null,
                category: 'tower_cranes',
            }),
        ).toBe('tower_cranes');
        expect(
            filterFleetLocationsByCategory(locations, 'tower_cranes').map(
                ({ id }) => id,
            ),
        ).toEqual([1]);
        expect(
            filterFleetLocationsByCategory(locations, null).map(({ id }) => id),
        ).toEqual([1, 2]);
    });
});

describe('filterFleetLocationsByScope', () => {
    it('keeps the map to the units of the open register tab', () => {
        const locations = ['truck', 'vehicle', 'crane', 'equipment'].map(
            (kind, id) => ({ id, asset: { kind } }),
        );
        const kinds = (scope: 'all' | 'fleet' | 'equipment') =>
            filterFleetLocationsByScope(locations, scope).map(
                ({ asset }) => asset.kind,
            );

        expect(kinds('all')).toHaveLength(4);
        expect(kinds('fleet')).toEqual(['truck', 'vehicle']);
        expect(kinds('equipment')).toEqual(['crane', 'equipment']);
    });
});

describe('getFleetAssetCategoryLabel', () => {
    it('uses the label the server sent for the unit', () => {
        expect(
            getFleetAssetCategoryLabel({
                kind: 'crane',
                category: 'mobile_cranes',
                category_label: 'Mobile crane',
            }),
        ).toBe('Mobile crane');
    });

    it.each([
        ['tower_cranes', 'Tower crane'],
        ['mobile_cranes', 'Mobile crane'],
        ['heavy_equipment', 'Heavy equipment'],
        ['transport', 'Transport'],
        ['other', 'Other asset'],
    ])('names one %s unit when the label is missing', (category, label) => {
        expect(getFleetAssetCategoryLabel({ kind: 'x', category })).toBe(label);
    });
});

describe('describeFleetKinds', () => {
    it('explains a scope total as the kinds that make it up', () => {
        expect(
            describeFleetKinds({
                mobile_cranes: 4,
                tower_cranes: 1,
                heavy_equipment: 3,
                transport: 0,
            }),
        ).toBe('4 mobile cranes · 1 tower crane · 3 heavy equipment');
    });

    it('says nothing when the counts are missing', () => {
        expect(describeFleetKinds({})).toBeNull();
    });
});
