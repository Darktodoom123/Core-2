import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { FieldApiClient } from '../services/apiClient';
import { ApiClientError } from '../services/apiClient';
import {
    buildClientVersionTag,
    canPromptOrApplyUpdate,
    CLIENT_VERSION_TAG_MAX_LENGTH,
    DEFAULT_UPDATE_CHECK_THROTTLE_MS,
    formatUpdateChannelLabel,
    getAppUpdateDiagnostics,
    shouldCheckForUpdate,
} from '../services/appUpdates';
import type { AppUpdateDiagnostics } from '../services/appUpdates';
import { CommandOutboxManager } from '../services/commandOutbox';
import {
    canonicalJson,
    MemoryOutboxRepository,
} from '../storage/outboxRepository';
import type { PayloadHasher } from '../storage/outboxRepository';

const testHasher: PayloadHasher = {
    hash: async (envelope) => canonicalJson(envelope),
};

describe('appUpdates pure helpers and Node runtime safety', () => {
    test('getAppUpdateDiagnostics returns safe defaults outside React Native without throwing', () => {
        const diagnostics = getAppUpdateDiagnostics();

        assert.equal(diagnostics.isEnabled, false);
        assert.equal(diagnostics.channel, null);
        assert.equal(diagnostics.updateId, null);
        assert.equal(diagnostics.shortUpdateId, null);
        assert.equal(diagnostics.isEmbeddedLaunch, true);
        assert.equal(diagnostics.isEmergencyLaunch, false);
        assert.equal(diagnostics.createdAt, null);
    });

    test('canPromptOrApplyUpdate allows prompting/reloading only when all safety checks are clear', () => {
        assert.equal(
            canPromptOrApplyUpdate({
                hasActiveSos: false,
                hasUnsavedForm: false,
                isOutboxSubmitting: false,
            }),
            true,
        );
        assert.equal(
            canPromptOrApplyUpdate({
                hasActiveSos: true,
                hasUnsavedForm: false,
                isOutboxSubmitting: false,
            }),
            false,
        );
        assert.equal(
            canPromptOrApplyUpdate({
                hasActiveSos: false,
                hasUnsavedForm: true,
                isOutboxSubmitting: false,
            }),
            false,
        );
        assert.equal(
            canPromptOrApplyUpdate({
                hasActiveSos: false,
                hasUnsavedForm: false,
                isOutboxSubmitting: true,
            }),
            false,
        );
        assert.equal(
            canPromptOrApplyUpdate({
                hasActiveSos: true,
                hasUnsavedForm: true,
                isOutboxSubmitting: true,
            }),
            false,
        );
    });

    test('shouldCheckForUpdate enforces online, enabled, and 15-minute default throttle', () => {
        const t0 = 1_700_000_000_000;

        assert.equal(
            shouldCheckForUpdate({
                isOnline: false,
                isEnabled: true,
                lastCheckedAt: null,
                now: t0,
            }),
            false,
        );
        assert.equal(
            shouldCheckForUpdate({
                isOnline: true,
                isEnabled: false,
                lastCheckedAt: null,
                now: t0,
            }),
            false,
        );
        assert.equal(
            shouldCheckForUpdate({
                isOnline: true,
                isEnabled: true,
                lastCheckedAt: null,
                now: t0,
            }),
            true,
        );
        assert.equal(
            shouldCheckForUpdate({
                isOnline: true,
                isEnabled: true,
                lastCheckedAt: t0,
                now: t0 + DEFAULT_UPDATE_CHECK_THROTTLE_MS - 1,
            }),
            false,
        );
        assert.equal(
            shouldCheckForUpdate({
                isOnline: true,
                isEnabled: true,
                lastCheckedAt: t0,
                now: t0 + DEFAULT_UPDATE_CHECK_THROTTLE_MS,
            }),
            true,
        );
        assert.equal(
            shouldCheckForUpdate({
                isOnline: true,
                isEnabled: true,
                lastCheckedAt: t0,
                now: t0 + 5_000,
                throttleMs: 5_000,
            }),
            true,
        );
    });

    test('buildClientVersionTag formats embedded and OTA tags within the 32-char backend bound', () => {
        assert.equal(buildClientVersionTag('1.1.0', null), '1.1.0');
        assert.equal(buildClientVersionTag('1.1.0', ''), '1.1.0');
        assert.equal(
            buildClientVersionTag(
                '1.1.0',
                'a1b2c3d4-5678-49ab-cdef-1234567890ab',
            ),
            '1.1.0+a1b2c3d4',
        );
        assert.equal(buildClientVersionTag(null, 'a1b2c3d4'), undefined);
        assert.equal(buildClientVersionTag('   ', 'a1b2c3d4'), undefined);

        const longTag = buildClientVersionTag(
            '1.1.0-alpha.super.long.enterprise.build.9999',
            'a1b2c3d4-5678-49ab-cdef-1234567890ab',
        );
        assert.ok(longTag);
        assert.ok(longTag.length <= CLIENT_VERSION_TAG_MAX_LENGTH);
        assert.ok(longTag.endsWith('+a1b2c3d4'));

        const longEmbeddedTag = buildClientVersionTag(
            '1.1.0-alpha.super.long.enterprise.build.9999',
            null,
        );
        assert.ok(longEmbeddedTag);
        assert.equal(longEmbeddedTag.length, CLIENT_VERSION_TAG_MAX_LENGTH);
    });

    test('formatUpdateChannelLabel formats channel and bundle combinations cleanly', () => {
        const base: AppUpdateDiagnostics = {
            isEnabled: true,
            channel: null,
            updateId: null,
            shortUpdateId: null,
            runtimeVersion: '1.1.0',
            isEmbeddedLaunch: true,
            isEmergencyLaunch: false,
            createdAt: null,
        };

        assert.equal(formatUpdateChannelLabel(base), 'Embedded build');
        assert.equal(
            formatUpdateChannelLabel({ ...base, channel: 'preview' }),
            'preview · Embedded build',
        );
        assert.equal(
            formatUpdateChannelLabel({
                ...base,
                channel: 'production',
                isEmbeddedLaunch: false,
                updateId: 'a1b2c3d4-5678-49ab-cdef-1234567890ab',
                shortUpdateId: 'a1b2c3d4',
            }),
            'production · a1b2c3d4',
        );
        assert.equal(
            formatUpdateChannelLabel({
                ...base,
                channel: null,
                isEmbeddedLaunch: false,
                updateId: 'a1b2c3d4-5678-49ab-cdef-1234567890ab',
                shortUpdateId: 'a1b2c3d4',
            }),
            'a1b2c3d4',
        );
    });
});

