import type { OutboxCommand } from '../../types/index';
import { ApiClientError } from '../apiClient';
import { isLocationPing } from '../outboxDependencies';
import { transitionOutboxState } from '../outboxStateMachine';
import { OutboxEnqueueLayer } from './outboxEnqueueLayer';
import {
    isUncertainTransportError,
    maxRetryDelayMs,
    sosMaxRetryDelayMs,
} from './outboxShared';
import type { OutboxProcessResult } from './outboxShared';

export class OutboxSettlementLayer extends OutboxEnqueueLayer {
    protected async markCompleted(
        command: OutboxCommand,
        result: OutboxProcessResult,
    ): Promise<void> {
        transitionOutboxState(command, 'completed');
        command.stage = null;
        command.stageMessage = null;
        command.error = null;
        command.nextAttemptAt = null;
        command.completedAt = this.now().toISOString();
        this.lastSuccessfulSyncAt = command.completedAt;
        await this.persist(command);
        const activeOtherCommands = this.getCommands().filter(
            (c) => c.id !== command.id && c.state !== 'completed',
        );
        await this.cleanupCommandAttachments(command, activeOtherCommands);
        result.completed += 1;
    }

    /**
     * When a queued job mutation (`respond_assignment` or `transition_status`)
     * succeeds and returns a newer server `version`, advance subsequent
     * queued commands for the same job that shared the same pre-mutation
     * `expectedVersion` so offline-chained actions do not self-conflict.
     * Genuine concurrent edits on the server still return 409.
     */
    protected async advanceChainedJobVersions(
        completedCommand: OutboxCommand,
        priorExpectedVersion: number,
        nextServerVersion: number,
    ): Promise<void> {
        if (
            completedCommand.jobId === null ||
            completedCommand.jobId === undefined
        ) {
            return;
        }

        const completedCreatedAtMs = Date.parse(completedCommand.createdAt);

        for (const dependent of this.commands.values()) {
            if (
                dependent.id === completedCommand.id ||
                dependent.actorId !== completedCommand.actorId ||
                dependent.jobId !== completedCommand.jobId
            ) {
                continue;
            }

            if (
                dependent.type !== 'respond_assignment' &&
                dependent.type !== 'transition_status' &&
                dependent.type !== 'report_delay'
            ) {
                continue;
            }

            if (
                dependent.state !== 'queued' &&
                !(
                    dependent.state === 'failed' &&
                    dependent.error?.retryable === true
                )
            ) {
                continue;
            }

            const dependentCreatedAtMs = Date.parse(dependent.createdAt);
            const isLaterCommand =
                dependentCreatedAtMs > completedCreatedAtMs ||
                (dependentCreatedAtMs === completedCreatedAtMs &&
                    dependent.id.localeCompare(completedCommand.id) > 0);

            if (!isLaterCommand) {
                continue;
            }

            if (dependent.expectedVersion !== priorExpectedVersion) {
                continue;
            }

            dependent.expectedVersion = nextServerVersion;

            if (dependent.type === 'report_delay') {
                const hasMatchingVersion =
                    (typeof dependent.payload?.version === 'number' &&
                        dependent.payload.version === priorExpectedVersion) ||
                    (typeof dependent.payload?.job_version === 'number' &&
                        dependent.payload.job_version === priorExpectedVersion);

                if (hasMatchingVersion) {
                    const restPayload = { ...dependent.payload };
                    delete restPayload.job_version;
                    dependent.payload = {
                        ...restPayload,
                        version: nextServerVersion,
                    };
                }
            }

            dependent.payloadHash = await this.payloadHash(
                dependent.type,
                dependent.jobId,
                dependent.assignmentId,
                dependent.payload,
                nextServerVersion,
            );

            await this.persist(dependent);
        }
    }

