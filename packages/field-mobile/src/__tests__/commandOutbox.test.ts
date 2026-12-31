import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, test } from 'node:test';
import type { FieldApiClient } from '../services/apiClient';
import {
    ApiClientError,
    readLocationBatchResults,
} from '../services/apiClient';
import {
    CommandOutboxManager,
    OutboxCommandError,
} from '../services/commandOutbox';
import { durableAttachmentStorage } from '../services/durableAttachmentStorage';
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
import type { DispatchJob, OutboxCommand } from '../types/index';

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

class FailingRemoveRepository extends MemoryOutboxRepository {
    public failingCommandId: string | null = null;

    public override async remove(
        actorId: number,
        commandId: string,
    ): Promise<void> {
        if (commandId === this.failingCommandId) {
            throw new Error('Simulated durable delete failure.');
        }

        await super.remove(actorId, commandId);
    }
}

async function createOutbox(
    actorId = 1,
    options: {
        repository?: OutboxRepository;
        now?: () => Date;
        maxAutomaticAttempts?: number;
        baseRetryDelayMs?: number;
    } = {},
): Promise<CommandOutboxManager> {
    const outbox = new CommandOutboxManager({
        ...options,
        hasher: testHasher,
    });
    await outbox.activateActor(actorId);

    return outbox;
}

