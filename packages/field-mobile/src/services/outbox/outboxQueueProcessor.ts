import type { OutboxCommand } from '../../types/index';
import type { FieldApiClient } from '../apiClient';
import {
    isLocationPing,
    pingCanBeResent,
    isSettledAside,
} from '../outboxDependencies';
import { collectPingBatch } from '../outboxPingBatch';
import { isCommandRetryable } from '../outboxProjection';
import { transitionOutboxState } from '../outboxStateMachine';
import { OutboxExecutionLayer } from './outboxExecutionLayer';
import { commandScope, emptyResult } from './outboxShared';
import type { OutboxProcessResult } from './outboxShared';

export class OutboxQueueProcessor extends OutboxExecutionLayer {
    public async processQueue(
        apiClient: FieldApiClient,
    ): Promise<OutboxProcessResult> {
        const result = emptyResult();
        const actorId = this.activeActorId;

        if (actorId === null) {
            return result;
        }

        if (this.processingActors.has(actorId)) {
            return this.sendWaitingSos(actorId, apiClient);
        }

        this.processingActors.add(actorId);
        const blockedScopes = new Set<string>();
        const sentInBatch = new Set<string>();

        try {
            await this.mergeFromStore();

            const ordered = this.getCommands().sort((left, right) => {
                const leftPriority = left.priority === 'emergency' ? 0 : 1;
                const rightPriority = right.priority === 'emergency' ? 0 : 1;

                return (
                    leftPriority - rightPriority ||
                    Date.parse(left.createdAt) - Date.parse(right.createdAt) ||
                    left.id.localeCompare(right.id)
                );
            });

            for (const command of ordered) {
                if (sentInBatch.has(command.id)) {
                    continue;
                }

                const scope = commandScope(command);

                if (pingCanBeResent(command)) {
                    transitionOutboxState(command, 'queued');
                    command.nextAttemptAt = null;
                    await this.persist(command);
                }

                if (command.state !== 'queued') {
                    if (isSettledAside(command)) {
                        continue;
                    }

                    if (
                        command.state === 'failed' ||
                        command.state === 'conflict' ||
                        command.state === 'unresolved' ||
                        command.state === 'syncing'
                    ) {
                        blockedScopes.add(scope);
                    }

                    continue;
                }

                if (await this.expireStaleSos(command, result)) {
                    continue;
                }

                if (blockedScopes.has(scope) || this.isBackingOff(command)) {
                    blockedScopes.add(scope);
                    result.deferred += 1;
                    continue;
                }

                if (
                    command.attempts >= this.maxAutomaticAttempts &&
                    !isLocationPing(command)
                ) {
                    transitionOutboxState(command, 'failed');
                    command.nextAttemptAt = null;
                    command.error = {
                        code: 'RETRY_EXHAUSTED',
                        message:
                            'Automatic retry limit reached. Review or retry manually.',
                        retryable: true,
                    };
                    await this.persist(command);
                    result.failed += 1;
                    blockedScopes.add(scope);
                    continue;
                }

                // A backlog of pings goes out many per request.
                let batch =
                    isLocationPing(command) &&
                    typeof apiClient.shareLocationBatch === 'function'
                        ? collectPingBatch(
                              command,
                              ordered,
                              commandScope,
                              this.now().getTime(),
                          )
                        : [command];

                batch.forEach((item) => sentInBatch.add(item.id));

                // The screen and the background task share one store; only
                // the instance that wins the claim may send a command.
                batch = await this.claimBatch(actorId, batch);

                if (batch.length === 0) {
                    blockedScopes.add(scope);
                    continue;
                }

                if (batch.length > 1) {
                    await this.sendPingBatch(batch, apiClient, result);
                } else {
                    await this.executeCommand(batch[0], apiClient, result);
                }

                if (result.requiresAuthentication) {
                    break;
                }

                if (
                    batch.some((item) => {
                        const state = this.commands.get(item.id);

                        return (
                            state?.state !== 'completed' &&
                            !(state && isSettledAside(state))
                        );
                    })
                ) {
                    blockedScopes.add(scope);
                }
            }

            return result;
        } finally {
            this.processingActors.delete(actorId);
        }
    }

    /**
     * Sends SOS alerts beside a run that is already busy. That run works from
     * the list it started with, and one photo upload can take minutes, so an
     * emergency never waits for it. The store's claim keeps each alert to a
     * single send.
     */
    private async sendWaitingSos(
        actorId: number,
        apiClient: FieldApiClient,
    ): Promise<OutboxProcessResult> {
        const result = emptyResult();
        const waiting = this.getCommands().filter(
            (command) =>
                command.type === 'activate_sos' &&
                command.state === 'queued' &&
                command.attempts < this.maxAutomaticAttempts,
        );

        for (const command of waiting) {
            if (await this.expireStaleSos(command, result)) {
                continue;
            }

            if (this.isBackingOff(command)) {
                result.deferred += 1;
                continue;
            }

            const [claimed] = await this.claimBatch(actorId, [command]);

            if (claimed) {
                await this.executeCommand(claimed, apiClient, result);
            }
        }

        return result;
    }

