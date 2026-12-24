import { useCallback, useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { useAuth } from '../../auth/AuthContext';
import { WalletService } from '../../services/walletService';
import type { ComplianceDocument } from '../../types/index';
import { documentKey } from './document-catalog';

export interface DocumentWallet {
    documents: ComplianceDocument[];
    isLoading: boolean;
    isDownloading: boolean;
    error: string | null;
    retry: () => void;
    viewingDoc: ComplianceDocument | null;
    setViewingDoc: (doc: ComplianceDocument | null) => void;
    makeOffline: (doc: ComplianceDocument) => Promise<void>;
    removeOffline: (doc: ComplianceDocument) => Promise<void>;
}

const sameDocument = (a: ComplianceDocument, b: ComplianceDocument) =>
    (a.assetCode ?? '') === (b.assetCode ?? '') && a.id === b.id;

/**
 * Loads the active unit's documents plus the operator's personnel documents,
 * de-duplicated by scope, and manages offline copies.
 */
export function useDocumentWallet(activeAssetCode: string): DocumentWallet {
    const { apiClient, user } = useAuth();
    const userId = user?.id;
    const [documents, setDocuments] = useState<ComplianceDocument[]>([]);
    const [isLoading, setIsLoading] = useState(Boolean(userId));
    const [isDownloading, setIsDownloading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [reloadToken, setReloadToken] = useState(0);
    const [viewingDoc, setViewingDoc] = useState<ComplianceDocument | null>(
        null,
    );

    const retry = useCallback(() => {
        setError(null);
        setReloadToken((prev) => prev + 1);
    }, []);

    useEffect(() => {
        let isMounted = true;

        if (!userId) {
            return;
        }

        const loadDocs = async () => {
            setError(null);
            setIsLoading(true);

            try {
                const requests: Promise<ComplianceDocument[]>[] = [
                    ...(activeAssetCode
                        ? [
                              WalletService.getDocuments(
                                  apiClient,
                                  userId,
                                  activeAssetCode,
                              ),
                          ]
                        : []),
                    WalletService.getDocuments(apiClient, userId),
                ];
                const results = await Promise.allSettled(requests);
                const seen = new Set<string>();
                const combined: ComplianceDocument[] = [];
                let firstError: unknown = null;

                for (const result of results) {
                    if (result.status === 'fulfilled') {
                        for (const doc of result.value) {
                            const key = documentKey(doc);

                            if (!seen.has(key)) {
                                seen.add(key);
                                combined.push(doc);
                            }
                        }
                    } else if (firstError === null) {
                        firstError = result.reason;
                    }
                }

                if (!isMounted) {
                    return;
                }

                setDocuments(combined);

                if (firstError !== null) {
                    console.error(
                        '[DocumentsWalletScreen] Failed to load documents:',
                        firstError,
                    );
                    setError(
                        firstError instanceof Error && firstError.message
                            ? firstError.message
                            : 'Could not load documents. Check your connection and try again.',
                    );
                }
            } finally {
                if (isMounted) {
                    setIsLoading(false);
                }
            }
        };

        void loadDocs();

        return () => {
            isMounted = false;
        };
    }, [userId, activeAssetCode, apiClient, reloadToken]);

    const replaceDocument = (updated: ComplianceDocument) => {
        setDocuments((prev) =>
            prev.map((doc) => (sameDocument(doc, updated) ? updated : doc)),
        );
        setViewingDoc(updated);
    };

    const scopeFor = (doc: ComplianceDocument) =>
        doc.assetCode || (doc.operatorName ? undefined : activeAssetCode);

    const makeOffline = async (doc: ComplianceDocument) => {
        if (!user || !doc.fileUri) {
            return;
        }

        try {
            setIsDownloading(true);
            replaceDocument(
                await WalletService.makeAvailableOffline(
                    doc,
                    user.id,
                    apiClient,
                    scopeFor(doc),
                ),
            );
            Alert.alert('Success', 'Document is now available offline');
        } catch {
            Alert.alert(
                'Download Failed',
                'Could not make document available offline',
            );
        } finally {
            setIsDownloading(false);
        }
    };

    const removeOffline = async (doc: ComplianceDocument) => {
        if (!user) {
            return;
        }

        try {
            replaceDocument(
                await WalletService.removeOfflineCopy(
                    doc,
                    user.id,
                    scopeFor(doc),
                ),
            );
            Alert.alert('Success', 'Offline copy removed from device');
        } catch {
            Alert.alert('Error', 'Failed to remove local copy');
        }
    };

    return {
        documents,
        isLoading,
        isDownloading,
        error,
        retry,
        viewingDoc,
        setViewingDoc,
        makeOffline,
        removeOffline,
    };
}
