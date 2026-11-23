import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { FieldApiClient } from '../services/apiClient';
import { CommandOutboxManager } from '../services/commandOutbox';
import {
    canTransitionOutboxState,
    InvalidOutboxTransitionError,
    OUTBOX_TRANSITIONS,
    transitionOutboxState,
} from '../services/outboxStateMachine';
import {
    canonicalJson,
    MemoryOutboxRepository,
} from '../storage/outboxRepository';
import type { OutboxCommand, OutboxCommandState } from '../types/index';

const ALL_STATES = Object.keys(OUTBOX_TRANSITIONS) as OutboxCommandState[];

function storedCommand(overrides: Partial<OutboxCommand>): OutboxCommand {
    return {
        id: 'cmd-1',
        actorId: 5,
        type: 'activate_sos',
        jobId: null,
        assignmentId: null,
        payload: {},
        payloadHash: 'hash',
        expectedVersion: null,
        state: 'queued',
        attempts: 0,
        error: null,
        createdAt: '2026-11-17T00:00:00.000Z',
        updatedAt: '2026-11-17T00:00:00.000Z',
        lastAttemptAt: null,
        nextAttemptAt: null,
        completedAt: null,
        ...overrides,
    };
}

describe('outbox state machine', () => {
    test('completed and expired are final', () => {
        assert.deepEqual(OUTBOX_TRANSITIONS.completed, []);
        assert.deepEqual(OUTBOX_TRANSITIONS.expired, []);
    });

    test('every state can be reached from queued', () => {
        const reached = new Set<OutboxCommandState>(['queued']);
        const pending: OutboxCommandState[] = ['queued'];

        while (pending.length > 0) {
            const from = pending.pop() as OutboxCommandState;

            for (const to of OUTBOX_TRANSITIONS[from]) {
                if (!reached.has(to)) {
                    reached.add(to);
                    pending.push(to);
                }
            }
        }

        assert.deepEqual([...reached].sort(), [...ALL_STATES].sort());
    });

    test('allows the moves the outbox makes', () => {
        const allowed: [OutboxCommandState, OutboxCommandState][] = [
            ['queued', 'syncing'],
            ['syncing', 'completed'],
            ['syncing', 'queued'],
            ['syncing', 'conflict'],
            ['failed', 'queued'],
            ['unresolved', 'queued'],
            ['conflict', 'syncing'],
            ['queued', 'queued'],
        ];

        for (const [from, to] of allowed) {
            assert.equal(
                canTransitionOutboxState(from, to),
                true,
                `${from} → ${to}`,
            );
        }
    });

    test('refuses moves that skip sending or leave a final state', () => {
        const refused: [OutboxCommandState, OutboxCommandState][] = [
            ['queued', 'completed'],
            ['failed', 'completed'],
            ['conflict', 'completed'],
            ['completed', 'queued'],
            ['completed', 'syncing'],
            ['expired', 'queued'],
            ['expired', 'unresolved'],
            ['failed', 'syncing'],
            ['unresolved', 'syncing'],
        ];

        for (const [from, to] of refused) {
            assert.equal(
                canTransitionOutboxState(from, to),
                false,
                `${from} → ${to}`,
            );
        }
    });

    test('transitionOutboxState throws and leaves the command untouched on a refused move', () => {
        const command = storedCommand({ state: 'completed' });

        assert.throws(
            () => transitionOutboxState(command, 'queued'),
            (error: unknown) =>
                error instanceof InvalidOutboxTransitionError &&
                error.from === 'completed' &&
                error.to === 'queued',
        );
        assert.equal(command.state, 'completed');

        transitionOutboxState(command, 'completed');
        assert.equal(command.state, 'completed');
    });

    test('an expired command cannot be revived by correcting its attachment', async () => {
        const repository = new MemoryOutboxRepository();
        await repository.save(
            storedCommand({
                id: 'expired-sos',
                state: 'expired',
                attempts: 2,
                payload: { attachments: ['https://example.test/old.jpg'] },
            }),
        );
        const outbox = new CommandOutboxManager({
            repository,
            hasher: { hash: async (envelope) => canonicalJson(envelope) },
        });
        await outbox.activateActor(5);

        await assert.rejects(
            outbox.correctCommandAttachment(
                'expired-sos',
                'https://example.test/old.jpg',
                'https://example.test/new.jpg',
            ),
            /expired and can no longer be changed/,
        );
        assert.equal(outbox.getCommand('expired-sos')?.state, 'expired');

        const apiClient = {
            postJson: async () => {
                throw new Error('API should not be called');
            },
        } as unknown as FieldApiClient;
        await outbox.processQueue(apiClient);
        assert.equal(outbox.getCommand('expired-sos')?.state, 'expired');
    });
});
