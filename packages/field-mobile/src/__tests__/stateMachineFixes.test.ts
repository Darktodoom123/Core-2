import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
    authMachineReducer,
    initialAuthMachineState,
    projectAuthMachineState,
} from '../auth/authMachine';
import { FieldApiClient } from '../services/apiClient';
import { CommandOutboxManager } from '../services/commandOutbox';
import { LocationSharingService } from '../services/locationService';
import { isCommandRetryable } from '../services/outboxProjection';
import { reconcileUnitLink } from '../services/unitLinkSync';
import {
    MemoryOutboxRepository,
    ResilientOutboxRepository,
} from '../storage/outboxRepository';
import type {
    OutboxRepository,
    PayloadHasher,
} from '../storage/outboxRepository';
import type { DispatchJob, OutboxCommand, User } from '../types/index';

const testHasher: PayloadHasher = {
    hash: async (envelope) => `hash-${JSON.stringify(envelope).length}`,
};

const sampleUser: User = {
    id: 42,
    name: 'Field Op',
    username: 'fieldop',
    email: 'field@example.com',
    role: 'operator',
    is_active: true,
};

const sampleJob: DispatchJob = {
    id: 100,
    reference: 'DSP-100',
    title: 'Site Haul',
    client: 'Acme Corp',
    site: 'North Site',
    status: { value: 'accepted', label: 'Accepted' },
    priority: { value: 'routine', label: 'Routine' },
    version: 1,
    capabilities: {
        can_respond: false,
        can_update_status: true,
        can_share_location: true,
    },
};

