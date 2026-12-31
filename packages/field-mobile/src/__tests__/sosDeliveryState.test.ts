import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
    deriveSosDeliveryState,
    deriveSosRepeatPress,
    findLatestSosCommand,
} from '../navigation/sosDeliveryState';
import type { SosDeliveryContext } from '../navigation/sosDeliveryState';
import type {
    OutboxCommand,
    OutboxCommandState,
    SosIncident,
} from '../types/index';

const PRESSED_AT = '2026-12-31T06:05:00.400Z';

const sos = (
    state: OutboxCommandState,
    overrides: Partial<OutboxCommand> = {},
): OutboxCommand => ({
    id: 'sos-1',
    type: 'activate_sos',
    actorId: 1,
    payload: { device_activated_at: PRESSED_AT },
    payloadHash: 'hash',
    priority: 'emergency',
    attempts: 1,
    state,
    createdAt: PRESSED_AT,
    updatedAt: PRESSED_AT,
    ...overrides,
});

const incident = (overrides: Partial<SosIncident> = {}): SosIncident => ({
    id: 'incident-1',
    category: 'unclassified',
    status: 'active',
    delivery_state: 'delivered',
    device_activated_at: '2026-12-31T06:00:00Z',
    ...overrides,
});

const derive = (context: Partial<SosDeliveryContext>) =>
    deriveSosDeliveryState({
        activeIncident: null,
        isResolvedPendingAck: false,
        isActivating: false,
        latestCommand: undefined,
        clearedCommandId: null,
        isOnline: true,
        ...context,
    });

const retry = {
    code: 'NETWORK_RETRY_SCHEDULED',
    message: 'Connection unavailable.',
    retryable: true,
};

describe('SOS delivery state', () => {
    test('only looks ready when there is no alert to report', () => {
        assert.equal(derive({}), 'preparing');

        for (const state of ['completed', 'failed'] as const) {
            assert.equal(
                derive({
                    latestCommand: sos(state),
                    clearedCommandId: 'sos-1',
                }),
                'preparing',
            );
        }
    });

    test('an alert with an unknown outcome never looks ready or delivered', () => {
        for (const state of ['unresolved', 'conflict'] as const) {
            assert.equal(
                derive({
                    latestCommand: sos(state),
                    clearedCommandId: 'sos-1',
                }),
                'unresolved',
            );
        }
    });

    test('follows an alert on its way', () => {
        const waiting = sos('queued', { error: retry });

        assert.equal(derive({ latestCommand: sos('syncing') }), 'sending');
        assert.equal(derive({ latestCommand: waiting }), 'retrying');
        assert.equal(
            derive({ latestCommand: waiting, isOnline: false }),
            'not_delivered_offline',
        );
        assert.equal(derive({ latestCommand: sos('completed') }), 'delivered');
        assert.equal(derive({ latestCommand: sos('failed') }), 'failed');
        assert.equal(derive({ latestCommand: sos('expired') }), 'expired');
    });

    test('the open incident, a closed one and a new press come before the last command', () => {
        const latestCommand = sos('expired');

        assert.equal(
            derive({ latestCommand, activeIncident: incident() }),
            'delivered',
        );
        assert.equal(
            derive({ latestCommand, isResolvedPendingAck: true }),
            'resolved',
        );
        assert.equal(derive({ latestCommand, isActivating: true }), 'sending');
    });
});

describe('Pressing SOS again', () => {
    test('says where the newest press stands', () => {
        const press = (state: OutboxCommandState, isOnline = true) =>
            deriveSosRepeatPress(incident(), sos(state), isOnline)?.state;

        assert.equal(press('completed'), 'sent');
        assert.equal(press('syncing'), 'sending');
        assert.equal(press('queued'), 'sending');
        assert.equal(press('queued', false), 'saved');

        for (const state of [
            'expired',
            'unresolved',
            'failed',
            'conflict',
        ] as const) {
            assert.equal(press(state), 'unconfirmed');
        }
    });

    test('is not claimed for the press that opened the alert, or a closed alert', () => {
        assert.equal(
            deriveSosRepeatPress(
                incident({ device_activated_at: '2026-12-31T06:05:00Z' }),
                sos('completed'),
                true,
            ),
            null,
        );
        assert.equal(
            deriveSosRepeatPress(
                incident({ status: 'cancelled' }),
                sos('completed'),
                true,
            ),
            null,
        );
        assert.equal(deriveSosRepeatPress(null, sos('queued'), true), null);
        assert.equal(deriveSosRepeatPress(incident(), undefined, true), null);
    });

    test('looks at the newest press', () => {
        const older = sos('expired', {
            id: 'sos-0',
            createdAt: '2026-12-31T05:00:00.000Z',
        });

        assert.equal(findLatestSosCommand([older, sos('queued')])?.id, 'sos-1');
        assert.equal(findLatestSosCommand([]), undefined);
    });
});
