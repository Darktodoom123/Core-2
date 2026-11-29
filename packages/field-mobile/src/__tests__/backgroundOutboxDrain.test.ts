import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createBackgroundOutboxDrain } from '../native/backgroundOutboxDrain';
import type { FieldApiClient } from '../services/apiClient';
import type { OutboxProcessResult } from '../services/commandOutbox';

const done: OutboxProcessResult = {
    completed: 2,
    conflicts: 0,
    failed: 0,
    deferred: 0,
    requiresAuthentication: false,
};

function setup(
    overrides: Partial<Parameters<typeof createBackgroundOutboxDrain>[0]> = {},
) {
    const clients: string[] = [];
    let processed = 0;
    let clock = 1_000_000;
    const drain = createBackgroundOutboxDrain({
        getToken: async () => 'token-a',
        isOnline: async () => true,
        createClient: (token) => {
            clients.push(token);

            return {} as FieldApiClient;
        },
        outbox: {
            processQueue: async () => {
                processed += 1;

                return done;
            },
        },
        now: () => clock,
        minIntervalMs: 60_000,
        ...overrides,
    });

    return {
        drain,
        clients,
        processed: () => processed,
        advance: (milliseconds: number) => {
            clock += milliseconds;
        },
    };
}

describe('Background outbox drain', () => {
    test('sends the queue with the stored sign-in when online', async () => {
        const { drain, clients, processed } = setup();

        const outcome = await drain();

        assert.deepEqual(outcome, { status: 'ran', result: done });
        assert.deepEqual(clients, ['token-a']);
        assert.equal(processed(), 1);
    });

    test('does nothing while offline, and does not use up the interval', async () => {
        let online = false;
        const { drain, processed } = setup({ isOnline: async () => online });

        assert.deepEqual(await drain(), {
            status: 'skipped',
            reason: 'offline',
        });
        assert.equal(processed(), 0);

        online = true;

        assert.equal((await drain()).status, 'ran');
        assert.equal(processed(), 1);
    });

    test('does nothing when no one is signed in', async () => {
        const { drain, processed } = setup({ getToken: async () => null });

        assert.deepEqual(await drain(), {
            status: 'skipped',
            reason: 'no_token',
        });
        assert.equal(processed(), 0);
    });

    test('runs at most once per interval', async () => {
        const { drain, processed, advance } = setup();

        await drain();
        advance(59_000);

        assert.deepEqual(await drain(), {
            status: 'skipped',
            reason: 'throttled',
        });

        advance(2_000);

        assert.equal((await drain()).status, 'ran');
        assert.equal(processed(), 2);
    });

    test('overlapping calls share one run', async () => {
        let release: () => void = () => undefined;
        const gate = new Promise<void>((resolve) => {
            release = resolve;
        });
        const { drain } = setup({
            outbox: {
                processQueue: async () => {
                    await gate;

                    return done;
                },
            },
        });

        const first = drain();
        const second = await drain();
        release();

        assert.deepEqual(second, { status: 'skipped', reason: 'busy' });
        assert.equal((await first).status, 'ran');
    });

    test('reports a sign-in problem without signing out or throwing', async () => {
        const blocked = { ...done, failed: 1, requiresAuthentication: true };
        const { drain } = setup({
            outbox: { processQueue: async () => blocked },
        });

        assert.deepEqual(await drain(), { status: 'ran', result: blocked });
    });

    test('returns a failure instead of throwing', async () => {
        const failure = new Error('storage unavailable');
        const { drain } = setup({
            outbox: {
                processQueue: async () => {
                    throw failure;
                },
            },
        });

        assert.deepEqual(await drain(), { status: 'failed', error: failure });
    });
});
