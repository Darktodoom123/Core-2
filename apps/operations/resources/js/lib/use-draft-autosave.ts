import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const DRAFT_STORAGE_PREFIX = 'core2.draft.';

export interface UseDraftAutosaveOptions<T extends Record<string, unknown>> {
    enabled?: boolean;
    isDirty?: boolean;
    excludeKeys?: Array<keyof T>;
    onRestore?: (draft: Partial<T>) => void;
}

export interface UseDraftAutosaveResult {
    restored: boolean;
    clearDraft: () => void;
    dismissRestoredNotice: () => void;
}

function sanitizeDraft<T extends Record<string, unknown>>(
    value: T,
    excludeKeySet: ReadonlySet<string>,
): Partial<T> {
    if (excludeKeySet.size === 0) {
        return { ...value };
    }

    const cleaned: Partial<T> = {};

    for (const key of Object.keys(value) as Array<keyof T>) {
        if (!excludeKeySet.has(String(key))) {
            cleaned[key] = value[key];
        }
    }

    return cleaned;
}

function readStorage(fullKey: string): Record<string, unknown> | null {
    if (typeof window === 'undefined') {
        return null;
    }

    try {
        const raw = window.sessionStorage.getItem(fullKey);

        if (!raw) {
            return null;
        }

        const parsed: unknown = JSON.parse(raw);

        if (
            typeof parsed === 'object' &&
            parsed !== null &&
            !Array.isArray(parsed)
        ) {
            return parsed as Record<string, unknown>;
        }
    } catch {
        // Ignore corrupt or inaccessible sessionStorage entries.
    }

    return null;
}

function readSanitizedDraft<T extends Record<string, unknown>>(
    fullKey: string,
    excludeKeySet: ReadonlySet<string>,
): Partial<T> | null {
    const stored = readStorage(fullKey);

    if (!stored) {
        return null;
    }

    const draft = sanitizeDraft(stored as T, excludeKeySet);

    if (Object.keys(draft).length === 0) {
        return null;
    }

    return draft;
}

function writeStorageRaw(fullKey: string, serializedPayload: string): void {
    if (typeof window === 'undefined') {
        return;
    }

    try {
        window.sessionStorage.setItem(fullKey, serializedPayload);
    } catch {
        // Ignore storage quota or privacy mode errors.
    }
}

function removeStorage(fullKey: string): void {
    if (typeof window === 'undefined') {
        return;
    }

    try {
        window.sessionStorage.removeItem(fullKey);
    } catch {
        // Ignore storage errors.
    }
}

/**
 * B2 autosave hook: persists non-secret draft state to sessionStorage without
 * attaching navigation or SOS-blocking unload interceptors.
 */
export function useDraftAutosave<T extends Record<string, unknown>>(
    storageKey: string,
    value: T,
    options: UseDraftAutosaveOptions<T> = {},
): UseDraftAutosaveResult {
    const { enabled = true, isDirty = true, excludeKeys, onRestore } = options;
    const fullKey = `${DRAFT_STORAGE_PREFIX}${storageKey}`;

    const excludeSignature = useMemo(
        () =>
            excludeKeys
                ? [...excludeKeys].map(String).sort().join('\u0000')
                : '',
        [excludeKeys],
    );
    const excludeKeySet = useMemo(
        () => new Set(excludeSignature ? excludeSignature.split('\u0000') : []),
        [excludeSignature],
    );

    const sanitizedPayload = useMemo(
        () => sanitizeDraft(value, excludeKeySet),
        [excludeKeySet, value],
    );
    const serializedPayload = useMemo(
        () => JSON.stringify(sanitizedPayload),
        [sanitizedPayload],
    );

    const [restoredKey, setRestoredKey] = useState<string | null>(() => {
        if (!enabled) {
            return null;
        }

        return readSanitizedDraft<T>(fullKey, excludeKeySet) ? fullKey : null;
    });

    const onRestoreRef = useRef(onRestore);
    const attemptedRestoreForKeyRef = useRef<string | null>(null);
    const skipNextPersistRef = useRef(false);
    const clearedSnapshotRef = useRef<string | null>(null);
    const latestSerializedRef = useRef(serializedPayload);

    useEffect(() => {
        onRestoreRef.current = onRestore;
    }, [onRestore]);

    useEffect(() => {
        latestSerializedRef.current = serializedPayload;
    }, [serializedPayload]);

    useEffect(() => {
        if (!enabled) {
            attemptedRestoreForKeyRef.current = null;

            return;
        }

        if (attemptedRestoreForKeyRef.current === fullKey) {
            return;
        }

        attemptedRestoreForKeyRef.current = fullKey;
        const restoredDraft = readSanitizedDraft<T>(fullKey, excludeKeySet);

        if (!restoredDraft) {
            return;
        }

        skipNextPersistRef.current = true;
        onRestoreRef.current?.(restoredDraft);
    }, [enabled, excludeKeySet, fullKey]);

    useEffect(() => {
        if (!enabled || !isDirty) {
            return;
        }

        if (skipNextPersistRef.current) {
            skipNextPersistRef.current = false;

            return;
        }

        if (clearedSnapshotRef.current === serializedPayload) {
            return;
        }

        clearedSnapshotRef.current = null;
        writeStorageRaw(fullKey, serializedPayload);
    }, [enabled, fullKey, isDirty, serializedPayload]);

    const clearDraft = useCallback(() => {
        clearedSnapshotRef.current = latestSerializedRef.current;
        removeStorage(fullKey);
        setRestoredKey(null);
    }, [fullKey]);

    const dismissRestoredNotice = useCallback(() => {
        setRestoredKey(null);
    }, []);

    return {
        restored: enabled && restoredKey === fullKey,
        clearDraft,
        dismissRestoredNotice,
    };
}
