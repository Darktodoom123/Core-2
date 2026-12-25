import type {
    OutboxRepository,
    PayloadHasher,
} from '../../storage/outboxRepository';
import type { OutboxCommand } from '../../types/index';
import type { FieldApiClient } from '../apiClient';
import { ApiClientError } from '../apiClient';
import { isLocationPing, isUnitLinkCommand } from '../outboxDependencies';

export class OutboxCommandError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'OutboxCommandError';
    }
}

export type OutboxListener = (commands: OutboxCommand[]) => void;

export interface OutboxProcessResult {
    completed: number;
    conflicts: number;
    failed: number;
    deferred: number;
    requiresAuthentication: boolean;
}

export interface CommandOutboxOptions {
    repository?: OutboxRepository;
    hasher?: PayloadHasher;
    now?: () => Date;
    maxAutomaticAttempts?: number;
    baseRetryDelayMs?: number;
    sosRetryWindowMs?: number;
}

export const completedRetentionMs = 8 * 60 * 60 * 1000;
export const maxRetryDelayMs = 5 * 60 * 1000;
export const defaultSosRetryWindowMs = 15 * 60 * 1000;
export const sosMaxRetryDelayMs = 30 * 1000;

export async function createCommandId(): Promise<string> {
    if (
        typeof globalThis.crypto !== 'undefined' &&
        typeof globalThis.crypto.randomUUID === 'function'
    ) {
        return globalThis.crypto.randomUUID();
    }

    if (
        typeof globalThis.crypto === 'undefined' ||
        typeof globalThis.crypto.getRandomValues !== 'function'
    ) {
        const crypto = await import('expo-crypto');

        return crypto.randomUUID();
    }

    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) =>
        byte.toString(16).padStart(2, '0'),
    ).join('');

    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function commandScope(command: OutboxCommand): string {
    if (command.type === 'activate_sos') {
        return `sos:${command.id}`;
    }

    if (
        command.type === 'start_hos_shift' ||
        command.type === 'change_hos_duty_status' ||
        command.type === 'certify_hos_shift'
    ) {
        return `hos:${command.actorId}`;
    }

    // Link and release stay in order with each other, and a stuck job
    // command (e.g. a location ping) never holds up the unit link.
    if (isUnitLinkCommand(command)) {
        return `unit-link:${command.actorId}`;
    }

    // Pings run in their own line so they never wait on, or hold up, the
    // job's status and evidence commands.
    if (isLocationPing(command)) {
        return `location:${command.jobId ?? command.actorId}`;
    }

    return command.jobId === null || command.jobId === undefined
        ? `command:${command.id}`
        : `job:${command.jobId}`;
}

export function canRefreshToken(apiClient: FieldApiClient): boolean {
    const client = apiClient as unknown as { canRefreshToken?: () => boolean };

    return typeof client.canRefreshToken === 'function'
        ? client.canRefreshToken()
        : typeof apiClient.refreshToken === 'function';
}

export function emptyResult(): OutboxProcessResult {
    return {
        completed: 0,
        conflicts: 0,
        failed: 0,
        deferred: 0,
        requiresAuthentication: false,
    };
}

export function isUncertainTransportError(error: unknown): boolean {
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
    const code =
        error instanceof ApiClientError
            ? error.errorCode
            : typeof errorObject?.code === 'string'
              ? errorObject.code
              : undefined;
    const message =
        error instanceof Error
            ? error.message
            : typeof errorObject?.message === 'string'
              ? errorObject.message
              : String(error ?? '');

    if (
        [
            'TIMEOUT',
            'NETWORK_TIMEOUT',
            'GATEWAY_TIMEOUT',
            'ECONNRESET',
        ].includes(code ?? '') ||
        [408, 502, 503, 504].includes(status ?? 0)
    ) {
        return true;
    }

    const normalizedMessage = message.toLowerCase();

    return (
        normalizedMessage.includes('timeout') ||
        normalizedMessage.includes('timed out') ||
        normalizedMessage.includes('gateway') ||
        normalizedMessage.includes('network request failed') ||
        normalizedMessage.includes('connection reset') ||
        normalizedMessage.includes('econnreset')
    );
}

export function isActionableCommandState(
    state: OutboxCommand['state'],
): boolean {
    return (
        state === 'failed' ||
        state === 'conflict' ||
        state === 'unresolved' ||
        state === 'expired'
    );
}

export function isVerifiedServerRejection(command: OutboxCommand): boolean {
    if (command.state !== 'failed' || command.error?.retryable === true) {
        return false;
    }

    if (
        typeof command.error?.status === 'number' &&
        command.error.status >= 400 &&
        command.error.status < 500
    ) {
        return true;
    }

    return [
        'AUTHORIZATION_DENIED',
        'MALFORMED_COMMAND',
        'UNKNOWN_COMMAND_TYPE',
        'VALIDATION_FAILED',
        'UNPROCESSABLE_ENTITY',
        'LEGACY_RELEASE_DISALLOWED',
        'RETIRED_SAFETY_COMMAND',
        'SOS_DISABLED',
        'QUARANTINED',
    ].includes(command.error?.code ?? '');
}