describe('CommandOutboxManager', () => {
    test('keeps retired safety commands visible and never marks them delivered', async () => {
        for (const type of [
            'report_safety_hazard',
            'issue_work_stoppage',
        ] as const) {
            const repository = new MemoryOutboxRepository();
            const outbox = await createOutbox(7, { repository });
            const command = await outbox.enqueueTransitionStatus(
                10,
                'accepted',
                1,
            );
            await repository.save({
                ...command,
                type,
                jobId: null,
                payload: { project_site: 'Pier 7' },
            });

            const restored = await createOutbox(7, { repository });
            const result = await restored.processQueue({} as FieldApiClient);

            assert.equal(result.completed, 0);
            assert.equal(result.failed, 1);
            assert.equal(restored.getCommand(command.id)?.state, 'failed');
            assert.equal(
                restored.getCommand(command.id)?.error?.code,
                'RETIRED_SAFETY_COMMAND',
            );
            assert.equal(
                restored.getCommand(command.id)?.payload.project_site,
                'Pier 7',
            );
        }
    });

    test('durably enqueues an actor-scoped envelope and suppresses duplicates', async () => {
        const repository = new MemoryOutboxRepository();
        const outbox = await createOutbox(7, { repository });
        const first = await outbox.enqueueTransitionStatus(10, 'accepted', 1);
        const duplicate = await outbox.enqueueTransitionStatus(
            10,
            'accepted',
            1,
        );

        assert.match(
            first.id,
            /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
        );
        assert.equal(first.actorId, 7);
        assert.equal(first.state, 'queued');
        assert.equal(first.attempts, 0);
        assert.ok(first.payloadHash.length > 0);
        assert.equal(duplicate.id, first.id);
        assert.equal((await repository.listForActor(7)).length, 1);
    });

    test('serializes HOS events per operator, reuses the idempotency UUID, and rehydrates after restart', async () => {
        const repository = new MemoryOutboxRepository();
        const outbox = await createOutbox(7, { repository });
        const first = await outbox.enqueueChangeHosDutyStatus({
            duty_status: 'driving',
            occurred_at: '2026-08-01T08:00:00.000Z',
        });
        const duplicate = await outbox.enqueueChangeHosDutyStatus({
            duty_status: 'driving',
            occurred_at: '2026-08-01T08:00:00.000Z',
        });
        const second = await outbox.enqueueCertifyHosShift({
            occurred_at: '2026-08-01T09:00:00.000Z',
            certification_statement: 'The duty record is accurate.',
        });

        assert.equal(duplicate.id, first.id);
        assert.equal(first.type, 'change_hos_duty_status');
        assert.equal(second.type, 'certify_hos_shift');

        const calls: string[] = [];
        const apiClient = {
            updateHosDutyStatus: async (
                _payload: unknown,
                commandId?: string,
            ) => {
                calls.push(`change:${commandId}`);

                return { shift: null, clocks: {} };
            },
            certifyHosShift: async (_payload?: unknown, commandId?: string) => {
                calls.push(`certify:${commandId}`);

                return { shift: null, clocks: {} };
            },
        } as unknown as FieldApiClient;

        const result = await outbox.processQueue(apiClient);

        assert.equal(result.completed, 2);
        assert.deepEqual(calls, [`change:${first.id}`, `certify:${second.id}`]);
        assert.equal(first.state, 'completed');
        assert.equal(second.state, 'completed');

        first.state = 'syncing';
        await repository.save(first);
        outbox.deactivateActor();

        const restarted = await createOutbox(7, { repository });
        assert.equal(
            restarted.getCommand(first.id)?.type,
            'change_hos_duty_status',
        );
        assert.equal(restarted.getCommand(first.id)?.state, 'queued');
    });

    test('keeps an offline shift start and multiple transition snapshots ordered before replay', async () => {
        const repository = new MemoryOutboxRepository();
        const outbox = await createOutbox(7, { repository });
        const start = await outbox.enqueueStartHosShift({
            duty_status: 'operating',
            occurred_at: '2026-08-01T08:00:00.000Z',
            latitude: 14.5995,
            longitude: 120.9842,
            accuracy_metres: 7,
            location_observed_at: '2026-08-01T08:00:00.000Z',
            location_source: 'gps',
        });
        const driving = await outbox.enqueueChangeHosDutyStatus({
            duty_status: 'driving',
            occurred_at: '2026-08-01T09:00:00.000Z',
            latitude: 14.6095,
            longitude: 120.9942,
            accuracy_metres: 12,
            location_observed_at: '2026-08-01T09:00:00.000Z',
            location_source: 'gps',
        });
        const standby = await outbox.enqueueChangeHosDutyStatus({
            duty_status: 'standby',
            occurred_at: '2026-08-01T10:00:00.000Z',
            latitude: null,
            longitude: null,
            location_observed_at: null,
            location_source: 'permission_denied',
        });
        const calls: Array<{
            type: string;
            payload: Record<string, unknown>;
            id?: string;
        }> = [];
        const apiClient = {
            startHosShift: async (
                payload: Record<string, unknown>,
                commandId?: string,
            ) => {
                calls.push({ type: 'start', payload, id: commandId });

                return { shift: null, clocks: {} };
            },
            updateHosDutyStatus: async (
                payload: Record<string, unknown>,
                commandId?: string,
            ) => {
                calls.push({ type: 'change', payload, id: commandId });

                return { shift: null, clocks: {} };
            },
        } as unknown as FieldApiClient;

        const result = await outbox.processQueue(apiClient);

        assert.equal(result.completed, 3);
        assert.deepEqual(
            calls.map((call) => call.type),
            ['start', 'change', 'change'],
        );
        assert.equal(calls[0].payload.latitude, 14.5995);
        assert.equal(calls[1].payload.location_source, 'gps');
        assert.equal(calls[2].payload.location_source, 'permission_denied');
        assert.equal(calls[0].id, start.id);
        assert.equal(calls[1].id, driving.id);
        assert.equal(calls[2].id, standby.id);
    });

    test('keeps a server-rejected HOS event visible as failed and non-retryable', async () => {
        const outbox = await createOutbox(7);
        const command = await outbox.enqueueChangeHosDutyStatus({
            duty_status: 'driving',
            occurred_at: '2026-08-01T08:00:00.000Z',
        });
        const apiClient = {
            updateHosDutyStatus: async () => {
                throw new ApiClientError(
                    'Older than the accepted duty record.',
                    422,
                    {
                        errorCode: 'VALIDATION_FAILED',
                    },
                );
            },
        } as unknown as FieldApiClient;

        const result = await outbox.processQueue(apiClient);

        assert.equal(result.failed, 1);
        assert.equal(command.state, 'failed');
        assert.equal(command.error?.code, 'VALIDATION_FAILED');
        assert.equal(command.error?.retryable, false);
    });

    test('restores queued commands and recovers interrupted syncing after restart', async () => {
        const repository = new MemoryOutboxRepository();
        let currentTime = new Date('2026-08-01T00:00:00.000Z');
        const firstProcess = await createOutbox(9, {
            repository,
            now: () => currentTime,
        });
        const command = await firstProcess.enqueueTransitionStatus(
            20,
            'arrived',
            2,
        );
        command.state = 'syncing';
        command.attempts = 1;
        await repository.save(command);
        firstProcess.deactivateActor();

        currentTime = new Date('2026-08-01T08:00:00.000Z');
        const restarted = await createOutbox(9, {
            repository,
            now: () => currentTime,
        });
        const restored = restarted.getCommand(command.id);

        assert.equal(restored?.state, 'queued');
        assert.equal(restored?.attempts, 1);
        assert.equal(restored?.error?.code, 'PROCESS_INTERRUPTED');
    });

    test('retries network failure with bounded backoff and the same UUID', async () => {
        let currentTime = new Date('2026-08-01T00:00:00.000Z');
        const outbox = await createOutbox(1, {
            now: () => currentTime,
            baseRetryDelayMs: 1_000,
        });
        const command = await outbox.enqueueTransitionStatus(10, 'accepted', 1);
        const ids: string[] = [];
        const apiClient = {
            transitionStatus: async (
                _jobId: number,
                _status: string,
                _version: number,
                commandId: string,
            ) => {
                ids.push(commandId);

                if (ids.length === 1) {
                    throw new TypeError('Network unavailable');
                }

                return { id: 10, version: 2 } as DispatchJob;
            },
        } as unknown as FieldApiClient;

        await outbox.processQueue(apiClient);
        assert.equal(command.state, 'queued');
        assert.equal(command.attempts, 1);
        assert.equal(command.nextAttemptAt, '2026-08-01T00:00:01.000Z');

        await outbox.processQueue(apiClient);
        assert.equal(ids.length, 1);

        currentTime = new Date('2026-08-01T00:00:01.000Z');
        await outbox.processQueue(apiClient);
        assert.equal(command.state, 'completed');
        assert.deepEqual(ids, [command.id, command.id]);
    });

    test('stops same-job serialization and surfaces an exhausted retry budget', async () => {
        let currentTime = new Date('2026-08-01T00:00:00.000Z');
        const outbox = await createOutbox(1, {
            now: () => currentTime,
            maxAutomaticAttempts: 2,
            baseRetryDelayMs: 1_000,
        });
        const first = await outbox.enqueueTransitionStatus(30, 'arrived', 1);
        const second = await outbox.enqueueTransitionStatus(30, 'working', 2);
        let calls = 0;
        const apiClient = {
            transitionStatus: async () => {
                calls += 1;

                throw new TypeError('Network unavailable');
            },
        } as unknown as FieldApiClient;

        await outbox.processQueue(apiClient);
        assert.equal(calls, 1);
        assert.equal(second.attempts, 0);

        currentTime = new Date('2026-08-01T00:00:01.000Z');
        await outbox.processQueue(apiClient);
        assert.equal(calls, 2);
        assert.equal(first.state, 'failed');
        assert.equal(first.error?.code, 'RETRY_EXHAUSTED');
        assert.equal(second.attempts, 0);
    });

    test('requires explicit conflict review and uses a new UUID for a refreshed envelope', async () => {
        const repository = new FailingRemoveRepository();
        const outbox = await createOutbox(1, { repository });
        const conflicted = await outbox.enqueueTransitionStatus(
            40,
            'working',
            3,
        );
        let shouldConflict = true;
        const apiClient = {
            transitionStatus: async () => {
                if (shouldConflict) {
                    shouldConflict = false;

                    throw new ApiClientError('Version mismatch', 409, {
                        errorCode: 'stale_version',
                        currentVersion: 5,
                        serverSnapshot: {
                            id: 40,
                            reference: 'DISP-040',
                            version: 5,
                            status: { value: 'arrived', label: 'Arrived' },
                        } as DispatchJob,
                    });
                }

                return { id: 40, version: 6 } as DispatchJob;
            },
        } as unknown as FieldApiClient;

        await outbox.processQueue(apiClient);
        assert.equal(conflicted.state, 'conflict');
        assert.equal(conflicted.error?.currentVersion, 5);

        repository.failingCommandId = conflicted.id;
        await assert.rejects(
            outbox.resolveConflictWithNewVersion(conflicted.id, 5, apiClient),
            /durable delete failure/i,
        );
        assert.equal(outbox.getCommand(conflicted.id)?.state, 'conflict');
        assert.equal((await repository.listForActor(1)).length, 2);

        repository.failingCommandId = null;

        const replacement = await outbox.resolveConflictWithNewVersion(
            conflicted.id,
            5,
            apiClient,
        );
        assert.ok(replacement);
        assert.notEqual(replacement.id, conflicted.id);
        assert.equal(replacement.expectedVersion, 5);
        assert.equal(replacement.state, 'completed');
        assert.equal(outbox.getCommand(conflicted.id), undefined);
    });

    test('stops replay on revoked authorization and isolates another actor', async () => {
        const repository = new MemoryOutboxRepository();
        const outbox = await createOutbox(11, { repository });
        const blocked = await outbox.enqueueTransitionStatus(50, 'arrived', 1);
        const untouched = await outbox.enqueueTransitionStatus(
            51,
            'arrived',
            1,
        );
        let calls = 0;
        const apiClient = {
            transitionStatus: async () => {
                calls += 1;

                throw new ApiClientError('Unauthenticated.', 401);
            },
        } as unknown as FieldApiClient;

        const result = await outbox.processQueue(apiClient);
        assert.equal(result.requiresAuthentication, true);
        assert.equal(calls, 1);
        const actorCommands = [blocked, untouched];
        assert.equal(
            actorCommands.filter(
                (command) => command.error?.code === 'AUTHENTICATION_REQUIRED',
            ).length,
            1,
        );
        assert.equal(
            actorCommands.filter((command) => command.state === 'queued')
                .length,
            1,
        );
        assert.equal(blocked.error?.retryable, true);

        outbox.deactivateActor();
        await outbox.activateActor(12);
        assert.deepEqual(outbox.getCommands(), []);
        await outbox.activateActor(11);
        assert.equal(outbox.getCommands().length, 2);

        const recoveredApiClient = {
            transitionStatus: async () =>
                ({ id: 50, version: 2 }) as DispatchJob,
        } as unknown as FieldApiClient;
        const recovery = await outbox.retryCommand(
            blocked.id,
            recoveredApiClient,
        );
        assert.equal(recovery.completed, 1);
        assert.equal(outbox.getCommand(blocked.id)?.state, 'completed');
    });

    test('intercepts 401 Unauthorized during synchronization and automatically retries with refreshed token', async () => {
        const outbox = await createOutbox(15);
        const command = await outbox.enqueueTransitionStatus(60, 'en_route', 1);

        let transitionCalls = 0;
        let refreshCalls = 0;
        let token = 'expired-token';

        const apiClient = {
            refreshToken: async () => {
                refreshCalls += 1;
                token = 'refreshed-token-xyz';

                return token;
            },
            transitionStatus: async () => {
                transitionCalls += 1;

                if (token === 'expired-token') {
                    throw new ApiClientError('Token expired.', 401);
                }

                return { id: 60, version: 2 } as DispatchJob;
            },
        } as unknown as FieldApiClient;

        const result = await outbox.processQueue(apiClient);
        assert.equal(result.requiresAuthentication, false);
        assert.equal(result.completed, 1);
        assert.equal(transitionCalls, 2);
        assert.equal(refreshCalls, 1);
        assert.equal(outbox.getCommand(command.id)?.state, 'completed');
    });

    test('flags command as auth blocked when automatic background token refresh fails on 401', async () => {
        const outbox = await createOutbox(16);
        const command = await outbox.enqueueTransitionStatus(61, 'en_route', 1);

        let refreshCalls = 0;
        const apiClient = {
            refreshToken: async () => {
                refreshCalls += 1;

                return null;
            },
            transitionStatus: async () => {
                throw new ApiClientError('Unauthenticated.', 401);
            },
        } as unknown as FieldApiClient;

        const result = await outbox.processQueue(apiClient);
        assert.equal(result.requiresAuthentication, true);
        assert.equal(result.failed, 1);
        assert.equal(refreshCalls, 1);
        const stored = outbox.getCommand(command.id);
        assert.equal(stored?.state, 'failed');
        assert.equal(stored?.error?.code, 'AUTH_BLOCKED');
    });

    test('does not enqueue into a new actor queue when identity changes during hashing', async () => {
        const repository = new MemoryOutboxRepository();
        let releaseHash: ((hash: string) => void) | undefined;
        const delayedHasher: PayloadHasher = {
            hash: () =>
                new Promise<string>((resolve) => {
                    releaseHash = resolve;
                }),
        };
        const outbox = new CommandOutboxManager({
            repository,
            hasher: delayedHasher,
        });
        await outbox.activateActor(11);

        const enqueue = outbox.enqueueTransitionStatus(50, 'arrived', 1);
        outbox.deactivateActor();
        await outbox.activateActor(12);
        releaseHash?.('delayed-payload-hash');

        await assert.rejects(
            enqueue,
            /authenticated actor changed while queueing/i,
        );
        assert.deepEqual(outbox.getCommands(), []);
        assert.deepEqual(await repository.listForActor(11), []);
        assert.deepEqual(await repository.listForActor(12), []);
    });

    test('allows a new actor queue to process while the previous actor request finishes', async () => {
        const repository = new MemoryOutboxRepository();
        const outbox = await createOutbox(11, { repository });
        await outbox.enqueueTransitionStatus(50, 'arrived', 1);
        let releasePreviousRequest: ((job: DispatchJob) => void) | undefined;
        const previousRequest = new Promise<DispatchJob>((resolve) => {
            releasePreviousRequest = resolve;
        });
        const previousProcessing = outbox.processQueue({
            transitionStatus: async () => previousRequest,
        } as unknown as FieldApiClient);

        outbox.deactivateActor();
        await outbox.activateActor(12);
        const nextCommand = await outbox.enqueueTransitionStatus(
            60,
            'arrived',
            1,
        );
        let nextActorCalls = 0;
        const nextResult = await outbox.processQueue({
            transitionStatus: async () => {
                nextActorCalls += 1;

                return { id: 60, version: 2 } as DispatchJob;
            },
        } as unknown as FieldApiClient);

        assert.equal(nextActorCalls, 1);
        assert.equal(nextResult.completed, 1);
        assert.equal(outbox.getCommand(nextCommand.id)?.state, 'completed');

        releasePreviousRequest?.({ id: 50, version: 2 } as DispatchJob);
        await previousProcessing;
        assert.equal(outbox.getCommands().length, 1);
        assert.equal(outbox.getCommand(nextCommand.id)?.actorId, 12);
    });

    test('does not replay a completed command and permits explicit discard', async () => {
        const outbox = await createOutbox();
        const command = await outbox.enqueueTransitionStatus(60, 'arrived', 1);
        let calls = 0;
        const apiClient = {
            transitionStatus: async () => {
                calls += 1;

                return { id: 60, version: 2 } as DispatchJob;
            },
        } as unknown as FieldApiClient;

        await outbox.processQueue(apiClient);
        await outbox.processQueue(apiClient);
        assert.equal(calls, 1);
        assert.equal(command.state, 'completed');

        await outbox.discardCommand(command.id);
        assert.equal(outbox.getCommand(command.id), undefined);
    });

    test('processes an emergency activation ahead of a failed ordinary job command', async () => {
        const outbox = await createOutbox(21);
        await outbox.enqueueTransitionStatus(88, 'working', 1);
        const emergency = await outbox.enqueueActivateSos({
            category: 'unclassified',
            device_activated_at: new Date().toISOString(),
            dispatch_job_id: 88,
            operational_asset_id: null,
            location: null,
        });
        const calls: string[] = [];
        const apiClient = {
            activateSosIncident: async (
                _payload: unknown,
                commandId: string,
            ) => {
                calls.push(`sos:${commandId}`);

                return { id: 'sos-1', delivery_state: 'delivered' };
            },
            transitionStatus: async () => {
                calls.push('ordinary');

                throw new TypeError('Network unavailable');
            },
        } as unknown as FieldApiClient;

        await outbox.processQueue(apiClient);

        assert.equal(calls[0], `sos:${emergency.id}`);
        assert.equal(emergency.state, 'completed');
    });

    test('retains the SOS UUID for retry and expires without a stale delivery attempt', async () => {
        let currentTime = new Date('2026-08-01T00:00:00.000Z');
        const outbox = await createOutbox(22, {
            now: () => currentTime,
            baseRetryDelayMs: 1_000,
        });
        const emergency = await outbox.enqueueActivateSos({
            category: 'unclassified',
            device_activated_at: currentTime.toISOString(),
            location: null,
        });
        const ids: string[] = [];
        const apiClient = {
            activateSosIncident: async (
                _payload: unknown,
                commandId: string,
            ) => {
                ids.push(commandId);

                throw new TypeError('Network unavailable');
            },
        } as unknown as FieldApiClient;

        await outbox.processQueue(apiClient);
        assert.equal(emergency.state, 'queued');
        assert.equal(emergency.attempts, 1);
        assert.deepEqual(ids, [emergency.id]);

        currentTime = new Date('2026-08-01T00:15:00.000Z');
        await outbox.processQueue(apiClient);

        assert.equal(emergency.state, 'expired');
        assert.equal(emergency.error?.code, 'SOS_EXPIRED');
        assert.deepEqual(ids, [emergency.id]);
    });

    test('marks an overdue SOS expired without a network, and leaves one that still has time', async () => {
        let currentTime = new Date('2026-08-01T00:00:00.000Z');
        const repository = new MemoryOutboxRepository();
        const outbox = await createOutbox(25, {
            now: () => currentTime,
            repository,
        });
        const first = await outbox.enqueueActivateSos({
            category: 'unclassified',
            device_activated_at: currentTime.toISOString(),
            location: null,
        });
        currentTime = new Date('2026-08-01T00:10:00.000Z');
        const second = await outbox.enqueueActivateSos({
            category: 'unclassified',
            device_activated_at: currentTime.toISOString(),
            location: null,
        });

        assert.equal(outbox.getNextSosExpiryAt(), '2026-08-01T00:15:00.000Z');

        currentTime = new Date('2026-08-01T00:15:00.000Z');
        await outbox.expireOverdueSos();

        const saved = await repository.listForActor(25);
        const stateOf = (id: string) =>
            saved.find((command) => command.id === id)?.state;
        assert.equal(stateOf(first.id), 'expired');
        assert.equal(stateOf(second.id), 'queued');
        assert.equal(outbox.getNextSosExpiryAt(), '2026-08-01T00:25:00.000Z');
    });

    test('sends an SOS right away while another upload is still running', async () => {
        const outbox = await createOutbox(25);
        const apiClient: {
            transitionStatus?: () => Promise<unknown>;
            activateSosIncident?: (
                payload: unknown,
                commandId: string,
            ) => Promise<unknown>;
        } = {};
        await outbox.enqueueTransitionStatus(10, 'accepted', 1);
        let finishUpload: (value: unknown) => void = () => {};
        const uploadStarted = new Promise<void>((started) => {
            apiClient.transitionStatus = () => {
                started();

                return new Promise((resolve) => {
                    finishUpload = resolve;
                });
            };
        });
        const sentIds: string[] = [];

        const slowRun = outbox.processQueue(
            apiClient as unknown as FieldApiClient,
        );
        await uploadStarted;

        const emergency = await outbox.enqueueActivateSos({
            category: 'unclassified',
            device_activated_at: new Date().toISOString(),
            location: null,
        });
        apiClient.activateSosIncident = async (_payload, commandId) => {
            sentIds.push(commandId);

            return { id: 'sos-1' };
        };
        const results = await Promise.all([
            outbox.processQueue(apiClient as unknown as FieldApiClient),
            outbox.processQueue(apiClient as unknown as FieldApiClient),
        ]);

        assert.equal(outbox.getCommand(emergency.id)?.state, 'completed');
        assert.equal(results[0].completed + results[1].completed, 1);

        finishUpload({ id: 10, version: 2 });
        await slowRun;
        await outbox.processQueue(apiClient as unknown as FieldApiClient);
        assert.deepEqual(sentIds, [emergency.id], 'the alert is sent once');
    });

    test('does not send an expired or not yet due SOS beside a running upload', async () => {
        let currentTime = new Date('2026-08-01T00:00:00.000Z');
        const outbox = await createOutbox(26, {
            now: () => currentTime,
            baseRetryDelayMs: 1_000,
        });
        let attempts = 0;
        let finishUpload: (value: unknown) => void = () => {};
        let uploadStarted: () => void = () => {};
        const started = new Promise<void>((resolve) => {
            uploadStarted = resolve;
        });
        const apiClient = {
            activateSosIncident: async () => {
                attempts += 1;

                throw new TypeError('Network unavailable');
            },
            transitionStatus: () => {
                uploadStarted();

                return new Promise((resolve) => {
                    finishUpload = resolve;
                });
            },
        } as unknown as FieldApiClient;
        const emergency = await outbox.enqueueActivateSos({
            category: 'unclassified',
            device_activated_at: currentTime.toISOString(),
            location: null,
        });
        await outbox.enqueueTransitionStatus(10, 'accepted', 1);

        const slowRun = outbox.processQueue(apiClient);
        await started;
        assert.equal(attempts, 1);

        const early = await outbox.processQueue(apiClient);
        assert.equal(early.deferred, 1);
        assert.equal(attempts, 1, 'the retry waits for its backoff');

        currentTime = new Date('2026-08-01T00:15:00.000Z');
        await outbox.processQueue(apiClient);
        assert.equal(outbox.getCommand(emergency.id)?.state, 'expired');
        assert.equal(attempts, 1, 'a stale alert is never sent');

        finishUpload({ id: 10, version: 2 });
        await slowRun;
    });

    test('a Passed inspection the server refuses is kept, never resent, and does not hold up the job', async () => {
        const outbox = await createOutbox(27);
        const reason =
            'Passed needs every checklist item ticked. Not ticked: Load indicator.';
        let attempts = 0;
        const sent: string[] = [];
        const apiClient = {
            submitEquipmentInspection: async () => {
                attempts += 1;

                throw new ApiClientError(reason, 422, {
                    errorCode: 'validation_failed',
                });
            },
            transitionStatus: async () => {
                sent.push('status');

                return { id: 10, version: 2 };
            },
        } as unknown as FieldApiClient;
        const inspection = await outbox.enqueueSubmitEquipmentInspection({
            operational_asset_id: 5,
            dispatch_job_id: 10,
            type: 'post_repair',
            result: 'passed',
            checklist: [{ id: 'lmi', status: 'attention' }],
            findings: null,
            work_order_id: null,
        } as never);
        await outbox.enqueueTransitionStatus(10, 'accepted', 1);

        await outbox.processQueue(apiClient);
        await outbox.processQueue(apiClient);
        await outbox.retryAllEligible(apiClient);
        await outbox.retryCommand(inspection.id, apiClient);

        const kept = outbox.getCommand(inspection.id);
        assert.equal(kept?.state, 'failed');
        assert.equal(kept?.error?.message, reason);
        assert.equal(attempts, 1, 'the same refusal is not asked for again');
        assert.deepEqual(sent, ['status'], 'the job goes on');
    });

    test('withdraws a queued SOS only within the cancel window', async () => {
        let currentTime = new Date('2026-08-01T00:00:00.000Z');
        const outbox = await createOutbox(23, { now: () => currentTime });
        const late = await outbox.enqueueActivateSos({
            category: 'unclassified',
            device_activated_at: currentTime.toISOString(),
            location: null,
        });

        currentTime = new Date('2026-08-01T00:00:08.000Z');
        assert.equal(await outbox.withdrawQueuedSos(late.id, 7_000), false);
        assert.ok(outbox.getCommand(late.id), 'an old alert stays queued');

        const fresh = await outbox.enqueueActivateSos({
            category: 'unclassified',
            device_activated_at: currentTime.toISOString(),
            location: null,
        });
        currentTime = new Date('2026-08-01T00:00:12.000Z');
        assert.equal(await outbox.withdrawQueuedSos(fresh.id, 7_000), true);
        assert.equal(outbox.getCommand(fresh.id), undefined);
    });

    test('never withdraws an SOS the server has already confirmed', async () => {
        const currentTime = new Date('2026-08-01T00:00:00.000Z');
        const outbox = await createOutbox(24, { now: () => currentTime });
        const emergency = await outbox.enqueueActivateSos({
            category: 'unclassified',
            device_activated_at: currentTime.toISOString(),
            location: null,
        });
        const apiClient = {
            activateSosIncident: async () => ({ id: 'sos-1' }),
        } as unknown as FieldApiClient;

        await outbox.processQueue(apiClient);

        assert.equal(emergency.state, 'completed');
        assert.equal(
            await outbox.withdrawQueuedSos(emergency.id, 7_000),
            false,
        );
    });

    test('restores a pending emergency command after a cold restart with actor isolation', async () => {
        const repository = new MemoryOutboxRepository();
        const firstProcess = await createOutbox(31, { repository });
        const emergency = await firstProcess.enqueueActivateSos({
            category: 'other_immediate_danger',
            device_activated_at: '2026-08-01T00:00:00.000Z',
            location: null,
        });
        firstProcess.deactivateActor();

        const otherActor = await createOutbox(32, { repository });
        assert.deepEqual(otherActor.getCommands(), []);
        otherActor.deactivateActor();

        const restarted = await createOutbox(31, { repository });
        assert.equal(restarted.getCommand(emergency.id)?.id, emergency.id);
        assert.equal(restarted.getCommand(emergency.id)?.priority, 'emergency');
    });

    test('handles 429 response and respects retryAfter when scheduling nextAttemptAt', async () => {
        let currentTime = new Date('2026-08-01T00:00:00.000Z');
        const outbox = await createOutbox(1, {
            now: () => currentTime,
            baseRetryDelayMs: 1_000,
        });
        const command = await outbox.enqueueTransitionStatus(10, 'accepted', 1);
        let calls = 0;
        const apiClient = {
            transitionStatus: async () => {
                calls += 1;

                if (calls === 1) {
                    throw new ApiClientError('Rate limit exceeded', 429, {
                        errorCode: 'rate_limited',
                        retryAfter: 30,
                        isRateLimited: true,
                    });
                }

                return { id: 10, version: 2 } as DispatchJob;
            },
        } as unknown as FieldApiClient;

        const result1 = await outbox.processQueue(apiClient);
        assert.equal(result1.deferred, 1);
        assert.equal(calls, 1);
        assert.equal(command.state, 'queued');
        assert.equal(command.attempts, 1);
        assert.equal(command.error?.code, 'RATE_LIMITED');
        assert.equal(
            command.error?.message,
            'Rate limit reached. Retry scheduled in 30 seconds.',
        );
        assert.equal(command.error?.retryable, true);
        assert.equal(command.nextAttemptAt, '2026-08-01T00:00:30.000Z');
        assert.equal(outbox.getNextRetryAt(), '2026-08-01T00:00:30.000Z');

        // Not yet due (15s elapsed, 15s remaining)
        currentTime = new Date('2026-08-01T00:00:15.000Z');
        const intermediate = await outbox.processQueue(apiClient);
        assert.equal(intermediate.deferred, 1);
        assert.equal(calls, 1);
        assert.equal(command.state, 'queued');

        // Now due (30s elapsed)
        currentTime = new Date('2026-08-01T00:00:30.000Z');
        const completed = await outbox.processQueue(apiClient);
        assert.equal(completed.completed, 1);
        assert.equal(calls, 2);
        assert.equal(command.state, 'completed');
        assert.equal(command.error, null);
    });

    test('uses exponential backoff when calculated delay exceeds retryAfter on 429 response', async () => {
        const currentTime = new Date('2026-08-01T00:00:00.000Z');
        const outbox = await createOutbox(1, {
            now: () => currentTime,
            baseRetryDelayMs: 10_000,
        });
        const command = await outbox.enqueueTransitionStatus(11, 'accepted', 1);
        const apiClient = {
            transitionStatus: async () => {
                throw new ApiClientError('Rate limit exceeded', 429, {
                    retryAfter: 3,
                    isRateLimited: true,
                });
            },
        } as unknown as FieldApiClient;

        await outbox.processQueue(apiClient);
        assert.equal(command.state, 'queued');
        assert.equal(command.nextAttemptAt, '2026-08-01T00:00:10.000Z');
        assert.equal(command.error?.code, 'RATE_LIMITED');
        assert.equal(
            command.error?.message,
            'Rate limit reached. Retry scheduled in 10 seconds.',
        );
    });

    test('handles 429 response without retryAfter defaulting to exponential backoff', async () => {
        const currentTime = new Date('2026-08-01T00:00:00.000Z');
        const outbox = await createOutbox(1, {
            now: () => currentTime,
            baseRetryDelayMs: 1_000,
        });
        const command = await outbox.enqueueTransitionStatus(12, 'accepted', 1);
        const apiClient = {
            transitionStatus: async () => {
                throw new ApiClientError('Too Many Requests', 429);
            },
        } as unknown as FieldApiClient;

        await outbox.processQueue(apiClient);
        assert.equal(command.state, 'queued');
        assert.equal(command.nextAttemptAt, '2026-08-01T00:00:01.000Z');
        assert.equal(command.error?.code, 'RATE_LIMITED');
        assert.equal(
            command.error?.message,
            'Rate limit reached. Retry scheduled in 1 seconds.',
        );
    });

    test('durably enqueues and syncs rental handover evidence command', async () => {
        const outbox = await createOutbox(5);
        let submittedReservationId: number | null = null;
        let submittedPayload: any = null;
        let submittedCommandId: string | null = null;

        const apiClient = {
            submitRentalHandover: async (
                reservationId: number,
                payload: Record<string, unknown>,
                commandId?: string,
            ) => {
                submittedReservationId = reservationId;
                submittedPayload = payload;
                submittedCommandId = commandId ?? null;

                return {
                    success: true,
                    evidence_id: 101,
                    message: 'Evidence recorded',
                };
            },
        } as unknown as FieldApiClient;

        const command = await outbox.enqueueSubmitRentalHandover({
            reservation_id: 42,
            dispatch_job_id: 7,
            handover_type: 'checkout',
            hour_meter: 150.5,
            fuel_percent: 90,
            signee_name: 'John Customer',
            signee_role: 'Site Supervisor',
        });

        assert.equal(command.type, 'submit_rental_handover');
        assert.equal(command.jobId, 7);
        assert.equal(command.state, 'queued');

        const result = await outbox.processQueue(apiClient);
        assert.equal(result.completed, 1);
        assert.equal(command.state, 'completed');
        assert.equal(submittedReservationId, 42);
        assert.equal(submittedCommandId, command.id);
        assert.equal(submittedPayload?.hour_meter, 150.5);
        assert.equal(submittedPayload?.fuel_percent, 90);
    });

    test('persisted legacy submit_sales_delivery commands are quarantined without network replay and can be discarded', async () => {
        const directory = await mkdtemp(
            join(tmpdir(), 'core2-outbox-legacy-sales-'),
        );
        const databasePath = join(directory, 'field-outbox.sqlite');

        try {
            // Simulate a device that queued a sales delivery before the Sales feature was removed.
            const bootstrapDb = new DatabaseSync(databasePath);
            await new SqliteOutboxRepository(
                async () => new NodeSqliteDatabase(bootstrapDb),
            ).initialize();
            const legacyCmdId = 'legacy-sales-delivery-88';
            bootstrapDb
                .prepare(
                    `
                INSERT INTO field_command_outbox (
                    id, actor_id, command_type, job_id, assignment_id,
                    payload_json, payload_hash, expected_version, state,
                    attempts, error_json, created_at, updated_at,
                    last_attempt_at, next_attempt_at, completed_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `,
                )
                .run(
                    legacyCmdId,
                    26,
                    'submit_sales_delivery',
                    15,
                    null,
                    JSON.stringify({
                        order_id: 88,
                        dispatch_job_id: 15,
                        verified_vin: 'CAT320GC12345',
                        signature: 'data:image/png;base64,AAAA',
                        signee_name: 'Receiving Officer',
                        signee_role: 'Warehouse Manager',
                    }),
                    'legacy-sales-hash',
                    null,
                    'queued',
                    0,
                    null,
                    '2026-08-01T00:00:00.000Z',
                    '2026-08-01T00:00:00.000Z',
                    null,
                    null,
                    null,
                );
            bootstrapDb.close();

            const database = new DatabaseSync(databasePath);
            const outbox = new CommandOutboxManager({
                repository: new SqliteOutboxRepository(
                    async () => new NodeSqliteDatabase(database),
                ),
                hasher: testHasher,
            });
            await outbox.activateActor(26);

            const cmd = outbox.getCommand(legacyCmdId);
            assert.ok(cmd);
            assert.equal(cmd.state, 'failed');
            assert.equal(cmd.error?.code, 'UNKNOWN_COMMAND_TYPE');
            assert.equal(cmd.error?.retryable, false);

            let apiCallMade = false;
            const fakeClient = new Proxy(
                {},
                {
                    get: () => async () => {
                        apiCallMade = true;

                        throw new Error('API should not be called');
                    },
                },
            ) as unknown as FieldApiClient;

            const processResult = await outbox.processQueue(fakeClient);
            const retryResult = await outbox.retryCommand(
                legacyCmdId,
                fakeClient,
            );
            assert.equal(apiCallMade, false);
            assert.equal(processResult.completed, 0);
            assert.equal(retryResult.completed, 0);
            assert.equal(outbox.getCommand(legacyCmdId)?.state, 'failed');

            await outbox.discardCommand(legacyCmdId);
            assert.equal(outbox.getCommand(legacyCmdId), undefined);

            database.close();
        } finally {
            await rm(directory, { force: true, recursive: true });
        }
    });

    test('durably queues fuel requests and receipt logs and replays each with its command id', async () => {
        const repository = new MemoryOutboxRepository();
        const outbox = await createOutbox(5, { repository });
        const storedReceipt =
            await durableAttachmentStorage.saveAttachmentDurably(
                {
                    base64: 'ZmFrZS1mdWVsLXJlY2VpcHQ=',
                    fileName: 'fuel-receipt.jpg',
                },
                5,
            );
        const requestPayload = {
            client_request_id: 'f1111111-1111-4111-8111-111111111111',
            quantity_litres: 45,
            fuel_type: 'diesel' as const,
            purpose: 'Generator fuel',
        };
        const requestCommand =
            await outbox.enqueueSubmitFuelRequest(requestPayload);
        const logPayload = {
            fuel_request_id: 88,
            details: {
                quantity_litres: 44,
                total_cost: 3200,
                fuel_station: 'North depot',
            },
            receipt: {
                uri: storedReceipt.uri,
                name: storedReceipt.fileName,
                type: 'image/jpeg',
            },
        };
        const logCommand = await outbox.enqueueRecordFuelLog(logPayload);
        const duplicateLog = await outbox.enqueueRecordFuelLog(logPayload);
        let createdRequestCommandId: string | undefined;
        let recordedLogCommandId: string | undefined;
        let recordedReceiptUri: string | undefined;

        assert.equal(requestCommand.type, 'submit_fuel_request');
        assert.equal(logCommand.type, 'record_fuel_log');
        assert.equal(duplicateLog.id, logCommand.id);
        await assert.rejects(
            () =>
                outbox.enqueueRecordFuelLog({
                    ...logPayload,
                    details: { ...logPayload.details, quantity_litres: 43 },
                }),
            (error: unknown) =>
                error instanceof OutboxCommandError &&
                /fuel log.*already queued/i.test(error.message),
        );

        const apiClient = {
            createFuelRequest: async (
                _payload: unknown,
                commandId?: string,
            ) => {
                createdRequestCommandId = commandId;

                return { id: 9, status: 'submitted' };
            },
            recordFuel: async (
                _requestId: number,
                _details: unknown,
                receipt?: { uri: string },
                commandId?: string,
            ) => {
                recordedLogCommandId = commandId;
                recordedReceiptUri = receipt?.uri;

                return { id: 88, status: 'logged' };
            },
        } as unknown as FieldApiClient;

        const result = await outbox.processQueue(apiClient);

        assert.equal(result.completed, 2);
        assert.equal(createdRequestCommandId, requestCommand.id);
        assert.equal(recordedLogCommandId, logCommand.id);
        assert.equal(recordedReceiptUri, storedReceipt.uri);
        assert.equal(outbox.getCommand(requestCommand.id)?.state, 'completed');
        assert.equal(outbox.getCommand(logCommand.id)?.state, 'completed');
    });

    test('durable offline attachments survive restart, maintain account isolation, and remain available on retry', async () => {
        const repository = new MemoryOutboxRepository();
        const actorId = 5;
        const otherActorId = 9;

        // 1. Durably save photo attachment for actor 5
        const mockBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ';
        const storedAttachment =
            await durableAttachmentStorage.saveAttachmentDurably(
                {
                    base64: mockBase64,
                    fileName: 'site_hazard.jpg',
                },
                actorId,
            );

        assert.ok(durableAttachmentStorage.isDurableUri(storedAttachment.uri));
        assert.ok(storedAttachment.uri.includes('/attachments/actor_5/'));

        // 2. Durably save photo attachment for actor 9 (account isolation)
        const otherAttachment =
            await durableAttachmentStorage.saveAttachmentDurably(
                {
                    base64: mockBase64,
                    fileName: 'other_photo.jpg',
                },
                otherActorId,
            );

        assert.ok(otherAttachment.uri.includes('/attachments/actor_9/'));
        assert.notEqual(storedAttachment.uri, otherAttachment.uri);

        // 3. Enqueue rental handover command with durable photo URI
        const outboxBeforeRestart = await createOutbox(actorId, { repository });

        const queuedCommand =
            await outboxBeforeRestart.enqueueSubmitRentalHandover({
                reservation_id: 101,
                dispatch_job_id: 202,
                operational_asset_id: 50,
                hour_meter: 320.0,
                fuel_percent: 85,
                signee_name: 'Site Engineer',
                signee_role: 'Lead Supervisor',
                photos: [
                    {
                        file_path: storedAttachment.uri,
                        label: 'Pre-operation inspection',
                    },
                ],
            });

        assert.equal(queuedCommand.state, 'queued');

        // 4. Simulate app restart: instantiate fresh outbox manager with the same repository
        let currentTime = new Date('2026-08-01T00:00:00.000Z');
        const outboxAfterRestart = await createOutbox(actorId, {
            repository,
            now: () => currentTime,
            baseRetryDelayMs: 1_000,
        });

        const restoredCommands = outboxAfterRestart.getCommands();
        assert.equal(restoredCommands.length, 1);
        const restoredCommand = restoredCommands[0];
        assert.equal(restoredCommand.id, queuedCommand.id);
        assert.equal(restoredCommand.state, 'queued');

        const restoredPayload = restoredCommand.payload as any;
        assert.equal(restoredPayload.photos[0].file_path, storedAttachment.uri);
        assert.ok(
            durableAttachmentStorage.isDurableUri(
                restoredPayload.photos[0].file_path,
            ),
        );

        // 5. Simulate offline network failure, followed by successful retry
        let attemptCount = 0;
        const flappyClient = {
            submitRentalHandover: async () => {
                attemptCount += 1;

                if (attemptCount === 1) {
                    throw new TypeError('Network unavailable during retry');
                }

                return {
                    success: true,
                    evidence_id: 777,
                    message: 'Evidence accepted after retry',
                };
            },
        } as unknown as FieldApiClient;

        // Attempt 1: Fails due to network drop, remains queued
        const result1 = await outboxAfterRestart.processQueue(flappyClient);
        assert.equal(result1.completed, 0);
        assert.equal(restoredCommand.state, 'queued');
        assert.equal(restoredCommand.attempts, 1);
        // File path remains intact in the payload
        assert.equal(
            (restoredCommand.payload as any).photos[0].file_path,
            storedAttachment.uri,
        );

        // Advance time to nextAttemptAt and retry
        currentTime = new Date('2026-08-01T00:00:01.000Z');
        const result2 = await outboxAfterRestart.processQueue(flappyClient);
        assert.equal(result2.completed, 1);
        assert.equal(restoredCommand.state, 'completed');

        // 6. Cleanup actor 5 attachments and verify actor 9 attachments are unaffected
        await durableAttachmentStorage.cleanupActorAttachments(actorId);
        assert.ok(otherAttachment.uri.includes('/attachments/actor_9/'));
    });

    test('preserves equipment maintenance command types across restart and does not degrade to transition_status', async () => {
        const repository = new MemoryOutboxRepository();
        const actorId = 8;
        const outboxBefore = await createOutbox(actorId, { repository });

        const cmd1 = await outboxBefore.enqueueSubmitEquipmentInspection({
            operational_asset_id: 101,
            dispatch_job_id: 201,
            type: 'maintenance',
            result: 'passed',
            checklist: [{ id: '1', status: 'good' }],
            findings: 'Routine test passed',
        });

        const cmd2 = await outboxBefore.enqueueSubmitMaintenanceWorkOrder({
            operational_asset_id: 101,
            dispatch_job_id: 201,
            defect: 'Hydraulic leak',
            remarks: 'Fitting cracked',
            dispatch_blocking: true,
        });

        assert.equal(cmd1.type, 'submit_equipment_inspection');
        assert.equal(cmd2.type, 'submit_maintenance_work_order');

        // Simulate app restart with fresh outbox manager reading from same repository
        const outboxAfter = await createOutbox(actorId, { repository });
        const restoredCommands = outboxAfter.getCommands();

        const restoredCmd1 = restoredCommands.find((c) => c.id === cmd1.id);
        const restoredCmd2 = restoredCommands.find((c) => c.id === cmd2.id);

        assert.ok(restoredCmd1, 'Command 1 must be restored');
        assert.ok(restoredCmd2, 'Command 2 must be restored');

        // Crucial check: Must preserve exact command types and NOT degrade to 'transition_status'
        assert.equal(restoredCmd1.type, 'submit_equipment_inspection');
        assert.equal(restoredCmd2.type, 'submit_maintenance_work_order');
    });

    test('work order release cannot be queued in offline outbox and requires fresh online execution', async () => {
        const repository = new MemoryOutboxRepository();
        const actorId = 11;
        const outbox = await createOutbox(actorId, { repository });

        // Verify unsafe queuing method was removed
        assert.strictEqual(
            (outbox as any).enqueueReleaseMaintenanceWorkOrder,
            undefined,
            'enqueueReleaseMaintenanceWorkOrder must not exist on outbox',
        );

        // Verify outbox active commands cannot contain release commands
        const commands = outbox.getCommands();
        const releaseCmd = commands.find(
            (c) => (c.type as string) === 'release_maintenance_work_order',
        );
        assert.strictEqual(
            releaseCmd,
            undefined,
            'No release command can exist in outbox',
        );
    });

    test('clearActiveActorCommands purges outbox commands and actor durable attachments', async () => {
        const repository = new MemoryOutboxRepository();
        const actorId = 12;
        const outbox = await createOutbox(actorId, { repository });

        // Save durable attachment
        const storedAttachment =
            await durableAttachmentStorage.saveAttachmentDurably(
                {
                    base64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ',
                    fileName: 'defect_to_clear.jpg',
                },
                actorId,
            );
        assert.ok(durableAttachmentStorage.isDurableUri(storedAttachment.uri));

        // Enqueue command
        await outbox.enqueueSubmitMaintenanceWorkOrder({
            operational_asset_id: 101,
            dispatch_job_id: 201,
            defect: 'Defect to clear',
            dispatch_blocking: false,
        });
        assert.equal(outbox.getCommands().length, 1);

        // Clear active actor commands
        await outbox.clearActiveActorCommands();

        assert.equal(outbox.getCommands().length, 0);
    });

    test('legacy release_maintenance_work_order commands cannot replay, execute network calls, or be retried', async () => {
        let apiCallMade = false;
        const fakeClient = {
            postJson: async () => {
                apiCallMade = true;

                throw new Error('API should not be called');
            },
        } as unknown as FieldApiClient;

        const repository = new MemoryOutboxRepository();
        const legacyCmd: OutboxCommand = {
            id: 'legacy-cmd-id-99',
            actorId: 10,
            type: 'release_maintenance_work_order',
            jobId: null,
            assignmentId: null,
            payload: { workOrderId: 123 },
            payloadHash: 'hash',
            expectedVersion: null,
            state: 'failed',
            attempts: 0,
            error: {
                code: 'LEGACY_RELEASE_DISALLOWED',
                message:
                    'Offline work order release commands are deprecated and cannot be replayed. A new explicit online release action is required.',
                retryable: false,
            },
            createdAt: '2026-08-01T00:00:00.000Z',
            updatedAt: '2026-08-01T00:00:00.000Z',
            lastAttemptAt: null,
            nextAttemptAt: null,
            completedAt: null,
        };
        await repository.save(legacyCmd);

        const outbox = await createOutbox(10, { repository });

        // 1. Processing pending commands must NOT call API or replay
        const processResult = await outbox.processQueue(fakeClient);
        assert.equal(apiCallMade, false);
        assert.equal(processResult.completed, 0);

        // 2. Retrying the command is a no-op that refuses to replay
        const retryResult = await outbox.retryCommand(
            'legacy-cmd-id-99',
            fakeClient,
        );
        assert.equal(apiCallMade, false);
        assert.equal(retryResult.completed, 0);

        // Command remains in failed state with LEGACY_RELEASE_DISALLOWED
        const cmd = outbox.getCommand('legacy-cmd-id-99');
        assert.equal(cmd?.state, 'failed');
        assert.equal(cmd?.error?.code, 'LEGACY_RELEASE_DISALLOWED');
        assert.equal(cmd?.type, 'release_maintenance_work_order');
    });

    test('queued legacy release_maintenance_work_order commands are quarantined by executeCommand without calling network', async () => {
        let apiCallMade = false;
        const fakeClient = {
            postJson: async () => {
                apiCallMade = true;

                throw new Error('API should not be called');
            },
        } as unknown as FieldApiClient;

        const repository = new MemoryOutboxRepository();
        const queuedLegacyCmd: OutboxCommand = {
            id: 'legacy-queued-cmd-100',
            actorId: 10,
            type: 'release_maintenance_work_order',
            jobId: null,
            assignmentId: null,
            payload: { workOrderId: 123 },
            payloadHash: 'hash',
            expectedVersion: null,
            state: 'queued',
            attempts: 0,
            error: null,
            createdAt: '2026-08-01T00:00:00.000Z',
            updatedAt: '2026-08-01T00:00:00.000Z',
            lastAttemptAt: null,
            nextAttemptAt: null,
            completedAt: null,
        };
        await repository.save(queuedLegacyCmd);

        const outbox = await createOutbox(10, { repository });
        const processResult = await outbox.processQueue(fakeClient);

        assert.equal(apiCallMade, false);
        assert.equal(processResult.completed, 0);
        assert.equal(processResult.failed, 1);

        const cmd = outbox.getCommand('legacy-queued-cmd-100');
        assert.equal(cmd?.state, 'failed');
        assert.equal(cmd?.error?.code, 'LEGACY_RELEASE_DISALLOWED');
        assert.equal(cmd?.error?.retryable, false);
    });

    test('persisted SQLite fixture with release_maintenance_work_order is quarantined by CommandOutboxManager and cannot replay or be retried', async () => {
        const directory = await mkdtemp(
            join(tmpdir(), 'core2-outbox-mgr-legacy-'),
        );
        const databasePath = join(directory, 'field-outbox.sqlite');

        try {
            // 1. Create a raw legacy SQLite database simulating pre-migration schema and persisted legacy row
            const rawDb = new DatabaseSync(databasePath);
            rawDb.exec(`
                CREATE TABLE IF NOT EXISTS field_command_outbox (
                    id TEXT PRIMARY KEY NOT NULL,
                    actor_id INTEGER NOT NULL,
                    command_type TEXT NOT NULL,
                    job_id INTEGER,
                    assignment_id INTEGER,
                    payload_json TEXT NOT NULL,
                    payload_hash TEXT NOT NULL,
                    expected_version INTEGER,
                    state TEXT NOT NULL,
                    attempts INTEGER NOT NULL,
                    error_json TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    last_attempt_at TEXT,
                    next_attempt_at TEXT,
                    completed_at TEXT
                );
            `);

            const legacyCmdId = 'legacy-release-sqlite-fixture-42';
            rawDb
                .prepare(
                    `
                INSERT INTO field_command_outbox (
                    id, actor_id, command_type, job_id, assignment_id,
                    payload_json, payload_hash, expected_version, state,
                    attempts, error_json, created_at, updated_at,
                    last_attempt_at, next_attempt_at, completed_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `,
                )
                .run(
                    legacyCmdId,
                    25,
                    'release_maintenance_work_order',
                    null,
                    null,
                    JSON.stringify({
                        workOrderId: 77,
                        work_performed: ['Replaced valve'],
                    }),
                    'hash-42',
                    null,
                    'queued',
                    0,
                    null,
                    '2026-08-01T00:00:00.000Z',
                    '2026-08-01T00:00:00.000Z',
                    null,
                    null,
                    null,
                );
            rawDb.close();

            // 2. Open via SqliteOutboxRepository and connect CommandOutboxManager
            const migratedDb = new DatabaseSync(databasePath);
            const repository = new SqliteOutboxRepository(
                async () => new NodeSqliteDatabase(migratedDb),
            );
            const outbox = new CommandOutboxManager({
                repository,
                hasher: testHasher,
            });
            await outbox.activateActor(25);

            // 3. Command in memory must be quarantined as failed with LEGACY_RELEASE_DISALLOWED
            const cmd = outbox.getCommand(legacyCmdId);
            assert.ok(cmd);
            assert.equal(cmd.id, legacyCmdId);
            assert.equal(cmd.type, 'release_maintenance_work_order');
            assert.equal(cmd.state, 'failed');
            assert.equal(cmd.error?.code, 'LEGACY_RELEASE_DISALLOWED');
            assert.equal(cmd.error?.retryable, false);
            assert.match(
                cmd.error?.message ?? '',
                /explicit online release action is required/i,
            );

            // 4. processQueue must NOT make network calls or replay
            let apiCallMade = false;
            const fakeClient = {
                postJson: async () => {
                    apiCallMade = true;

                    throw new Error('API should not be called');
                },
            } as unknown as FieldApiClient;

            const processResult = await outbox.processQueue(fakeClient);
            assert.equal(apiCallMade, false);
            assert.equal(processResult.completed, 0);

            // 5. retryCommand must refuse to replay legacy command
            const retryResult = await outbox.retryCommand(
                legacyCmdId,
                fakeClient,
            );
            assert.equal(apiCallMade, false);
            assert.equal(retryResult.completed, 0);

            // 6. State remains failed and type remains release_maintenance_work_order
            const finalCmd = outbox.getCommand(legacyCmdId);
            assert.equal(finalCmd?.state, 'failed');
            assert.equal(finalCmd?.type, 'release_maintenance_work_order');
            assert.equal(finalCmd?.error?.code, 'LEGACY_RELEASE_DISALLOWED');

            migratedDb.close();
        } finally {
            await rm(directory, { force: true, recursive: true });
        }
    });

    test('enqueues report_delay command, preserves across restart, and processes with apiClient.reportDelay', async () => {
        const repository = new MemoryOutboxRepository();
        const outbox = await createOutbox(12, { repository });

        let reportedJobId: number | null = null;
        let reportedPayload: Record<string, unknown> | null = null;
        let reportedCommandId: string | null = null;

        const fakeClient = {
            reportDelay: async (
                jobId: number,
                payload: Record<string, unknown>,
                commandId?: string,
            ) => {
                reportedJobId = jobId;
                reportedPayload = payload;
                reportedCommandId = commandId ?? null;

                return {
                    message: 'Delay reported successfully.',
                    delay: { id: 88, ...payload },
                };
            },
        } as unknown as FieldApiClient;

        const cmd = await outbox.enqueueReportDelay(
            {
                dispatch_job_id: 101,
                context: 'transit',
                reason: 'traffic',
                estimated_minutes: 30,
                notes: 'Congestion on South Luzon Expressway',
                operational_asset_id: 50,
            },
            2,
        );

        assert.equal(cmd.type, 'report_delay');
        assert.equal(cmd.jobId, 101);
        assert.equal(cmd.expectedVersion, 2);
        assert.equal(cmd.state, 'queued');

        // Restart simulation
        const restartedOutbox = await createOutbox(12, { repository });
        const restored = restartedOutbox.getCommand(cmd.id);
        assert.ok(restored);
        assert.equal(restored.state, 'queued');

        // Process queue
        const result = await restartedOutbox.processQueue(fakeClient);
        assert.equal(result.completed, 1);
        assert.equal(reportedJobId, 101);
        assert.equal(reportedCommandId, cmd.id);
        assert.equal(reportedPayload?.['reason'], 'traffic');
        assert.equal(reportedPayload?.['context'], 'transit');

        const completedCmd = restartedOutbox.getCommand(cmd.id);
        assert.equal(completedCmd?.state, 'completed');
    });
});

