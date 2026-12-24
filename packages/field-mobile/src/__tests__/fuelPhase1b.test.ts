import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { describe, test } from 'node:test';
import { fuelSections } from '../components/fuel/fuel-sections';
import { FieldApiClient } from '../services/apiClient';
import {
    CommandOutboxManager,
    OutboxCommandError,
} from '../services/commandOutbox';
import { durableAttachmentStorage } from '../services/durableAttachmentStorage';
import { SqliteFuelDraftStore } from '../storage/fuelDraftStore';
import type {
    FuelDraftDatabase,
    FuelLogDraft,
} from '../storage/fuelDraftStore';
import {
    canonicalJson,
    MemoryOutboxRepository,
} from '../storage/outboxRepository';
import type { MobileFuelRequest } from '../types/fuel';
import { fuelStatusLabels } from '../types/fuel';

type SqlValue = string | number | null;

class NodeFuelSqliteDatabase implements FuelDraftDatabase {
    constructor(public readonly database: DatabaseSync) {}

    public async execAsync(source: string): Promise<void> {
        this.database.exec(source);
    }

    public async getFirstAsync<T>(
        source: string,
        ...params: SqlValue[]
    ): Promise<T | null> {
        const row = this.database.prepare(source).get(...params);

        return (row as T | undefined) ?? null;
    }

    public async runAsync(
        source: string,
        ...params: SqlValue[]
    ): Promise<unknown> {
        return this.database.prepare(source).run(...params);
    }
}

function makeRequest(
    id: number,
    status: MobileFuelRequest['status'],
    overrides: Partial<MobileFuelRequest> = {},
): MobileFuelRequest {
    return {
        id,
        reference: `FUEL-${id}`,
        client_request_id: null,
        quantity_litres: '100.00',
        fuel_type: 'diesel',
        purpose: 'Shift fuel',
        status,
        decision_reason: null,
        operational_asset_id: 2,
        dispatch_job_id: null,
        asset: {
            id: 2,
            code: 'CRN-2',
            name: 'Crane',
            meter_type: 'engine_hours',
        },
        job: null,
        logs: [],
        can_record: status === 'verified',
        created_at: '2026-12-01T00:00:00Z',
        ...overrides,
    };
}

