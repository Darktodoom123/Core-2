import { SqliteActorJsonStore } from './actorJsonStore';
import type { ActorStore } from './actorJsonStore';

/** The unit this operator is linked to on this phone, and since when. */
export interface UnitLink {
    assetCode: string;
    /** ISO time the link was made; post-trips before it don't count. */
    linkedAt: string;
    /** Optional server asset identifier so post-trip/DVIR works with 0 live jobs. */
    assetId?: number | null;
    /** Optional asset display name cached with the link. */
    assetName?: string | null;
}

export type UnitLinkStore = ActorStore<UnitLink>;

function parseUnitLink(value: unknown): UnitLink | null {
    if (
        !value ||
        typeof value !== 'object' ||
        !('assetCode' in value) ||
        typeof value.assetCode !== 'string' ||
        value.assetCode === '' ||
        !('linkedAt' in value) ||
        typeof value.linkedAt !== 'string' ||
        !Number.isFinite(Date.parse(value.linkedAt))
    ) {
        return null;
    }

    const record = value as Record<string, unknown>;
    const parsed: UnitLink = {
        assetCode: value.assetCode,
        linkedAt: value.linkedAt,
    };

    if (typeof record.assetId === 'number' && Number.isFinite(record.assetId)) {
        parsed.assetId = record.assetId;
    } else if (record.assetId === null) {
        parsed.assetId = null;
    }

    if (typeof record.assetName === 'string') {
        parsed.assetName = record.assetName;
    } else if (record.assetName === null) {
        parsed.assetName = null;
    }

    return parsed;
}

export const unitLinkStore: UnitLinkStore = new SqliteActorJsonStore({
    databaseName: 'core2-unit-link.db',
    table: 'unit_links',
    column: 'link_json',
    parse: parseUnitLink,
});