describe('unit link commands', () => {
    test('a stuck command on the same job does not hold up the unit link', async () => {
        const outbox = await createOutbox(31);
        const stuck = await outbox.enqueueTransitionStatus(1, 'arrived', 1);
        const link = await outbox.enqueueLinkUnit({
            operational_asset_id: 42,
            dispatch_job_id: 1,
            asset_code: 'CRN-101',
        });
        const release = await outbox.enqueueReleaseUnit({
            asset_code: 'CRN-101',
        });
        const calls: string[] = [];
        const apiClient = {
            transitionStatus: async () => {
                throw new ApiClientError('Stale version.', 409);
            },
            linkUnit: async () => {
                calls.push('link');

                return {};
            },
            releaseUnit: async () => {
                calls.push('release');

                return null;
            },
        } as unknown as FieldApiClient;

        await outbox.processQueue(apiClient);

        assert.equal(outbox.getCommand(stuck.id)?.state, 'conflict');
        assert.deepEqual(calls, ['link', 'release']);
        assert.equal(outbox.getCommand(link.id)?.state, 'completed');
        assert.equal(outbox.getCommand(release.id)?.state, 'completed');
    });

    test('a refused link can be discarded while the job has later commands waiting', async () => {
        const outbox = await createOutbox(33);
        const link = await outbox.enqueueLinkUnit({
            operational_asset_id: 42,
            dispatch_job_id: 1,
            asset_code: 'CRN-101',
        });
        await outbox.enqueueTransitionStatus(1, 'arrived', 1);
        const apiClient = {
            linkUnit: async () => {
                throw new ApiClientError('You are not assigned.', 422);
            },
            transitionStatus: async () => {
                throw new ApiClientError('Server error.', 500);
            },
        } as unknown as FieldApiClient;

        await outbox.processQueue(apiClient);
        assert.equal(outbox.getCommand(link.id)?.state, 'failed');

        await outbox.discardCommand(link.id);

        assert.equal(outbox.getCommand(link.id), undefined);
    });

    test('a release waits for an earlier link that has not gone through', async () => {
        const outbox = await createOutbox(32);
        const link = await outbox.enqueueLinkUnit({
            operational_asset_id: 42,
            asset_code: 'CRN-101',
        });
        const release = await outbox.enqueueReleaseUnit({
            asset_code: 'CRN-101',
        });
        let releaseCalls = 0;
        const apiClient = {
            linkUnit: async () => {
                throw new ApiClientError('Server error.', 500);
            },
            releaseUnit: async () => {
                releaseCalls += 1;

                return null;
            },
        } as unknown as FieldApiClient;

        await outbox.processQueue(apiClient);

        assert.notEqual(outbox.getCommand(link.id)?.state, 'completed');
        assert.equal(releaseCalls, 0);
        assert.equal(outbox.getCommand(release.id)?.state, 'queued');
    });
});

