import type {
    CreateFuelPayload,
    FuelNoReceiptReason,
    FuelOfflineSnapshot,
    FuelUrgency,
} from '../types/fuel';

export interface FuelDraftDatabase {
    execAsync(source: string): Promise<void>;
    getFirstAsync<T>(
        source: string,
        ...params: (string | number | null)[]
    ): Promise<T | null>;
    runAsync(
        source: string,
        ...params: (string | number | null)[]
    ): Promise<unknown>;
}

export interface FuelDraft {
    quantity: string;
    purpose: string;
    fuelType: 'diesel' | 'gasoline';
    assetId: number | null;
    jobId: number | null;
    pending: CreateFuelPayload | null;
    urgency?: FuelUrgency;
    /** ISO timestamp, or null when no deadline was chosen. */
    neededBy?: string | null;
    levelPercent?: number | null;
    /** When the operator last edited this draft; drives the restore banner. */
    savedAt?: string | null;
}

export interface FuelLogDraftReceipt {
    uri: string;
    fileName?: string;
    fileSize?: number;
}

export interface FuelLogDraft {
    quantity: string;
    meter: string;
    cost: string;
    station: string;
    receiptNumber: string;
    remarks: string;
    noReceiptReason: FuelNoReceiptReason | null;
    noReceiptNote: string;
    receipt: FuelLogDraftReceipt | null;
    savedAt?: string | null;
}

export const emptyFuelDraft = (): FuelDraft => ({
    quantity: '',
    purpose: '',
    fuelType: 'diesel',
    assetId: null,
    jobId: null,
    pending: null,
    urgency: 'normal',
    neededBy: null,
    levelPercent: null,
    savedAt: null,
});

export interface FuelDraftStore {
    read(actorId: number): Promise<FuelDraft | null>;
    write(actorId: number, draft: FuelDraft): Promise<void>;
    remove(actorId: number): Promise<void>;
    readOfflineSnapshot(actorId: number): Promise<FuelOfflineSnapshot | null>;
    writeOfflineSnapshot(
        actorId: number,
        snapshot: FuelOfflineSnapshot,
    ): Promise<void>;
    saveFuelLogDraft?(
        actorId: number,
        requestId: number,
        draft: FuelLogDraft,
    ): Promise<void>;
    loadFuelLogDraft?(
        actorId: number,
        requestId: number,
    ): Promise<FuelLogDraft | null>;
    clearFuelLogDraft?(actorId: number, requestId: number): Promise<void>;
}

// A single ordered queue prevents a late autosave from resurrecting a submitted draft.
export class SqliteFuelDraftStore implements FuelDraftStore {
    private database: Promise<FuelDraftDatabase> | null = null;
    private queue: Promise<unknown> = Promise.resolve();

    constructor(
        private readonly openDatabase?: () => Promise<FuelDraftDatabase>,
    ) {}

    private open() {
        this.database ??= (
            this.openDatabase
                ? this.openDatabase()
                : import('expo-sqlite').then(({ openDatabaseAsync }) =>
                      openDatabaseAsync('core2-fuel-drafts.db'),
                  )
        )
            .then(async (db) => {
                await db.execAsync(
                    'CREATE TABLE IF NOT EXISTS fuel_drafts (actor_id INTEGER PRIMARY KEY, draft_json TEXT NOT NULL)',
                );
                await db.execAsync(
                    'CREATE TABLE IF NOT EXISTS fuel_offline_cache (actor_id INTEGER PRIMARY KEY, cache_json TEXT NOT NULL)',
                );
                await db.execAsync(
                    'CREATE TABLE IF NOT EXISTS fuel_log_drafts (actor_id INTEGER NOT NULL, request_id INTEGER NOT NULL, draft_json TEXT NOT NULL, PRIMARY KEY (actor_id, request_id))',
                );

                return db;
            })
            .catch((error: unknown) => {
                this.database = null;

                throw error;
            });

        return this.database;
    }

    private ordered<T>(operation: () => Promise<T>): Promise<T> {
        const result = this.queue.then(operation, operation);
        this.queue = result.catch(() => undefined);

        return result;
    }

    read(actorId: number): Promise<FuelDraft | null> {
        return this.ordered(async () => {
            const db = await this.open();
            const row = await db.getFirstAsync<{ draft_json: string }>(
                'SELECT draft_json FROM fuel_drafts WHERE actor_id = ?',
                actorId,
            );

            if (!row) {
                return null;
            }

            const value: unknown = JSON.parse(row.draft_json);

            if (
                !value ||
                typeof value !== 'object' ||
                !('quantity' in value) ||
                typeof value.quantity !== 'string' ||
                !('purpose' in value) ||
                typeof value.purpose !== 'string'
            ) {
                throw new Error('The saved fuel draft could not be read.');
            }

            return value as FuelDraft;
        });
    }