describe('Field-mobile state machine fixes', () => {
    test('authMachineReducer enforces valid transitions and syncs refreshed tokens', () => {
        let state = authMachineReducer(initialAuthMachineState, {
            type: 'START_BOOTSTRAP',
            token: null,
        });
        assert.equal(state.phase, 'bootstrapping');

        state = authMachineReducer(state, {
            type: 'AUTHENTICATED',
            user: sampleUser,
            token: 'tok-1',
            isOffline: false,
        });
        assert.equal(state.phase, 'authenticated');

        state = authMachineReducer(state, {
            type: 'TOKEN_REFRESHED',
            token: 'tok-2',
        });
        const projected = projectAuthMachineState(state);
        assert.equal(projected.status, 'authenticated');
        assert.equal(projected.token, 'tok-2');
        assert.equal(projected.user?.id, 42);

        const challenged = authMachineReducer(state, {
            type: 'CHALLENGE_STARTED',
            challengeData: {
                requires_verification: true,
                challenge_id: 'ch-1',
                email_obfuscated: 'f***@example.com',
                expires_in_seconds: 300,
                cooldown_seconds: 60,
            },
        });
        assert.equal(challenged.phase, 'challenging');

        const resent = authMachineReducer(challenged, {
            type: 'CHALLENGE_RESENT',
            challenge_id: 'ch-2',
            expires_in_seconds: 300,
            cooldown_seconds: 90,
        });
        assert.equal(
            projectAuthMachineState(resent).challengeData?.cooldown_seconds,
            90,
        );

        const cancelled = authMachineReducer(resent, {
            type: 'CHALLENGE_CANCELLED',
        });
        assert.equal(cancelled.phase, 'unauthenticated');
        assert.equal(projectAuthMachineState(cancelled).isChallenging, false);
    });

    test('ResilientOutboxRepository recovers back to primary on initialize after transient failure', async () => {
        let failPrimary = true;
        const primary = new MemoryOutboxRepository();
        const guardedPrimary: OutboxRepository = {
            initialize: async () => {
                if (failPrimary) {
                    throw new Error('SQLite busy');
                }

                return primary.initialize();
            },
            listForActor: (actorId) => primary.listForActor(actorId),
            save: (cmd) => primary.save(cmd),
            remove: (actorId, id) => primary.remove(actorId, id),
            clearActor: (actorId) => primary.clearActor(actorId),
            clearCompletedBefore: (actorId, before) =>
                primary.clearCompletedBefore(actorId, before),
            recoverInterrupted: (actorId, at) =>
                primary.recoverInterrupted(actorId, at),
            claimForSending: (actorId, id, at) =>
                primary.claimForSending(actorId, id, at),
        };

        const resilient = new ResilientOutboxRepository(guardedPrimary);
        await resilient.initialize();
        assert.equal(resilient.isUsingFallback(), true);

        failPrimary = false;
        await resilient.initialize();
        assert.equal(resilient.isUsingFallback(), false);
    });

    test('retryCommand routes through claimForSending and skips when another instance owns the lock', async () => {
        const repo = new MemoryOutboxRepository();
        let claimAllowed = false;
        const wrappedRepo: OutboxRepository = {
            initialize: () => repo.initialize(),
            listForActor: (actorId) => repo.listForActor(actorId),
            save: (cmd) => repo.save(cmd),
            remove: (actorId, id) => repo.remove(actorId, id),
            clearActor: (actorId) => repo.clearActor(actorId),
            clearCompletedBefore: (actorId, before) =>
                repo.clearCompletedBefore(actorId, before),
            recoverInterrupted: (actorId, at) =>
                repo.recoverInterrupted(actorId, at),
            claimForSending: async (actorId, id, at) => {
                if (!claimAllowed) {
                    return false;
                }

                return repo.claimForSending(actorId, id, at);
            },
        };

        const manager = new CommandOutboxManager({
            repository: wrappedRepo,
            hasher: testHasher,
        });
        await manager.activateActor(sampleUser.id);
        const cmd = await manager.enqueueReportDelay(
            {
                dispatch_job_id: 100,
                reason: 'Traffic',
                context: 'transit',
                reported_at: new Date().toISOString(),
            },
            1,
        );
        cmd.state = 'failed';
        cmd.error = { message: 'Network', retryable: true };
        await repo.save(cmd);

        let fetchCalls = 0;
        const apiClient = new FieldApiClient({
            baseUrl: 'https://example.test',
            getToken: () => 'tok',
            fetchFn: async () => {
                fetchCalls++;

                return new Response('{}', { status: 200 });
            },
        });

        await manager.retryCommand(cmd.id, apiClient);
        assert.equal(fetchCalls, 0);

        claimAllowed = true;
        await manager.retryCommand(cmd.id, apiClient);
        assert.equal(fetchCalls, 1);
    });

    test('isCommandRetryable blocks AUTH_BLOCKED consistently', () => {
        const cmd: OutboxCommand = {
            id: 'cmd-auth-blocked',
            actorId: 42,
            type: 'report_delay',
            priority: 'ordinary',
            payload: {},
            payloadHash: 'hash',
            state: 'failed',
            attempts: 1,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            nextAttemptAt: null,
            error: {
                message: 'Session expired',
                code: 'AUTH_BLOCKED',
                retryable: true,
            },
        };
        assert.equal(
            isCommandRetryable(cmd, { allowAuthRequired: true }),
            false,
        );
        assert.equal(
            isCommandRetryable(cmd, { allowAuthRequired: false }),
            false,
        );
    });

    test('LocationSharingService.startAutoTracking skips overlapping captures while inFlight', async (t) => {
        t.mock.timers.enable({ apis: ['setInterval'] });
        const outbox = new CommandOutboxManager({
            repository: new MemoryOutboxRepository(),
            hasher: testHasher,
        });
        await outbox.activateActor(sampleUser.id);
        const service = new LocationSharingService(outbox);

        let captures = 0;
        let resolveCapture:
            ((v: { latitude: number; longitude: number }) => void) | null =
            null;
        const capture = () => {
            captures++;

            return new Promise<{ latitude: number; longitude: number }>(
                (resolve) => {
                    resolveCapture = resolve;
                },
            );
        };

        try {
            service.startAutoTracking(sampleUser, sampleJob, capture);
            assert.equal(captures, 1);

            t.mock.timers.tick(15_000);
            assert.equal(captures, 1);

            resolveCapture!({ latitude: 14.5, longitude: 121.0 });
            await new Promise<void>((resolve) => setImmediate(resolve));

            t.mock.timers.tick(15_000);
            assert.equal(captures, 2);
        } finally {
            service.stopAutoTracking();
        }
    });

    test('reconcileUnitLink preserves localOnly link when server returns null', () => {
        const result = reconcileUnitLink(
            {
                link: {
                    assetCode: 'TRUCK-9',
                    linkedAt: '2026-11-17T00:00:00.000Z',
                },
                changedAt: 1000,
                localOnly: true,
            },
            {
                link: null,
                fetchedAt: 2000,
            },
            [],
        );
        assert.equal(result?.assetCode, 'TRUCK-9');
    });
});