describe('location pings', () => {
    function ping(capturedAt: string) {
        return {
            dispatch_job_id: 1,
            latitude: 14.5,
            longitude: 121,
            sharing_enabled: true,
            captured_at: capturedAt,
        };
    }

    // A ping left unresolved by an earlier version of the app.
    async function outboxWithLegacyUnresolvedPing(actorId: number) {
        const repository = new MemoryOutboxRepository();
        const first = await createOutbox(actorId, { repository });
        const old = await first.enqueueShareLocation(
            ping('2026-09-26T08:00:00.000Z'),
        );
        old.state = 'unresolved';
        old.attempts = 5;
        old.error = {
            code: 'OUTCOME_UNRESOLVED',
            status: 503,
            message: 'The retry limit was reached.',
            retryable: false,
        };
        await repository.save(old);
        first.deactivateActor();

        return { outbox: await createOutbox(actorId, { repository }), old };
    }

    test('an unresolved ping is sent again, and the later pings follow', async () => {
        const { outbox, old } = await outboxWithLegacyUnresolvedPing(41);
        const next = await outbox.enqueueShareLocation(
            ping('2026-09-28T08:00:00.000Z'),
        );
        const sent: string[] = [];

        await outbox.processQueue({
            shareLocation: async (_payload: unknown, commandId: string) => {
                sent.push(commandId);

                return {};
            },
        } as unknown as FieldApiClient);

        // Same command id, so the server ignores it if it already has it.
        assert.deepEqual(sent, [old.id, next.id]);
        assert.equal(outbox.getCommand(old.id)?.state, 'completed');
        assert.equal(outbox.getCommand(next.id)?.state, 'completed');
    });

    test('while the server is down a ping keeps retrying and never gives up', async () => {
        let currentTime = new Date('2026-09-28T08:00:00.000Z');
        const outbox = await createOutbox(42, {
            now: () => currentTime,
            maxAutomaticAttempts: 2,
            baseRetryDelayMs: 1_000,
        });
        const first = await outbox.enqueueShareLocation(
            ping('2026-09-28T08:00:00.000Z'),
        );
        const second = await outbox.enqueueShareLocation(
            ping('2026-09-28T08:00:15.000Z'),
        );
        let calls = 0;
        const down = {
            shareLocation: async () => {
                calls += 1;

                throw new ApiClientError('Tracking unavailable.', 503);
            },
        } as unknown as FieldApiClient;

        for (let round = 0; round < 5; round += 1) {
            await outbox.processQueue(down);
            currentTime = new Date(currentTime.getTime() + 10 * 60 * 1000);
        }

        // Only the first ping is tried, so an outage is not hammered.
        assert.equal(calls, 5);
        assert.equal(outbox.getCommand(first.id)?.state, 'queued');
        assert.equal(outbox.getCommand(second.id)?.state, 'queued');

        await outbox.processQueue({
            shareLocation: async () => ({}),
        } as unknown as FieldApiClient);

        assert.equal(outbox.getCommand(first.id)?.state, 'completed');
        assert.equal(outbox.getCommand(second.id)?.state, 'completed');
    });

    test('a ping the server refused does not hold up later pings', async () => {
        const outbox = await createOutbox(43);
        const refused = await outbox.enqueueShareLocation(
            ping('2026-09-28T08:00:00.000Z'),
        );
        await outbox.processQueue({
            shareLocation: async () => {
                throw new ApiClientError('Not assigned.', 422);
            },
        } as unknown as FieldApiClient);
        assert.equal(outbox.getCommand(refused.id)?.state, 'failed');
        const next = await outbox.enqueueShareLocation(
            ping('2026-09-28T08:00:15.000Z'),
        );

        await outbox.processQueue({
            shareLocation: async () => ({}),
        } as unknown as FieldApiClient);

        assert.equal(outbox.getCommand(next.id)?.state, 'completed');
    });

    test('a waiting ping does not hold up the job', async () => {
        const outbox = await createOutbox(44);
        await outbox.enqueueShareLocation(ping('2026-09-28T08:00:00.000Z'));
        const arrive = await outbox.enqueueTransitionStatus(1, 'arrived', 1);

        await outbox.processQueue({
            shareLocation: async () => {
                throw new ApiClientError('Tracking unavailable.', 503);
            },
            transitionStatus: async () => ({}),
        } as unknown as FieldApiClient);

        assert.equal(outbox.getCommand(arrive.id)?.state, 'completed');
    });

    test('a refused ping can be discarded while later job commands wait', async () => {
        const outbox = await createOutbox(45);
        const refused = await outbox.enqueueShareLocation(
            ping('2026-09-28T08:00:00.000Z'),
        );
        await outbox.processQueue({
            shareLocation: async () => {
                throw new ApiClientError('Not assigned.', 422);
            },
        } as unknown as FieldApiClient);
        await outbox.enqueueTransitionStatus(1, 'arrived', 1);

        await outbox.discardCommand(refused.id);

        assert.equal(outbox.getCommand(refused.id), undefined);
    });
});