    /**
     * Marks SOS alerts that ran out of time without sending anything, so a
     * phone with no signal stops saying that they will still go out.
     */
    public async expireOverdueSos(): Promise<void> {
        const actorId = this.activeActorId;

        // A run that is busy checks the time limit itself before it sends.
        if (actorId === null || this.processingActors.has(actorId)) {
            return;
        }

        this.processingActors.add(actorId);

        try {
            await this.mergeFromStore();

            for (const command of this.getCommands()) {
                if (command.state === 'queued') {
                    await this.expireStaleSos(command, emptyResult());
                }
            }
        } finally {
            this.processingActors.delete(actorId);
        }
    }

    private async expireStaleSos(
        command: OutboxCommand,
        result: OutboxProcessResult,
    ): Promise<boolean> {
        if (
            command.type !== 'activate_sos' ||
            !command.expiresAt ||
            Date.parse(command.expiresAt) > this.now().getTime()
        ) {
            return false;
        }

        transitionOutboxState(command, 'expired');
        command.nextAttemptAt = null;
        command.error = {
            code: 'SOS_EXPIRED',
            message:
                'Expired — not delivered. Start a new SOS if help is still needed.',
            retryable: false,
        };
        await this.persist(command);
        result.failed += 1;

        return true;
    }

    private isBackingOff(command: OutboxCommand): boolean {
        return (
            command.nextAttemptAt !== null &&
            command.nextAttemptAt !== undefined &&
            Date.parse(command.nextAttemptAt) > this.now().getTime()
        );
    }

    public async retryCommand(
        commandId: string,
        apiClient: FieldApiClient,
    ): Promise<OutboxProcessResult> {
        const result = emptyResult();
        const command = this.commands.get(commandId);

        if (
            !command ||
            command.actorId !== this.activeActorId ||
            !isCommandRetryable(command, { allowAuthRequired: true })
        ) {
            return result;
        }

        // Respect active backoff / Retry-After schedule
        if (
            command.nextAttemptAt &&
            Date.parse(command.nextAttemptAt) > this.now().getTime()
        ) {
            result.deferred += 1;

            return result;
        }

        const actorId = command.actorId;

        if (this.processingActors.has(actorId)) {
            return result;
        }

        // Acquire processing mutex immediately before any async yield to prevent concurrent tap races
        this.processingActors.add(actorId);

        try {
            transitionOutboxState(command, 'queued');
            command.error = null;
            command.nextAttemptAt = null;
            await this.persist(command);

            // If there are earlier uncompleted commands for the same job, execute via processQueue
            // to preserve strict dependency ordering
            if (command.jobId !== null && command.jobId !== undefined) {
                const hasEarlierPending = this.getCommands().some(
                    (c) =>
                        c.jobId === command.jobId &&
                        c.id !== command.id &&
                        (Date.parse(c.createdAt) <
                            Date.parse(command.createdAt) ||
                            (Date.parse(c.createdAt) ===
                                Date.parse(command.createdAt) &&
                                c.id.localeCompare(command.id) < 0)) &&
                        c.state !== 'completed',
                );

                if (hasEarlierPending) {
                    this.processingActors.delete(actorId);

                    return this.processQueue(apiClient);
                }
            }

            const claimed = await this.claimBatch(actorId, [command]);

            if (claimed.length === 0) {
                return result;
            }

            await this.executeCommand(claimed[0], apiClient, result);

            return result;
        } finally {
            this.processingActors.delete(actorId);
        }
    }

    public async retryAllEligible(
        apiClient: FieldApiClient,
    ): Promise<OutboxProcessResult> {
        const actorId = this.activeActorId;

        if (actorId === null || this.processingActors.has(actorId)) {
            return emptyResult();
        }

        this.processingActors.add(actorId);

        try {
            const nowMs = this.now().getTime();

            for (const command of this.getCommands()) {
                if (
                    command.state === 'failed' &&
                    isCommandRetryable(command, { allowAuthRequired: false }) &&
                    (!command.nextAttemptAt ||
                        Date.parse(command.nextAttemptAt) <= nowMs)
                ) {
                    transitionOutboxState(command, 'queued');
                    command.error = null;
                    command.nextAttemptAt = null;
                    await this.persist(command);
                }
            }
        } finally {
            this.processingActors.delete(actorId);
        }

        return this.processQueue(apiClient);
    }
}
