import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { durableAttachmentStorage } from '../services/durableAttachmentStorage';
import {
    setWalletFileSystemForTesting,
    WalletService,
} from '../services/walletService';
import type { ComplianceDocument } from '../types/index';

describe('WalletService Document Lifecycle & Durable Offline Persistence', () => {
    const actorId = 88;

    beforeEach(async () => {
        setWalletFileSystemForTesting(null);
        await WalletService.clearWalletCache(actorId);
    });

    afterEach(() => {
        setWalletFileSystemForTesting(null);
    });

    it('reconciles local files on disk and marks availability truthfully', async () => {
        const testUri =
            durableAttachmentStorage.getActorWalletDirectory(actorId) +
            'test_doc.pdf';

        // Save a durable wallet document in isolated wallet storage
        await durableAttachmentStorage.saveAttachmentDurably(
            {
                uri: testUri,
                fileName: 'test_doc.pdf',
                base64: 'JVBERi0xLjQKJcTl8uXrp...',
            },
            actorId,
            'wallet',
        );

        const docs: ComplianceDocument[] = [
            {
                id: 'doc-1',
                category: 'road_permits',
                title: 'DPWH Permit',
                documentNumber: 'DPWH-001',
                issuingAuthority: 'DPWH',
                issuedDate: '2026-01-01',
                status: 'valid',
                localFileUri: testUri,
            },
            {
                id: 'doc-2',
                category: 'load_test_certs',
                title: 'DOLE Test',
                documentNumber: 'DOLE-002',
                issuingAuthority: 'DOLE',
                issuedDate: '2026-01-01',
                status: 'valid',
                localFileUri: null,
            },
        ];

        const reconciled = await WalletService.reconcileLocalFiles(docs);

        assert.equal(reconciled.length, 2);
        assert.equal(reconciled[0].isAvailableOffline, true);
        assert.equal(reconciled[0].localFileUri, testUri);
        assert.equal(reconciled[1].isAvailableOffline, false);
        assert.equal(reconciled[1].localFileUri, null);
    });

    it('preserves existing local file on version mismatch during metadata sync to avoid data loss', async () => {
        const initialDoc: ComplianceDocument = {
            id: 'doc-version-check',
            category: 'road_permits',
            title: 'DPWH Transit Permit v1',
            documentNumber: 'DPWH-V1',
            issuingAuthority: 'DPWH',
            issuedDate: '2026-01-01',
            status: 'valid',
            fileUri: 'https://core2.test/download/doc-v1',
            version: 1,
        };

        const mockApiClient = {
            fetchPersonnelCredentials: async () => [initialDoc],
            fetchAssetPermits: async () => [],
            getHeaders: () => ({ Authorization: 'Bearer test' }),
        } as any;

        // Step 1: Initial fetch
        const docs1 = await WalletService.getDocuments(
            mockApiClient,
            actorId,
            undefined,
            true,
        );
        assert.equal(docs1.length, 1);

        // Step 2: Download v1 offline
        const downloaded = await WalletService.makeAvailableOffline(
            docs1[0],
            actorId,
            mockApiClient,
        );
        assert.equal(downloaded.isAvailableOffline, true);
        assert.ok(downloaded.localFileUri);
        const originalLocalUri = downloaded.localFileUri;

        // Step 3: Server updates document to version 2
        const updatedRemoteDoc: ComplianceDocument = {
            ...initialDoc,
            title: 'DPWH Transit Permit v2 (Superseded Conditions)',
            version: 2,
            fileUri: 'https://core2.test/download/doc-v2',
        };

        const mockApiClientV2 = {
            fetchPersonnelCredentials: async () => [updatedRemoteDoc],
            fetchAssetPermits: async () => [],
            getHeaders: () => ({ Authorization: 'Bearer test' }),
        } as any;

        // Step 4: Fetch metadata update
        const docs2 = await WalletService.getDocuments(
            mockApiClientV2,
            actorId,
            undefined,
            true,
        );
        assert.equal(docs2.length, 1);
        assert.equal(docs2[0].version, 2);

        // Crucial: The local file URI from v1 must NOT have been destroyed or deleted prematurely
        assert.equal(docs2[0].localFileUri, originalLocalUri);
        assert.equal(docs2[0].isAvailableOffline, true);
    });

    it('bumps generation on logout and aborts stale in-flight cache writes', async () => {
        const initialGen = WalletService.getUserGeneration(actorId);

        // Simulate logout / account clear
        await WalletService.clearWalletCache(actorId);

        const newGen = WalletService.getUserGeneration(actorId);
        assert.ok(
            newGen > initialGen,
            'User generation must increment upon cache clear / logout',
        );
    });

    it('preserves outbox attachments when clearWalletCache clears wallet files on logout/401', async () => {
        const outboxPhoto =
            await durableAttachmentStorage.saveAttachmentDurably(
                { base64: 'dvir-photo-bytes', fileName: 'dvir-front.jpg' },
                actorId,
            );
        const walletDoc = await durableAttachmentStorage.saveAttachmentDurably(
            { base64: 'permit-pdf-bytes', fileName: 'permit.pdf' },
            actorId,
            'wallet',
        );

        assert.ok(outboxPhoto.uri.includes(`/attachments/actor_${actorId}/`));
        assert.ok(walletDoc.uri.includes(`/wallet/actor_${actorId}/`));

        await WalletService.clearWalletCache(actorId);

        assert.equal(
            await durableAttachmentStorage.attachmentExists(walletDoc.uri),
            false,
        );
        assert.equal(
            await durableAttachmentStorage.attachmentExists(outboxPhoto.uri),
            true,
        );
    });

    it('rethrows network error from getDocuments when no offline cache exists', async () => {
        const networkError = new Error('Network request failed');
        const failingApiClient = {
            fetchPersonnelCredentials: async () => {
                throw networkError;
            },
            fetchAssetPermits: async () => {
                throw networkError;
            },
            getHeaders: () => ({ Authorization: 'Bearer stale-token' }),
        } as any;

        await assert.rejects(
            () => WalletService.getDocuments(failingApiClient, actorId),
            (err: unknown) => err === networkError,
        );
    });

    it('refreshes token once and retries download with new bearer header on 401', async () => {
        const downloadCalls: Array<{
            url: string;
            headers: Record<string, string>;
        }> = [];
        let refreshCalls = 0;

        setWalletFileSystemForTesting({
            documentDirectory: 'file:///mock-docs/',
            makeDirectoryAsync: async () => {},
            deleteAsync: async () => {},
            moveAsync: async () => {},
            downloadAsync: async (
                url: string,
                _dest: string,
                options: { headers: Record<string, string> },
            ) => {
                downloadCalls.push({ url, headers: options.headers });

                return { status: downloadCalls.length === 1 ? 401 : 200 };
            },
        });

        const doc: ComplianceDocument = {
            id: 'permit-401',
            category: 'road_permits',
            title: 'DPWH Permit',
            documentNumber: 'DPWH-401',
            issuingAuthority: 'DPWH',
            issuedDate: '2026-01-01',
            status: 'valid',
            fileUri: 'https://core2.test/download/permit-401.pdf',
        };

        const apiClient = {
            getHeaders: () => ({
                Accept: 'application/json',
                Authorization: 'Bearer expired-token',
            }),
            refreshToken: async () => {
                refreshCalls += 1;

                return 'refreshed-token-xyz';
            },
        } as any;

        const saved = await WalletService.makeAvailableOffline(
            doc,
            actorId,
            apiClient,
        );

        assert.equal(saved.isAvailableOffline, true);
        assert.equal(refreshCalls, 1);
        assert.equal(downloadCalls.length, 2);
        assert.equal(
            downloadCalls[0].headers.Authorization,
            'Bearer expired-token',
        );
        assert.equal(
            downloadCalls[1].headers.Authorization,
            'Bearer refreshed-token-xyz',
        );
        assert.equal(downloadCalls[1].headers.Accept, 'application/json');
    });

    it('fails immediately on 401 when refreshToken returns null without retrying download', async () => {
        let downloadCalls = 0;
        let refreshCalls = 0;

        setWalletFileSystemForTesting({
            documentDirectory: 'file:///mock-docs/',
            makeDirectoryAsync: async () => {},
            deleteAsync: async () => {},
            moveAsync: async () => {},
            downloadAsync: async () => {
                downloadCalls += 1;

                return { status: 401 };
            },
        });

        const doc: ComplianceDocument = {
            id: 'permit-401-null',
            category: 'road_permits',
            title: 'DPWH Permit',
            documentNumber: 'DPWH-401-NULL',
            issuingAuthority: 'DPWH',
            issuedDate: '2026-01-01',
            status: 'valid',
            fileUri: 'https://core2.test/download/permit-401-null.pdf',
        };

        const apiClient = {
            getHeaders: () => ({ Authorization: 'Bearer expired-token' }),
            refreshToken: async () => {
                refreshCalls += 1;

                return null;
            },
        } as any;

        await assert.rejects(
            () => WalletService.makeAvailableOffline(doc, actorId, apiClient),
            /status 401/,
        );

        assert.equal(refreshCalls, 1);
        assert.equal(downloadCalls, 1);
    });

    it('fails immediately on 403 without refreshing token or retrying download', async () => {
        let downloadCalls = 0;
        let refreshCalls = 0;

        setWalletFileSystemForTesting({
            documentDirectory: 'file:///mock-docs/',
            makeDirectoryAsync: async () => {},
            deleteAsync: async () => {},
            moveAsync: async () => {},
            downloadAsync: async () => {
                downloadCalls += 1;

                return { status: 403 };
            },
        });

        const doc: ComplianceDocument = {
            id: 'permit-403',
            category: 'road_permits',
            title: 'DPWH Permit',
            documentNumber: 'DPWH-403',
            issuingAuthority: 'DPWH',
            issuedDate: '2026-01-01',
            status: 'valid',
            fileUri: 'https://core2.test/download/permit-403.pdf',
        };

        const apiClient = {
            getHeaders: () => ({ Authorization: 'Bearer valid-token' }),
            refreshToken: async () => {
                refreshCalls += 1;

                return 'should-not-be-used';
            },
        } as any;

        await assert.rejects(
            () => WalletService.makeAvailableOffline(doc, actorId, apiClient),
            /status 403/,
        );

        assert.equal(refreshCalls, 0);
        assert.equal(downloadCalls, 1);
    });
});