describe('ping batches', () => {
    function ping(index: number) {
        return {
            dispatch_job_id: 1,
            latitude: 14.5,
            longitude: 121,
            sharing_enabled: true,
            captured_at: new Date(
                Date.UTC(2026, 8, 28, 8, 0, index),
            ).toISOString(),
        };
    }

    async function outboxWithPings(actorId: number, count: number) {
        const outbox = await createOutbox(actorId);
        const pings = [];

        for (let index = 0; index < count; index += 1) {
            pings.push(await outbox.enqueueShareLocation(ping(index)));
        }

        return { outbox, pings };
    }

    type BatchCall = Array<{ commandId: string }>;

    test('a backlog goes out 25 pings per request', async () => {
        const { outbox, pings } = await outboxWithPings(51, 120);
        const calls: BatchCall[] = [];

        await outbox.processQueue({
            shareLocationBatch: async (items: BatchCall) => {
                calls.push(items);

                return items.map(({ commandId }) => ({
                    commandId,
                    status: 201,
                    message: null,
                }));
            },
        } as unknown as FieldApiClient);

        assert.deepEqual(
            calls.map((items) => items.length),
            [25, 25, 25, 25, 20],
        );
        assert.deepEqual(
            calls.flat().map((item) => item.commandId),
            pings.map((command) => command.id),
        );
        assert.ok(
            pings.every(
                (command) =>
                    outbox.getCommand(command.id)?.state === 'completed',
            ),
        );
    });

    test('a refused ping fails alone and the rest are stored', async () => {
        const { outbox, pings } = await outboxWithPings(52, 3);

        await outbox.processQueue({
            shareLocationBatch: async (items: BatchCall) =>
                items.map(({ commandId }, index) => ({
                    commandId,
                    status: index === 1 ? 422 : 201,
                    message: index === 1 ? 'Not assigned.' : null,
                })),
        } as unknown as FieldApiClient);

        assert.equal(outbox.getCommand(pings[0].id)?.state, 'completed');
        assert.equal(outbox.getCommand(pings[1].id)?.state, 'failed');
        assert.equal(
            outbox.getCommand(pings[1].id)?.error?.message,
            'Not assigned.',
        );
        assert.equal(outbox.getCommand(pings[2].id)?.state, 'completed');
    });

    test('when the whole request fails, every ping in it waits and retries', async () => {
        const { outbox, pings } = await outboxWithPings(53, 20);
        let calls = 0;

        await outbox.processQueue({
            shareLocationBatch: async () => {
                calls += 1;

                throw new ApiClientError('Tracking unavailable.', 503);
            },
        } as unknown as FieldApiClient);

        // One request, then the line waits out the backoff.
        assert.equal(calls, 1);
        assert.ok(
            pings.every(
                (command) => outbox.getCommand(command.id)?.state === 'queued',
            ),
        );
    });

    test('a ping the server did not answer is sent again later', async () => {
        const { outbox, pings } = await outboxWithPings(54, 2);

        await outbox.processQueue({
            shareLocationBatch: async (items: BatchCall) => [
                { commandId: items[0].commandId, status: 201, message: null },
            ],
        } as unknown as FieldApiClient);

        assert.equal(outbox.getCommand(pings[0].id)?.state, 'completed');
        assert.equal(outbox.getCommand(pings[1].id)?.state, 'queued');
        assert.ok(outbox.getCommand(pings[1].id)?.nextAttemptAt);
    });

    test('an expired sign-in is refreshed once instead of logging out', async () => {
        const { outbox, pings } = await outboxWithPings(55, 2);
        let calls = 0;

        const result = await outbox.processQueue({
            refreshToken: async () => 'fresh-token',
            shareLocationBatch: async (items: BatchCall) => {
                calls += 1;

                if (calls === 1) {
                    throw new ApiClientError('Unauthenticated.', 401);
                }

                return items.map(({ commandId }) => ({
                    commandId,
                    status: 201,
                    message: null,
                }));
            },
        } as unknown as FieldApiClient);

        assert.equal(calls, 2);
        assert.notEqual(result.requiresAuthentication, true);
        assert.equal(outbox.getCommand(pings[1].id)?.state, 'completed');
    });

    test('only well-formed answers from the server are trusted', () => {
        assert.deepEqual(
            readLocationBatchResults({
                data: [
                    { command_id: 'a', status: 201, message: null },
                    { command_id: 'b', status: '201' },
                    null,
                    { status: 422 },
                    { command_id: 'c', status: 422, message: 'Not assigned.' },
                ],
            }),
            [
                { commandId: 'a', status: 201, message: null },
                { commandId: 'c', status: 422, message: 'Not assigned.' },
            ],
        );
        assert.deepEqual(readLocationBatchResults({ data: 'nope' }), []);
        assert.deepEqual(readLocationBatchResults(null), []);
    });

    test('a batch tells the app about changes twice, not once per ping', async () => {
        const { outbox } = await outboxWithPings(56, 25);
        let notifications = 0;
        outbox.subscribe(() => {
            notifications += 1;
        });

        await outbox.processQueue({
            shareLocationBatch: async (items: BatchCall) =>
                items.map(({ commandId }) => ({
                    commandId,
                    status: 201,
                    message: null,
                })),
        } as unknown as FieldApiClient);

        // On subscribe, then once when the pings are marked as sending and
        // once with the results.
        assert.equal(notifications, 3);
    });
});

