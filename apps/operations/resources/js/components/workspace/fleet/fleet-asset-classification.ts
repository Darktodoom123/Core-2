export type FleetAssetCategory =
    | 'tower_cranes'
    | 'mobile_cranes'
    | 'heavy_equipment'
    | 'transport'
    | 'other';

export const FLEET_ASSET_CATEGORY_LABELS: Record<FleetAssetCategory, string> = {
    tower_cranes: 'Tower cranes',
    mobile_cranes: 'Mobile cranes',
    heavy_equipment: 'Heavy equipment',
    transport: 'Transport',
    other: 'Other assets',
};

const UNIT_LABELS: Record<FleetAssetCategory, string> = {
    tower_cranes: 'Tower crane',
    mobile_cranes: 'Mobile crane',
    heavy_equipment: 'Heavy equipment',
    transport: 'Transport',
    other: 'Other asset',
};

const COUNT_NOUNS: Record<FleetAssetCategory, readonly [string, string]> = {
    mobile_cranes: ['mobile crane', 'mobile cranes'],
    tower_cranes: ['tower crane', 'tower cranes'],
    heavy_equipment: ['heavy equipment', 'heavy equipment'],
    transport: ['transport unit', 'transport units'],
    other: ['other asset', 'other assets'],
};

export interface ClassifiableFleetAsset {
    kind: string;
    subtype?: string | null;
    category?: string | null;
    category_label?: string | null;
}

export function isFleetAssetCategory(
    value: unknown,
): value is FleetAssetCategory {
    return (
        value === 'tower_cranes' ||
        value === 'mobile_cranes' ||
        value === 'heavy_equipment' ||
        value === 'transport' ||
        value === 'other'
    );
}

export function classifyFleetAsset(
    asset: ClassifiableFleetAsset,
): FleetAssetCategory {
    if (isFleetAssetCategory(asset.category)) {
        return asset.category;
    }

    const kind = (asset.kind ?? '').trim().toLowerCase().replace(/[_-]+/g, ' ');
    const subtype = (asset.subtype ?? '')
        .trim()
        .toLowerCase()
        .replace(/[_-]+/g, ' ');

    if (
        kind === 'tower crane' ||
        kind.includes('tower crane') ||
        subtype.includes('tower crane')
    ) {
        return 'tower_cranes';
    }

    const heavyEquipmentTerms = [
        'equipment',
        'excavator',
        'loader',
        'forklift',
        'manlift',
        'backhoe',
        'dozer',
        'grader',
        'skid steer',
    ];

    if (
        heavyEquipmentTerms.some(
            (term) => kind.includes(term) || subtype.includes(term),
        )
    ) {
        return 'heavy_equipment';
    }

    if (kind.includes('crane') || subtype.includes('crane')) {
        return 'mobile_cranes';
    }

    if (
        kind.includes('truck') ||
        kind.includes('vehicle') ||
        kind.includes('trailer') ||
        subtype.includes('truck') ||
        subtype.includes('trailer')
    ) {
        return 'transport';
    }

    return 'other';
}

export type FleetScope = 'all' | 'fleet' | 'equipment';

/** The two register tabs: trucks and vehicles, or everything else. */
export function filterFleetLocationsByScope<
    T extends { asset: ClassifiableFleetAsset | null },
>(locations: T[], scope: FleetScope): T[] {
    if (scope === 'all') {
        return locations;
    }

    return locations.filter(({ asset }) => {
        const isVehicle = asset?.kind === 'truck' || asset?.kind === 'vehicle';

        return asset !== null && isVehicle === (scope === 'fleet');
    });
}

export function filterFleetLocationsByCategory<
    T extends {
        asset: ClassifiableFleetAsset | null;
    },
>(locations: T[], category: FleetAssetCategory | null): T[] {
    if (category === null) {
        return locations.filter((location) => location.asset !== null);
    }

    return locations.filter(
        (location) =>
            location.asset !== null &&
            classifyFleetAsset(location.asset) === category,
    );
}

/** The kind of one unit, in the server's words. */
export function getFleetAssetCategoryLabel(
    asset: ClassifiableFleetAsset,
): string {
    return (
        asset.category_label?.trim() || UNIT_LABELS[classifyFleetAsset(asset)]
    );
}

/** "4 mobile cranes · 2 tower cranes": what a scope total is made of. */
export function describeFleetKinds(
    counts: Partial<Record<string, number>>,
): string | null {
    const parts = (Object.keys(COUNT_NOUNS) as FleetAssetCategory[]).flatMap(
        (category) => {
            const count = counts[category] ?? 0;
            const [one, many] = COUNT_NOUNS[category];

            return count > 0 ? [`${count} ${count === 1 ? one : many}`] : [];
        },
    );

    return parts.length > 0 ? parts.join(' · ') : null;
}