describe('CommandOutboxManager 426 Upgrade Required deferral', () => {
    test('keeps 426 commands queued and retryable while preserving the server message', async () => {
        const repository = new MemoryOutboxRepository();
        const outbox = new CommandOutboxManager({
            repository,
            hasher: testHasher,
            now: () => new Date('2026-12-17T09:00:00.000Z'),
        });
        await outbox.activateActor(7);

        const command = await outbox.enqueueTransitionStatus(
            101,
            'en_route',
            3,
        );
        const apiClient = {
            transitionStatus: async () => {
                throw new ApiClientError(
                    'Please update Alibaton to v1.2.0 before syncing.',
                    426,
                    { errorCode: 'upgrade_required' },
                );
            },
        } as unknown as FieldApiClient;

        const result = await outbox.processQueue(apiClient);
        const stored = outbox.getCommand(command.id);

        assert.equal(result.deferred, 1);
        assert.equal(result.failed, 0);
        assert.equal(result.completed, 0);
        assert.equal(stored?.state, 'queued');
        assert.equal(stored?.error?.status, 426);
        assert.equal(stored?.error?.retryable, true);
        assert.equal(
            stored?.error?.message,
            'Please update Alibaton to v1.2.0 before syncing.',
        );
        assert.ok(stored?.nextAttemptAt);
    });

    test('falls back to operator-friendly copy when a 426 error has an empty message', async () => {
        const repository = new MemoryOutboxRepository();
        const outbox = new CommandOutboxManager({
            repository,
            hasher: testHasher,
            now: () => new Date('2026-12-17T09:00:00.000Z'),
        });
        await outbox.activateActor(7);

        const command = await outbox.enqueueTransitionStatus(102, 'arrived', 4);
        const apiClient = {
            transitionStatus: async () => {
                throw new ApiClientError('', 426);
            },
        } as unknown as FieldApiClient;

        const result = await outbox.processQueue(apiClient);
        const stored = outbox.getCommand(command.id);

        assert.equal(result.deferred, 1);
        assert.equal(result.failed, 0);
        assert.equal(stored?.state, 'queued');
        assert.equal(stored?.error?.retryable, true);
        assert.equal(stored?.error?.code, 'APP_UPDATE_REQUIRED');
        assert.equal(
            stored?.error?.message,
            'App update required before syncing this action.',
        );
    });
});