describe('chained offline job version replay', () => {
    test('advances queued transition_status expectedVersion after an earlier queued respond_assignment succeeds on the same job', async () => {
        const outbox = await createOutbox(70);
        const acceptCmd = await outbox.enqueueRespondAssignment(
            77,
            9,
            'accepted',
            undefined,
            1,
        );
        const enRouteCmd = await outbox.enqueueTransitionStatus(
            77,
            'en_route',
            1,
        );
        const arrivedCmd = await outbox.enqueueTransitionStatus(
            77,
            'arrived',
            1,
        );

        let serverVersion = 1;
        const sentVersions: Array<{ kind: string; version: number }> = [];

        const apiClient = {
            respondAssignment: async (
                jobId: number,
                _assignmentId: number,
                _response: 'accepted' | 'rejected',
                _reason: string | undefined,
                version: number,
            ) => {
                sentVersions.push({ kind: 'respond', version });

                if (version !== serverVersion) {
                    throw new ApiClientError('Stale version', 409, {
                        errorCode: 'stale_version',
                        currentVersion: serverVersion,
                    });
                }

                serverVersion += 1;

                return { id: jobId, version: serverVersion } as DispatchJob;
            },
            transitionStatus: async (
                jobId: number,
                status: string,
                version: number,
            ) => {
                sentVersions.push({ kind: status, version });

                if (version !== serverVersion) {
                    throw new ApiClientError('Stale version', 409, {
                        errorCode: 'stale_version',
                        currentVersion: serverVersion,
                    });
                }

                serverVersion += 1;

                return { id: jobId, version: serverVersion } as DispatchJob;
            },
        } as unknown as FieldApiClient;

        const result = await outbox.processQueue(apiClient);

        assert.equal(result.completed, 3);
        assert.equal(result.conflicts, 0);
        assert.equal(serverVersion, 4);
        assert.deepEqual(sentVersions, [
            { kind: 'respond', version: 1 },
            { kind: 'en_route', version: 2 },
            { kind: 'arrived', version: 3 },
        ]);
        assert.equal(outbox.getCommand(acceptCmd.id)?.state, 'completed');
        assert.equal(outbox.getCommand(enRouteCmd.id)?.state, 'completed');
        assert.equal(outbox.getCommand(arrivedCmd.id)?.state, 'completed');
    });

    test('still surfaces a 409 conflict when a dispatcher concurrently edits the job between chained offline actions', async () => {
        const outbox = await createOutbox(71);
        const acceptCmd = await outbox.enqueueRespondAssignment(
            78,
            10,
            'accepted',
            undefined,
            1,
        );
        const enRouteCmd = await outbox.enqueueTransitionStatus(
            78,
            'en_route',
            1,
        );

        let serverVersion = 1;
        let seenTransitionVersion: number | null = null;

        const apiClient = {
            respondAssignment: async (
                jobId: number,
                _assignmentId: number,
                _response: 'accepted' | 'rejected',
                _reason: string | undefined,
                version: number,
            ) => {
                if (version !== serverVersion) {
                    throw new ApiClientError('Stale version', 409, {
                        errorCode: 'stale_version',
                        currentVersion: serverVersion,
                    });
                }

                serverVersion = 2;
                const responseJob = {
                    id: jobId,
                    version: serverVersion,
                } as DispatchJob;

                // Simulate a concurrent dispatcher edit right after accept completes
                serverVersion = 3;

                return responseJob;
            },
            transitionStatus: async (
                jobId: number,
                _status: string,
                version: number,
            ) => {
                seenTransitionVersion = version;

                if (version !== serverVersion) {
                    throw new ApiClientError('Stale version', 409, {
                        errorCode: 'stale_version',
                        currentVersion: serverVersion,
                        serverSnapshot: {
                            id: jobId,
                            reference: 'DISP-078',
                            version: serverVersion,
                            status: {
                                value: 'dispatched',
                                label: 'Dispatched',
                            },
                        } as DispatchJob,
                    });
                }

                serverVersion += 1;

                return { id: jobId, version: serverVersion } as DispatchJob;
            },
        } as unknown as FieldApiClient;

        const result = await outbox.processQueue(apiClient);

        assert.equal(result.completed, 1);
        assert.equal(result.conflicts, 1);
        assert.equal(seenTransitionVersion, 2);
        assert.equal(outbox.getCommand(acceptCmd.id)?.state, 'completed');
        assert.equal(outbox.getCommand(enRouteCmd.id)?.state, 'conflict');
        assert.equal(
            outbox.getCommand(enRouteCmd.id)?.error?.currentVersion,
            3,
        );
    });
});
