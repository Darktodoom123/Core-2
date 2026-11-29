import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { describe, test } from 'node:test';
import type { FieldApiClient } from '../services/apiClient';
import { CommandOutboxManager } from '../services/commandOutbox';
import {
    canonicalJson,
    MemoryOutboxRepository,
    SqliteOutboxRepository,
} from '../storage/outboxRepository';
import type {
    OutboxDatabase,
    OutboxRepository,
    PayloadHasher,
} from '../storage/outboxRepository';
import type { OutboxCommand } from '../types/index';

type SqlValue = string | number | null;

class NodeSqliteDatabase implements OutboxDatabase {
    constructor(public readonly database: DatabaseSync) {}

    public async execAsync(source: string): Promise<void> {
        this.database.exec(source);
    }

    public async runAsync(
        source: string,
        params: SqlValue[],
    ): Promise<unknown> {
        return this.database.prepare(source).run(...params);
    }

    public async getAllAsync<T>(
        source: string,
        params: SqlValue[],
    ): Promise<T[]> {
        return this.database.prepare(source).all(...params) as T[];
    }
}

const testHasher: PayloadHasher = {
    hash: async (envelope) => canonicalJson(envelope),
};

function commandFixture(overrides: Partial<OutboxCommand> = {}): OutboxCommand {
    return {
        id: '3d90db3a-ca3c-4a9f-b36a-138d24d48d58',
        actorId: 17,
        type: 'transition_status',
        jobId: 88,
        assignmentId: null,
        payload: { status: 'arrived' },
        payloadHash: 'safe-payload-hash',
        expectedVersion: 3,
        state: 'queued',
        attempts: 0,
        error: null,
        createdAt: '2026-08-01T00:00:00.000Z',
        updatedAt: '2026-08-01T00:00:00.000Z',
        lastAttemptAt: null,
        nextAttemptAt: null,
        completedAt: null,
        ...overrides,
    };
}

const claimedAt = '2026-08-01T00:05:00.000Z';

async function repositories(): Promise<Array<[string, OutboxRepository]>> {
    return [
        ['memory', new MemoryOutboxRepository()],
        [
            'sqlite',
            new SqliteOutboxRepository(async () => {
                return new NodeSqliteDatabase(new DatabaseSync(':memory:'));
            }),
        ],
    ];
}

describe('Outbox repository claim', () => {
    test('only one caller can claim a queued command', async () => {
        for (const [name, repository] of await repositories()) {
            await repository.initialize();
            await repository.save(commandFixture());

            const first = await repository.claimForSending(
                17,
                commandFixture().id,
                claimedAt,
            );
            const second = await repository.claimForSending(
                17,
                commandFixture().id,
                claimedAt,
            );
            const [stored] = await repository.listForActor(17);

            assert.equal(first, true, `${name}: first claim wins`);
            assert.equal(second, false, `${name}: second claim loses`);
            assert.equal(stored.state, 'syncing', name);
            assert.equal(stored.updatedAt, claimedAt, name);
        }
    });

    test('refuses commands that are not queued, missing, or another actor', async () => {
        for (const [name, repository] of await repositories()) {
            await repository.initialize();
            await repository.save(commandFixture({ state: 'completed' }));

            assert.equal(
                await repository.claimForSending(
                    17,
                    commandFixture().id,
                    claimedAt,
                ),
                false,
                `${name}: completed`,
            );

            await repository.save(commandFixture({ state: 'queued' }));

            assert.equal(
                await repository.claimForSending(
                    99,
                    commandFixture().id,
                    claimedAt,
                ),
                false,
                `${name}: other actor`,
            );
            assert.equal(
                await repository.claimForSending(
                    17,
                    'no-such-command',
                    claimedAt,
                ),
                false,
                `${name}: missing`,
            );
        }
    });
});

function delay(milliseconds: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function countingClient(): { client: FieldApiClient; calls: () => number } {
    let calls = 0;
    const client = {
        transitionStatus: async () => {
            calls += 1;
            await delay(20);

            return {};
        },
    } as unknown as FieldApiClient;

    return { client, calls: () => calls };
}

async function twoProcesses(): Promise<{
    ui: CommandOutboxManager;
    background: CommandOutboxManager;
}> {
    const repository = new MemoryOutboxRepository();
    const ui = new CommandOutboxManager({ repository, hasher: testHasher });
    const background = new CommandOutboxManager({
        repository,
        hasher: testHasher,
    });
    await ui.activateActor(7);
    await background.activateActor(7);

    return { ui, background };
}

describe('Two outbox instances on one store', () => {
    test('a command saved by one instance is sent by the other', async () => {
        const { ui, background } = await twoProcesses();
        const command = await ui.enqueueTransitionStatus(10, 'arrived', 1);
        const { client, calls } = countingClient();

        const result = await background.processQueue(client);

        assert.equal(calls(), 1);
        assert.equal(result.completed, 1);
        assert.equal(background.getCommand(command.id)?.state, 'completed');
    });

    test('a command is sent once when both instances process at the same time', async () => {
        const { ui, background } = await twoProcesses();
        const command = await ui.enqueueTransitionStatus(10, 'arrived', 1);
        const { client, calls } = countingClient();

        const [uiResult, backgroundResult] = await Promise.all([
            ui.processQueue(client),
            background.processQueue(client),
        ]);

        assert.equal(calls(), 1);
        assert.equal(uiResult.completed + backgroundResult.completed, 1);

        await ui.refreshFromStore();

        assert.equal(ui.getCommand(command.id)?.state, 'completed');
    });

    test('a command discarded by one instance is not sent by the other', async () => {
        const { ui, background } = await twoProcesses();
        const command = await ui.enqueueTransitionStatus(10, 'arrived', 1);
        await background.refreshFromStore();
        await ui.discardCommand(command.id);
        const { client, calls } = countingClient();

        await background.processQueue(client);

        assert.equal(calls(), 0);
        assert.equal(background.getCommand(command.id), undefined);
    });
});