    protected async handleExecutionFailure(
        command: OutboxCommand,
        error: unknown,
        result: OutboxProcessResult,
    ): Promise<void> {
        command.stage = null;
        command.stageMessage = null;

        if (error instanceof ApiClientError) {
            if (error.status === 409 || error.errorCode === 'stale_version') {
                transitionOutboxState(command, 'conflict');
                command.error = {
                    message:
                        error.message ||
                        'This command conflicts with newer server state.',
                    code: error.errorCode || 'stale_version',
                    currentVersion: error.currentVersion,
                    serverSnapshot: error.serverSnapshot,
                    retryable: false,
                };
                await this.persist(command);
                result.conflicts += 1;

                return;
            }

            if (error.status === 401) {
                transitionOutboxState(command, 'failed');
                const isAuthBlocked = this.refreshAttemptedCommands.has(
                    command.id,
                );
                command.error = {
                    code: isAuthBlocked
                        ? 'AUTH_BLOCKED'
                        : 'AUTHENTICATION_REQUIRED',
                    status: 401,
                    message: isAuthBlocked
                        ? 'Authentication token refresh failed. Sign in again to unblock queued commands.'
                        : 'Sign in again before reviewing queued commands.',
                    retryable: true,
                };
                await this.persist(command);
                result.failed += 1;
                result.requiresAuthentication = true;

                return;
            }

            if (error.status === 403) {
                transitionOutboxState(command, 'failed');
                const isAccountSuspended =
                    error.errorCode === 'account_suspended';
                command.error = {
                    code: 'AUTHORIZATION_DENIED',
                    status: 403,
                    message:
                        error.message ||
                        'This account is not authorized to replay the command.',
                    retryable: false,
                };
                await this.persist(command);
                result.failed += 1;

                if (isAccountSuspended) {
                    result.requiresAuthentication = true;
                }

                return;
            }

            if (error.status === 422) {
                transitionOutboxState(command, 'failed');
                command.error = {
                    code: error.errorCode || 'VALIDATION_FAILED',
                    status: 422,
                    message:
                        error.message ||
                        'The server rejected this command. Review or discard it.',
                    retryable: false,
                };
                await this.persist(command);
                result.failed += 1;

                return;
            }

            if (error.status === 426) {
                await this.deferRetry(
                    command,
                    result,
                    new ApiClientError(
                        error.message ||
                            'App update required before syncing this action.',
                        426,
                        {
                            errorCode: error.errorCode || 'APP_UPDATE_REQUIRED',
                            requestId: error.requestId,
                        },
                    ),
                );

                return;
            }

            if (error.status === 503 && error.errorCode === 'sos_disabled') {
                transitionOutboxState(command, 'failed');
                command.error = {
                    code: 'SOS_DISABLED',
                    status: 503,
                    message:
                        error.message || 'Emergency SOS is currently disabled.',
                    retryable: false,
                };
                await this.persist(command);
                result.failed += 1;

                return;
            }

            if (
                error.status === 408 ||
                error.status === 425 ||
                error.status === 429 ||
                error.isRateLimited ||
                error.status >= 500
            ) {
                await this.deferRetry(command, result, error);

                return;
            }

            transitionOutboxState(command, 'failed');
            command.error = {
                code: error.errorCode || `HTTP_${error.status}`,
                message: 'The server rejected this command.',
                retryable: false,
            };
            await this.persist(command);
            result.failed += 1;

            return;
        }

        await this.deferRetry(command, result, error);
    }

