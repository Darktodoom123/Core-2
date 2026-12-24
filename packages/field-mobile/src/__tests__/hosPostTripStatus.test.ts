import assert from 'node:assert/strict';
import test from 'node:test';
import { postTripDoneThisShift } from '../screens/hos/hos-post-trip-status.js';
import type { OutboxCommand } from '../types/index.js';

const SHIFT_START = '2026-09-27T06:00:00+08:00';

function dvirCommand(overrides: Partial<OutboxCommand> = {}): OutboxCommand {
    return {
        id: 'cmd-1',
        actorId: 7,
        type: 'submit_dvir',
        payload: { inspection_type: 'post_trip', asset_code: 'CRN-101' },
        payloadHash: 'hash',
        state: 'queued',
        createdAt: '2026-09-27T17:00:00+08:00',
        updatedAt: '2026-09-27T17:00:00+08:00',
        attempts: 0,
        ...overrides,
    };
}

const base = {
    assetCode: 'CRN-101',
    shiftStartedAt: SHIFT_START,
    serverInspections: [],
    outboxCommands: [],
};

test('nothing recorded means the post-trip is still needed', () => {
    assert.equal(postTripDoneThisShift(base), false);
});

test('a post-trip the server has from this shift counts, e.g. done on another phone', () => {
    assert.equal(
        postTripDoneThisShift({
            ...base,
            serverInspections: [
                {
                    type: 'post_trip',
                    asset_code: 'CRN-101',
                    completed_at: '2026-09-27T16:30:00+08:00',
                },
            ],
        }),
        true,
    );
});

test('a post-trip from an earlier shift, a pre-trip, or another unit does not count', () => {
    assert.equal(
        postTripDoneThisShift({
            ...base,
            serverInspections: [
                {
                    type: 'post_trip',
                    asset_code: 'CRN-101',
                    completed_at: '2026-09-26T17:00:00+08:00',
                },
                {
                    type: 'pre_trip',
                    asset_code: 'CRN-101',
                    completed_at: '2026-09-27T06:10:00+08:00',
                },
                {
                    type: 'post_trip',
                    asset_code: 'CRN-202',
                    completed_at: '2026-09-27T16:30:00+08:00',
                },
            ],
        }),
        false,
    );
});

test('a post-trip saved on this phone and waiting to send or completed counts after a restart', () => {
    assert.equal(
        postTripDoneThisShift({ ...base, outboxCommands: [dvirCommand()] }),
        true,
    );
    assert.equal(
        postTripDoneThisShift({
            ...base,
            outboxCommands: [dvirCommand({ state: 'syncing' })],
        }),
        true,
    );
    assert.equal(
        postTripDoneThisShift({
            ...base,
            outboxCommands: [dvirCommand({ state: 'completed' })],
        }),
        true,
    );
});

test('a post-trip that failed, was rejected, or expired does not count', () => {
    assert.equal(
        postTripDoneThisShift({
            ...base,
            outboxCommands: [dvirCommand({ state: 'failed' })],
        }),
        false,
    );
    assert.equal(
        postTripDoneThisShift({
            ...base,
            outboxCommands: [
                dvirCommand({ state: 'conflict' }),
                dvirCommand({ state: 'expired' }),
                dvirCommand({ state: 'unresolved' }),
            ],
        }),
        false,
    );
});

test('after a release and re-link, a post-trip from before the re-link does not count', () => {
    const earlier = {
        type: 'post_trip',
        asset_code: 'CRN-101',
        completed_at: '2026-09-27T12:00:00+08:00',
    };
    const relinkedAt = '2026-09-27T13:00:00+08:00';

    assert.equal(
        postTripDoneThisShift({
            ...base,
            linkedAt: relinkedAt,
            serverInspections: [earlier],
            outboxCommands: [
                dvirCommand({ createdAt: '2026-09-27T12:00:00+08:00' }),
            ],
        }),
        false,
    );
    assert.equal(
        postTripDoneThisShift({
            ...base,
            linkedAt: relinkedAt,
            serverInspections: [
                { ...earlier, completed_at: '2026-09-27T17:00:00+08:00' },
            ],
        }),
        true,
    );
});

test('a link made before the shift started does not widen the window', () => {
    assert.equal(
        postTripDoneThisShift({
            ...base,
            linkedAt: '2026-09-26T07:00:00+08:00',
            serverInspections: [
                {
                    type: 'post_trip',
                    asset_code: 'CRN-101',
                    completed_at: '2026-09-26T17:00:00+08:00',
                },
            ],
        }),
        false,
    );
});

test('without a known unit or shift start it is never assumed done', () => {
    const outboxCommands = [dvirCommand()];
    assert.equal(
        postTripDoneThisShift({ ...base, assetCode: null, outboxCommands }),
        false,
    );
    assert.equal(
        postTripDoneThisShift({
            ...base,
            shiftStartedAt: null,
            outboxCommands,
        }),
        false,
    );
});