describe('Phase 1B-Mobile Fuel Storage, Sections, API & Outbox', () => {
    test('SqliteFuelDraftStore persists fuel_log_drafts keyed by (actor_id, request_id) and clears cleanly', async () => {
        const db = new NodeFuelSqliteDatabase(new DatabaseSync(':memory:'));
        const store = new SqliteFuelDraftStore(async () => db);

        const draftA: FuelLogDraft = {
            quantity: '82.5',
            meter: '1420.5',
            cost: '4950',
            station: 'Petron C-5 Diego Silang / Taguig',
            receiptNumber: 'CS-2026-88',
            remarks: 'Full tank',
            noReceiptReason: null,
            noReceiptNote: '',
            receipt: {
                uri: 'file:///tmp/slip.jpg',
                fileName: 'slip.jpg',
                fileSize: 12000,
            },
        };
        const draftB: FuelLogDraft = {
            quantity: '40',
            meter: '510',
            cost: '',
            station: 'Taguig Yard Bowser #1',
            receiptNumber: 'BWS-09',
            remarks: '',
            noReceiptReason: 'on_site_bowser',
            noReceiptNote: '',
            receipt: null,
        };

        await store.saveFuelLogDraft(7, 101, draftA);
        await store.saveFuelLogDraft(7, 102, draftB);
        await store.saveFuelLogDraft(8, 101, { ...draftA, quantity: '99' });

        const loadedA = await store.loadFuelLogDraft(7, 101);
        assert.equal(loadedA?.quantity, '82.5');
        assert.equal(loadedA?.receiptNumber, 'CS-2026-88');
        assert.equal(loadedA?.receipt?.uri, 'file:///tmp/slip.jpg');
        assert.equal(typeof loadedA?.savedAt, 'string');

        // Overwrite existing draft via ON CONFLICT(actor_id, request_id)
        await store.saveFuelLogDraft(7, 101, { ...draftA, quantity: '85' });
        assert.equal((await store.loadFuelLogDraft(7, 101))?.quantity, '85');

        // Actor and request isolation preserved
        assert.equal((await store.loadFuelLogDraft(7, 102))?.quantity, '40');
        assert.equal((await store.loadFuelLogDraft(8, 101))?.quantity, '99');

        // Clear only target (actor_id, request_id)
        await store.clearFuelLogDraft(7, 101);
        assert.equal(await store.loadFuelLogDraft(7, 101), null);
        assert.equal((await store.loadFuelLogDraft(7, 102))?.quantity, '40');
        assert.equal((await store.loadFuelLogDraft(8, 101))?.quantity, '99');
    });

    test('SqliteFuelDraftStore saves and restores syncedAt in fuel_offline_cache', async () => {
        const db = new NodeFuelSqliteDatabase(new DatabaseSync(':memory:'));
        const store = new SqliteFuelDraftStore(async () => db);

        const syncedAt = '2026-12-01T09:15:00.000Z';
        await store.writeOfflineSnapshot(5, {
            options: null,
            requests: [
                makeRequest(11, 'verified', { po_number: 'FPO-2026-0011' }),
            ],
            nextPage: null,
            syncedAt,
        });

        const snapshot = await store.readOfflineSnapshot(5);
        assert.equal(snapshot?.syncedAt, syncedAt);
        assert.equal(snapshot?.requests[0]?.po_number, 'FPO-2026-0011');
    });

    test('fuelSections routes cancelled requests into Finished alongside logged, rejected, and withdrawn', () => {
        assert.equal(fuelStatusLabels.cancelled, 'Cancelled');

        const sections = fuelSections('requests', [
            makeRequest(1, 'verified'),
            makeRequest(2, 'submitted'),
            makeRequest(3, 'logged'),
            makeRequest(4, 'rejected'),
            makeRequest(5, 'withdrawn'),
            makeRequest(6, 'cancelled'),
        ]);

        assert.deepEqual(
            sections.map((section) => ({
                title: section.title,
                ids: section.requests.map((r) => r.id),
            })),
            [
                { title: 'Ready to refuel', ids: [1] },
                { title: 'In progress', ids: [2] },
                { title: 'Finished', ids: [3, 4, 5, 6] },
            ],
        );
    });

    test('FieldApiClient.recordFuel includes dispensed_at in multipart form data when provided', async () => {
        let capturedBody: FormData | undefined;
        const client = new FieldApiClient({
            baseUrl: 'https://field.example.test',
            getToken: () => 'token-123',
            fetchFn: async (_url, init) => {
                capturedBody = init?.body as FormData;

                return new Response(
                    JSON.stringify({ data: makeRequest(42, 'logged') }),
                    {
                        status: 201,
                        headers: { 'Content-Type': 'application/json' },
                    },
                );
            },
        });

        const dispensedAt = '2026-12-01T10:30:00.000Z';
        await client.recordFuel(
            42,
            {
                quantity_litres: 75,
                odometer_km: 12000,
                dispensed_at: dispensedAt,
                fuel_station: 'Petron C-5 Diego Silang / Taguig',
            },
            undefined,
            'e4444444-4444-4444-8444-444444444444',
        );

        assert.ok(capturedBody instanceof FormData);
        assert.equal(capturedBody.get('dispensed_at'), dispensedAt);
        assert.equal(capturedBody.get('quantity_litres'), '75');
        assert.equal(
            capturedBody.get('fuel_station'),
            'Petron C-5 Diego Silang / Taguig',
        );
    });

    test('CommandOutboxManager.correctCommandAttachment updates payload.receipt.uri for record_fuel_log', async () => {
        const repository = new MemoryOutboxRepository();
        const outbox = new CommandOutboxManager({
            repository,
            hasher: { hash: async (envelope) => canonicalJson(envelope) },
        });
        await outbox.activateActor(12);

        const oldUri =
            'file:///data/user/0/com.core2.fieldmobile/files/attachments/actor_12/old-receipt.jpg';
        const newUri =
            'file:///data/user/0/com.core2.fieldmobile/files/attachments/actor_12/new-receipt.jpg';

        const queued = await outbox.enqueueRecordFuelLog({
            fuel_request_id: 55,
            details: {
                quantity_litres: 90,
                dispensed_at: '2026-12-01T11:00:00.000Z',
            },
            receipt: {
                uri: oldUri,
                name: 'old-receipt.jpg',
                type: 'image/jpeg',
            },
        });

        const replacement = await outbox.correctCommandAttachment(
            queued.id,
            oldUri,
            newUri,
        );

        assert.notEqual(replacement.id, queued.id);
        assert.equal(replacement.type, 'record_fuel_log');
        assert.equal(replacement.payload.fuel_request_id, 55);
        assert.equal(
            (replacement.payload.receipt as { uri: string }).uri,
            newUri,
        );
        assert.deepEqual(replacement.payload.details, {
            quantity_litres: 90,
            dispensed_at: '2026-12-01T11:00:00.000Z',
        });
    });

    test('enqueueRecordFuelLog supersedes failed, conflict, unresolved, and expired logs and cleans orphaned receipts', async () => {
        const actionableStates = [
            'failed',
            'conflict',
            'unresolved',
            'expired',
        ] as const;

        for (const state of actionableStates) {
            const repository = new MemoryOutboxRepository();
            const outbox = new CommandOutboxManager({
                repository,
                hasher: { hash: async (envelope) => canonicalJson(envelope) },
            });
            await outbox.activateActor(14);

            const oldReceipt =
                await durableAttachmentStorage.saveAttachmentDurably(
                    {
                        base64: 'b2xkLXJlY2VpcHQ=',
                        fileName: `old-${state}.jpg`,
                    },
                    14,
                );
            const newReceipt =
                await durableAttachmentStorage.saveAttachmentDurably(
                    {
                        base64: 'bmV3LXJlY2VpcHQ=',
                        fileName: `new-${state}.jpg`,
                    },
                    14,
                );

            const unrelated = await outbox.enqueueRecordFuelLog({
                fuel_request_id: 999,
                details: {
                    quantity_litres: 20,
                    no_receipt_reason: 'on_site_bowser',
                },
            });

            const initial = await outbox.enqueueRecordFuelLog({
                fuel_request_id: 77,
                details: { quantity_litres: 50, hour_meter: 100 },
                receipt: {
                    uri: oldReceipt.uri,
                    name: oldReceipt.fileName,
                    type: 'image/jpeg',
                },
            });

            initial.state = state;
            initial.error = {
                code: state === 'conflict' ? 'CONFLICT' : 'VALIDATION_FAILED',
                message: `Stuck in ${state}`,
                retryable: false,
            };
            await repository.save(initial);

            let notifications = 0;
            const unsubscribe = outbox.subscribe(() => {
                notifications += 1;
            });
            notifications = 0;

            const corrected = await outbox.enqueueRecordFuelLog({
                fuel_request_id: 77,
                details: { quantity_litres: 52, hour_meter: 105 },
                receipt: {
                    uri: newReceipt.uri,
                    name: newReceipt.fileName,
                    type: 'image/jpeg',
                },
            });
            unsubscribe();

            assert.notEqual(corrected.id, initial.id);
            assert.equal(corrected.state, 'queued');
            assert.equal(corrected.attempts, 0);
            assert.equal(outbox.getCommand(initial.id), undefined);
            assert.equal(outbox.getCommand(unrelated.id)?.state, 'queued');
            assert.equal(notifications, 1);
            assert.equal(
                await durableAttachmentStorage.attachmentExists(oldReceipt.uri),
                false,
                `orphaned receipt should be deleted when superseding ${state}`,
            );
            assert.equal(
                await durableAttachmentStorage.attachmentExists(newReceipt.uri),
                true,
                `replacement receipt should be retained when superseding ${state}`,
            );

            const persisted = await repository.listForActor(14);
            assert.equal(
                persisted.some((cmd) => cmd.id === initial.id),
                false,
            );
            assert.equal(
                persisted.some((cmd) => cmd.id === corrected.id),
                true,
            );
        }
    });

    test('enqueueRecordFuelLog re-enqueues identical payload when previous log is failed and preserves shared receipt', async () => {
        const repository = new MemoryOutboxRepository();
        const outbox = new CommandOutboxManager({
            repository,
            hasher: { hash: async (envelope) => canonicalJson(envelope) },
        });
        await outbox.activateActor(15);

        const sharedReceipt =
            await durableAttachmentStorage.saveAttachmentDurably(
                {
                    base64: 'c2hhcmVkLXJlY2VpcHQ=',
                    fileName: 'shared.jpg',
                },
                15,
            );
        const payload = {
            fuel_request_id: 88,
            details: { quantity_litres: 60, hour_meter: 300 },
            receipt: {
                uri: sharedReceipt.uri,
                name: sharedReceipt.fileName,
                type: 'image/jpeg',
            },
        };

        const failed = await outbox.enqueueRecordFuelLog(payload);
        failed.state = 'failed';
        failed.attempts = 1;
        failed.error = {
            code: 'VALIDATION_FAILED',
            message: 'Temporary issue',
            retryable: false,
        };
        await repository.save(failed);

        const retried = await outbox.enqueueRecordFuelLog(payload);

        assert.notEqual(retried.id, failed.id);
        assert.equal(retried.state, 'queued');
        assert.equal(retried.attempts, 0);
        assert.equal(outbox.getCommand(failed.id), undefined);
        assert.equal(
            await durableAttachmentStorage.attachmentExists(sharedReceipt.uri),
            true,
        );
    });

    test('enqueueRecordFuelLog preserves idempotency for active queued/syncing logs and throws OutboxCommandError on differing details', async () => {
        for (const activeState of ['queued', 'syncing'] as const) {
            const repository = new MemoryOutboxRepository();
            const outbox = new CommandOutboxManager({
                repository,
                hasher: { hash: async (envelope) => canonicalJson(envelope) },
            });
            await outbox.activateActor(16);

            const payload = {
                fuel_request_id: 91,
                details: {
                    quantity_litres: 45,
                    no_receipt_reason: 'on_site_bowser' as const,
                },
            };

            const active = await outbox.enqueueRecordFuelLog(payload);
            active.state = activeState;
            await repository.save(active);

            const same = await outbox.enqueueRecordFuelLog(payload);
            assert.equal(same.id, active.id);

            await assert.rejects(
                () =>
                    outbox.enqueueRecordFuelLog({
                        fuel_request_id: 91,
                        details: {
                            quantity_litres: 46,
                            no_receipt_reason: 'on_site_bowser',
                        },
                    }),
                (error: unknown) => {
                    assert.ok(error instanceof OutboxCommandError);
                    assert.equal(
                        error.message,
                        'A fuel log is already queued for this request. Sync or resolve it before changing the details.',
                    );

                    return true;
                },
            );
        }
    });
});