    protected async deferRetry(
        command: OutboxCommand,
        result: OutboxProcessResult,
        error?: unknown,
    ): Promise<void> {
        if (
            command.type === 'activate_sos' &&
            command.expiresAt &&
            Date.parse(command.expiresAt) <= this.now().getTime()
        ) {
            transitionOutboxState(command, 'expired');
            command.nextAttemptAt = null;
            command.error = {
                code: 'SOS_EXPIRED',
                message:
                    'Expired — not delivered. Start a new SOS if help is still needed.',
                retryable: false,
            };
            result.failed += 1;
            await this.persist(command);

            return;
        }

        // Resending a ping is harmless, so it backs off instead of giving up.
        if (
            command.attempts >= this.maxAutomaticAttempts &&
            !isLocationPing(command)
        ) {
            if (isUncertainTransportError(error)) {
                const errorObject =
                    typeof error === 'object' && error !== null
                        ? (error as Record<string, unknown>)
                        : undefined;
                const status =
                    error instanceof ApiClientError
                        ? error.status
                        : typeof errorObject?.status === 'number'
                          ? errorObject.status
                          : undefined;

                transitionOutboxState(command, 'unresolved');
                command.nextAttemptAt = null;
                command.error = {
                    code: 'OUTCOME_UNRESOLVED',
                    status,
                    message:
                        'The retry limit was reached after a timeout or connection loss. The original request may have reached central dispatch; reconcile it before changing or discarding its evidence.',
                    retryable: false,
                };
                result.failed += 1;
            } else {
                transitionOutboxState(command, 'failed');
                command.nextAttemptAt = null;
                command.error = {
                    code: 'RETRY_EXHAUSTED',
                    message:
                        'Automatic retry limit reached. Review or retry manually.',
                    retryable: true,
                };
                result.failed += 1;
            }
        } else {
            const calculatedDelay = Math.min(
                this.baseRetryDelayMs * 2 ** (command.attempts - 1),
                command.type === 'activate_sos'
                    ? sosMaxRetryDelayMs
                    : maxRetryDelayMs,
            );

            const errObj =
                typeof error === 'object' && error !== null
                    ? (error as Record<string, unknown>)
                    : undefined;

            const isRateLimited = Boolean(
                (error instanceof ApiClientError &&
                    (error.status === 429 || error.isRateLimited)) ||
                errObj?.status === 429 ||
                errObj?.isRateLimited === true,
            );

            const retryAfterSeconds =
                error instanceof ApiClientError
                    ? error.retryAfter
                    : typeof errObj?.retryAfter === 'number'
                      ? errObj.retryAfter
                      : typeof errObj?.retry_after === 'number'
                        ? errObj.retry_after
                        : undefined;

            const delay = isRateLimited
                ? Math.max(calculatedDelay, (retryAfterSeconds ?? 0) * 1000)
                : calculatedDelay;

            const errStatus =
                error instanceof ApiClientError
                    ? error.status
                    : typeof errObj?.status === 'number'
                      ? errObj.status
                      : undefined;
            const rawCode =
                error instanceof ApiClientError
                    ? error.errorCode
                    : typeof errObj?.code === 'string'
                      ? errObj.code
                      : undefined;
            const isTimeout =
                rawCode === 'TIMEOUT' ||
                rawCode === 'NETWORK_TIMEOUT' ||
                rawCode === 'GATEWAY_TIMEOUT' ||
                errStatus === 408 ||
                errStatus === 504;

            transitionOutboxState(command, 'queued');
            command.nextAttemptAt = new Date(
                this.now().getTime() + delay,
            ).toISOString();

            if (isRateLimited) {
                command.error = {
                    code: 'RATE_LIMITED',
                    status: errStatus,
                    message: `Rate limit reached. Retry scheduled in ${Math.round(delay / 1000)} seconds.`,
                    retryable: true,
                };
            } else if (isTimeout) {
                command.error = {
                    code: 'NETWORK_TIMEOUT',
                    status: errStatus,
                    message:
                        typeof errObj?.message === 'string'
                            ? errObj.message
                            : 'Network request timed out. This command will retry.',
                    retryable: true,
                };
            } else if (errStatus === 426) {
                command.error = {
                    code: rawCode || 'APP_UPDATE_REQUIRED',
                    status: 426,
                    message:
                        typeof errObj?.message === 'string' &&
                        errObj.message.trim() !== ''
                            ? errObj.message
                            : 'App update required before syncing this action.',
                    retryable: true,
                };
            } else {
                command.error = {
                    code: 'NETWORK_RETRY_SCHEDULED',
                    status: errStatus,
                    message:
                        typeof errObj?.message === 'string'
                            ? errObj.message
                            : 'Connection unavailable. This command will retry.',
                    retryable: true,
                };
            }

            result.deferred += 1;
        }

        await this.persist(command);
    }
}