    write(actorId: number, draft: FuelDraft): Promise<void> {
        return this.ordered(async () => {
            const db = await this.open();
            await db.runAsync(
                'INSERT INTO fuel_drafts (actor_id, draft_json) VALUES (?, ?) ON CONFLICT(actor_id) DO UPDATE SET draft_json = excluded.draft_json',
                actorId,
                JSON.stringify(draft),
            );
        });
    }

    remove(actorId: number): Promise<void> {
        return this.ordered(async () => {
            const db = await this.open();
            await db.runAsync(
                'DELETE FROM fuel_drafts WHERE actor_id = ?',
                actorId,
            );
        });
    }

    readOfflineSnapshot(actorId: number): Promise<FuelOfflineSnapshot | null> {
        return this.ordered(async () => {
            const db = await this.open();
            const row = await db.getFirstAsync<{ cache_json: string }>(
                'SELECT cache_json FROM fuel_offline_cache WHERE actor_id = ?',
                actorId,
            );

            if (!row) {
                return null;
            }

            const value: unknown = JSON.parse(row.cache_json);

            if (
                !value ||
                typeof value !== 'object' ||
                !('requests' in value) ||
                !Array.isArray(value.requests)
            ) {
                throw new Error('The saved fuel records could not be read.');
            }

            const snapshot = value as FuelOfflineSnapshot;

            return {
                options: snapshot.options ?? null,
                requests: snapshot.requests,
                nextPage: snapshot.nextPage ?? null,
                syncedAt:
                    typeof snapshot.syncedAt === 'string'
                        ? snapshot.syncedAt
                        : null,
            };
        });
    }

    writeOfflineSnapshot(
        actorId: number,
        snapshot: FuelOfflineSnapshot,
    ): Promise<void> {
        return this.ordered(async () => {
            const db = await this.open();
            await db.runAsync(
                'INSERT INTO fuel_offline_cache (actor_id, cache_json) VALUES (?, ?) ON CONFLICT(actor_id) DO UPDATE SET cache_json = excluded.cache_json',
                actorId,
                JSON.stringify({
                    ...snapshot,
                    syncedAt: snapshot.syncedAt ?? null,
                }),
            );
        });
    }

    saveFuelLogDraft(
        actorId: number,
        requestId: number,
        draft: FuelLogDraft,
    ): Promise<void> {
        return this.ordered(async () => {
            const db = await this.open();
            await db.runAsync(
                'INSERT INTO fuel_log_drafts (actor_id, request_id, draft_json) VALUES (?, ?, ?) ON CONFLICT(actor_id, request_id) DO UPDATE SET draft_json = excluded.draft_json',
                actorId,
                requestId,
                JSON.stringify({
                    ...draft,
                    savedAt: draft.savedAt ?? new Date().toISOString(),
                }),
            );
        });
    }

    loadFuelLogDraft(
        actorId: number,
        requestId: number,
    ): Promise<FuelLogDraft | null> {
        return this.ordered(async () => {
            const db = await this.open();
            const row = await db.getFirstAsync<{ draft_json: string }>(
                'SELECT draft_json FROM fuel_log_drafts WHERE actor_id = ? AND request_id = ?',
                actorId,
                requestId,
            );

            if (!row) {
                return null;
            }

            const value: unknown = JSON.parse(row.draft_json);

            if (
                !value ||
                typeof value !== 'object' ||
                !('quantity' in value) ||
                typeof value.quantity !== 'string'
            ) {
                throw new Error('The saved fuel log draft could not be read.');
            }

            return value as FuelLogDraft;
        });
    }

    clearFuelLogDraft(actorId: number, requestId: number): Promise<void> {
        return this.ordered(async () => {
            const db = await this.open();
            await db.runAsync(
                'DELETE FROM fuel_log_drafts WHERE actor_id = ? AND request_id = ?',
                actorId,
                requestId,
            );
        });
    }
}

export const fuelDraftStore = new SqliteFuelDraftStore();

export const saveFuelLogDraft = (
    actorId: number,
    requestId: number,
    draft: FuelLogDraft,
): Promise<void> => fuelDraftStore.saveFuelLogDraft(actorId, requestId, draft);

export const loadFuelLogDraft = (
    actorId: number,
    requestId: number,
): Promise<FuelLogDraft | null> =>
    fuelDraftStore.loadFuelLogDraft(actorId, requestId);

export const clearFuelLogDraft = (
    actorId: number,
    requestId: number,
): Promise<void> => fuelDraftStore.clearFuelLogDraft(actorId, requestId);
