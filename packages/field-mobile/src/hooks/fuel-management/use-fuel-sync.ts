import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { emptyFuelDraft } from '../../storage/fuelDraftStore';
import type { FuelDraft } from '../../storage/fuelDraftStore';
import type {
    FuelOfflineSnapshot,
    FuelOptions,
    MobileFuelRequest,
} from '../../types/fuel';
import type { OutboxCommand } from '../../types/index';
import {
    DEVICE_QUEUE_NOTICE_MARKER,
    FUEL_COMMAND_TYPES,
    hasDraftContent,
} from './fuel-management-helpers';
import type { FuelManagementInputs } from './fuel-management-inputs';
import { defaultFuelContext, fuelErrorMessage } from './fuel-management-types';
import type { FuelFieldErrors } from './fuel-management-types';

export function useFuelSync({
    api,
    actorId,
    isOnline,
    commandOutbox,
    store,
}: FuelManagementInputs) {
    const [requests, setRequests] = useState<MobileFuelRequest[]>([]);
    const [options, setOptions] = useState<FuelOptions | null>(null);
    const [draft, setDraft] = useState<FuelDraft>(emptyFuelDraft);
    const [draftReady, setDraftReady] = useState(false);
    const [draftNotice, setDraftNotice] = useState('Loading saved draft…');
    const [restoredDraft, setRestoredDraft] = useState<{
        savedAt: string | null;
    } | null>(null);
    const [cacheNotice, setCacheNotice] = useState<string | null>(null);
    const [cacheWritableReady, setCacheWritableReady] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [fieldErrors, setFieldErrors] = useState<FuelFieldErrors>({});
    const [notice, setNotice] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [busy, setBusy] = useState(false);
    const [nextPage, setNextPage] = useState<number | null>(null);
    const [syncedAt, setSyncedAt] = useState<string | null>(null);
    const [outboxCommands, setOutboxCommands] = useState<OutboxCommand[]>(() =>
        commandOutbox.getCommands(),
    );
    const mountedRef = useRef(true);
    const requestVersionRef = useRef(0);
    const mutationLockRef = useRef(false);
    // Submitting stores and removes the draft itself; an autosave landing in
    // between would bring a submitted draft back.
    const submittingRef = useRef(false);
    const networkLoadedRef = useRef(false);

    useEffect(() => {
        mountedRef.current = true;
        networkLoadedRef.current = false;
        let ignore = false;

        void store
            .read(actorId)
            .then((saved) => {
                if (!ignore) {
                    setDraft(saved ?? emptyFuelDraft());
                    setDraftReady(true);
                    setRestoredDraft(
                        saved && hasDraftContent(saved)
                            ? { savedAt: saved.savedAt ?? null }
                            : null,
                    );
                    setDraftNotice(
                        saved && hasDraftContent(saved)
                            ? 'Draft restored from this device.'
                            : '',
                    );
                }
            })
            .catch(() => {
                if (!ignore) {
                    setDraftNotice(
                        'Device storage is unavailable. Fuel submission is disabled until the draft can be saved.',
                    );
                }
            });

        void store
            .readOfflineSnapshot(actorId)
            .then((snapshot) => {
                if (ignore) {
                    return;
                }

                // The office's answer can arrive before this read finishes.
                if (snapshot && !networkLoadedRef.current) {
                    setRequests(snapshot.requests);
                    setOptions(snapshot.options);
                    setNextPage(snapshot.nextPage);
                    setSyncedAt(snapshot.syncedAt ?? null);
                }

                setCacheWritableReady(true);
            })
            .catch(() => {
                if (!ignore) {
                    setCacheNotice(
                        'Saved fuel records could not be read from this device. Reconnect to reload them.',
                    );
                }
            });

        return () => {
            ignore = true;
            mountedRef.current = false;
            requestVersionRef.current += 1;
        };
    }, [actorId, store]);

    // Fill the operator's current unit/job into an untouched draft. A draft the
    // operator edited (or restored) is never overwritten.
    useEffect(() => {
        if (!draftReady || !options) {
            return;
        }

        queueMicrotask(() => {
            setDraft((value) => {
                if (
                    hasDraftContent(value) ||
                    value.savedAt ||
                    value.assetId !== null ||
                    value.jobId !== null
                ) {
                    return value;
                }

                const defaults = defaultFuelContext(options);

                if (defaults.assetId === null && defaults.jobId === null) {
                    return value;
                }

                return {
                    ...value,
                    assetId: defaults.assetId,
                    jobId: defaults.jobId,
                };
            });
        });
    }, [draftReady, options]);

    useEffect(() => {
        if (!draftReady) {
            return;
        }

        if (!hasDraftContent(draft) && !draft.savedAt && !draft.pending) {
            return;
        }

        let ignore = false;
        const save = () => {
            if (submittingRef.current) {
                // Wait for the submission instead of dropping this change.
                timer = setTimeout(save, 250);

                return;
            }

            void store
                .write(actorId, draft)
                .then(() => {
                    if (!ignore) {
                        setDraftNotice(
                            hasDraftContent(draft)
                                ? 'Draft saved on this device.'
                                : '',
                        );
                    }
                })
                .catch(() => {
                    if (!ignore) {
                        setDraftNotice(
                            'Draft could not be saved on this device. Keep this screen open and retry.',
                        );
                    }
                });
        };
        let timer = setTimeout(save, 250);

        return () => {
            ignore = true;
            clearTimeout(timer);
        };
    }, [actorId, draft, draftReady, store]);

    useEffect(() => {
        if (!cacheWritableReady) {
            return;
        }

        let ignore = false;
        const snapshot: FuelOfflineSnapshot = {
            options,
            requests,
            nextPage,
            syncedAt,
        };
        void store
            .writeOfflineSnapshot(actorId, snapshot)
            .then(() => {
                if (!ignore) {
                    setCacheNotice(null);
                }
            })
            .catch(() => {
                if (!ignore) {
                    setCacheNotice(
                        'Fuel updates are available now but could not be cached for offline use.',
                    );
                }
            });

        return () => {
            ignore = true;
        };
    }, [
        actorId,
        cacheWritableReady,
        nextPage,
        options,
        requests,
        store,
        syncedAt,
    ]);

    const refresh = useCallback(async () => {
        if (isOnline !== true) {
            return;
        }

        const version = ++requestVersionRef.current;
        setLoading(true);

        try {
            const [page, available] = await Promise.all([
                api.fetchFuelRequests(),
                api.fetchFuelOptions(),
            ]);

            if (mountedRef.current && version === requestVersionRef.current) {
                networkLoadedRef.current = true;
                setRequests(page.items);
                setNextPage(page.nextPage);
                setOptions(available);
                setSyncedAt(new Date().toISOString());
                setCacheWritableReady(true);
                setError(null);
            }
        } catch (e) {
            if (mountedRef.current && version === requestVersionRef.current) {
                setError(fuelErrorMessage(e));
            }
        } finally {
            if (mountedRef.current && version === requestVersionRef.current) {
                setLoading(false);
            }
        }
    }, [api, isOnline]);

    useEffect(() => {
        queueMicrotask(() => {
            void refresh();
        });
    }, [refresh]);

    useEffect(() => {
        const subscription = AppState.addEventListener('change', (state) => {
            if (state === 'active') {
                void refresh();
            }
        });

        return () => subscription.remove();
    }, [refresh]);

    useEffect(() => {
        const completedFuelCommands = new Set(
            commandOutbox
                .getCommands()
                .filter(
                    (command) =>
                        FUEL_COMMAND_TYPES.has(command.type) &&
                        command.state === 'completed',
                )
                .map((command) => command.id),
        );

        return commandOutbox.subscribe((commands) => {
            let shouldRefresh = false;

            for (const command of commands) {
                if (
                    FUEL_COMMAND_TYPES.has(command.type) &&
                    command.state === 'completed' &&
                    !completedFuelCommands.has(command.id)
                ) {
                    completedFuelCommands.add(command.id);
                    shouldRefresh = true;
                }
            }

            if (mountedRef.current) {
                setOutboxCommands(commands);

                if (shouldRefresh) {
                    // "Saved on this device" is no longer true once the command synced.
                    setNotice((current) =>
                        current?.includes(DEVICE_QUEUE_NOTICE_MARKER)
                            ? 'Synced with the office.'
                            : current,
                    );
                }
            }

            if (shouldRefresh && isOnline === true) {
                void refresh();
            }
        });
    }, [commandOutbox, isOnline, refresh]);

    return {
        requests,
        setRequests,
        options,
        setOptions,
        draft,
        setDraft,
        draftReady,
        setDraftReady,
        draftNotice,
        setDraftNotice,
        restoredDraft,
        setRestoredDraft,
        cacheNotice,
        setCacheNotice,
        cacheWritableReady,
        setCacheWritableReady,
        error,
        setError,
        fieldErrors,
        setFieldErrors,
        notice,
        setNotice,
        loading,
        setLoading,
        busy,
        setBusy,
        nextPage,
        setNextPage,
        syncedAt,
        setSyncedAt,
        outboxCommands,
        setOutboxCommands,
        mountedRef,
        requestVersionRef,
        mutationLockRef,
        submittingRef,
        refresh,
    };
}

export type FuelSyncState = ReturnType<typeof useFuelSync>;
