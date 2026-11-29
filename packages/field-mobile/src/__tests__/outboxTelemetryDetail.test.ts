import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { projectOutbox } from '../services/outboxProjection';
import type { OutboxCommand } from '../types/index';

const NOW = Date.parse('2026-11-05T08:00:00.000Z');

function ping(overrides: Partial<OutboxCommand> = {}): OutboxCommand {
    return {
        id: 'ping-1',
        type: 'share_location',
        actorId: 101,
        payload: { latitude: 14.5995, longitude: 120.9842 },
        payloadHash: 'hash-ping',
        priority: 'ordinary',
        attempts: 0,
        state: 'queued',
        createdAt: '2026-11-05T07:00:00.000Z',
        updatedAt: '2026-11-05T07:00:00.000Z',
        ...overrides,
    };
}

function retryingPing(
    id: string,
    seconds: number,
    code: string,
): OutboxCommand {
    return ping({
        id,
        attempts: 2,
        nextAttemptAt: new Date(NOW + seconds * 1000).toISOString(),
        error: { code, message: 'x', retryable: true },
    });
}

function detailOf(commands: OutboxCommand[], isOnline: boolean | null) {
    return projectOutbox(commands, isOnline, true, NOW).sections.telemetry
        ?.detail;
}

describe('Background GPS group says why pings are waiting', () => {
    test('a ping that has not been tried yet is ready to send', () => {
        assert.match(
            detailOf([ping()], true) ?? '',
            /ready to send.*next sync/i,
        );
    });

    test('says the phone is waiting for signal when offline', () => {
        assert.match(detailOf([ping()], false) ?? '', /waiting for signal/i);
    });

    test('says a ping is being sent right now', () => {
        assert.match(
            detailOf([ping({ state: 'syncing' })], true) ?? '',
            /sending now/i,
        );
    });

    test('explains a server that could not be reached and when it retries', () => {
        const detail = detailOf(
            [retryingPing('a', 30, 'NETWORK_RETRY_SCHEDULED')],
            true,
        );

        assert.match(detail ?? '', /could not be reached/i);
        assert.match(detail ?? '', /30s/);
    });

    test('uses the soonest retry and shows minutes for longer waits', () => {
        const detail = detailOf(
            [
                retryingPing('a', 300, 'NETWORK_TIMEOUT'),
                retryingPing('b', 90, 'NETWORK_TIMEOUT'),
            ],
            true,
        );

        assert.match(detail ?? '', /2 min/);
    });

    test('explains a rate limit separately from an unreachable server', () => {
        const detail = detailOf([retryingPing('a', 20, 'RATE_LIMITED')], true);

        assert.match(detail ?? '', /slow down/i);
        assert.doesNotMatch(detail ?? '', /could not be reached/i);
    });

    test('says how many pings the server refused', () => {
        const refused = [1, 2, 3].map((n) =>
            ping({
                id: `refused-${n}`,
                state: 'failed',
                error: {
                    code: 'VALIDATION_FAILED',
                    message: 'x',
                    retryable: false,
                },
            }),
        );

        assert.match(detailOf(refused, true) ?? '', /3 pings refused/i);
    });

    test('says one refused ping in the singular', () => {
        const detail = detailOf(
            [
                ping({
                    id: 'refused-1',
                    state: 'failed',
                    error: {
                        code: 'VALIDATION_FAILED',
                        message: 'x',
                        retryable: false,
                    },
                }),
            ],
            true,
        );

        assert.match(detail ?? '', /1 ping refused/i);
    });

    test('reports both a retry and refused pings', () => {
        const detail = detailOf(
            [
                retryingPing('a', 30, 'NETWORK_RETRY_SCHEDULED'),
                ping({
                    id: 'refused-1',
                    state: 'failed',
                    error: {
                        code: 'VALIDATION_FAILED',
                        message: 'x',
                        retryable: false,
                    },
                }),
            ],
            true,
        );

        assert.match(detail ?? '', /could not be reached/i);
        assert.match(detail ?? '', /1 ping refused/i);
    });
});
