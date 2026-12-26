import { useCallback } from 'react';
import { ApiClientError } from '../../services/apiClient';
import { createCommandId } from '../../services/commandOutbox';
import { durableAttachmentStorage } from '../../services/durableAttachmentStorage';
import { emptyFuelDraft } from '../../storage/fuelDraftStore';
import type { FuelDraft } from '../../storage/fuelDraftStore';
import type {
    FuelReceiptUpload,
    MobileFuelRequest,
    RecordFuelPayload,
} from '../../types/fuel';
import { isActionableOutboxState } from './fuel-management-helpers';
import type { FuelManagementInputs } from './fuel-management-inputs';
import {
    FUEL_PURPOSE_MAX_LENGTH,
    defaultFuelContext,
    fuelErrorMessage,
} from './fuel-management-types';
import type {
    FuelFieldErrors,
    FuelSubmitResult,
} from './fuel-management-types';
import type { FuelSyncState } from './use-fuel-sync';

export function useFuelActions({
    api,
    actorId,
    isOnline,
    commandOutbox,
    isOutboxReady,
    syncQueue,
    store,
    requests,
    setRequests,
    options,
    draft,
    setDraft,
    draftReady,
    setRestoredDraft,
    setError,
    setFieldErrors,
    setNotice,
    loading,
    setLoading,
    setBusy,
    nextPage,
    setNextPage,
    mountedRef,
    requestVersionRef,
    mutationLockRef,
    submittingRef,
}: FuelManagementInputs & FuelSyncState) {
    const loadRequest = useCallback(
        async (id: number): Promise<MobileFuelRequest | null> => {
            if (isOnline !== true) {
                return null;
            }

            try {
                const fetched = await api.fetchFuelRequest(id);

                if (mountedRef.current && fetched) {
                    setRequests((items) => {
                        const exists = items.some(
                            (item) => item.id === fetched.id,
                        );

                        return exists
                            ? items.map((item) =>
                                  item.id === fetched.id ? fetched : item,
                              )
                            : [fetched, ...items];
                    });
                }

                return fetched;
            } catch (e) {
                if (mountedRef.current) {
                    setError(fuelErrorMessage(e));
                }

                return null;
            }
        },
        // The setters and the ref are stable; listing them changes nothing at runtime.
        [api, isOnline, mountedRef, setError, setRequests],
    );

    const loadMore = async () => {
        if (!nextPage || loading || isOnline !== true) {
            return;
        }

        const version = ++requestVersionRef.current;
        setLoading(true);

        try {
            const page = await api.fetchFuelRequests(nextPage);

            if (mountedRef.current && version === requestVersionRef.current) {
                setRequests((items) => [
                    ...items,
                    ...page.items.filter(
                        (item) =>
                            !items.some((existing) => existing.id === item.id),
                    ),
                ]);
                setNextPage(page.nextPage);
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
    };

    const updateDraft = (patch: Partial<FuelDraft>) => {
        if (mutationLockRef.current || draft.pending) {
            return;
        }

        setFieldErrors((current) => ({
            ...current,
            ...('quantity' in patch ? { quantity: undefined } : {}),
            ...('purpose' in patch ? { purpose: undefined } : {}),
        }));
        setDraft((value) => ({
            ...value,
            ...patch,
            savedAt: new Date().toISOString(),
        }));
    };

    const discardDraft = async () => {
        if (mutationLockRef.current || draft.pending) {
            return;
        }

        const defaults = defaultFuelContext(options);
        setDraft({
            ...emptyFuelDraft(),
            assetId: defaults.assetId,
            jobId: defaults.jobId,
        });
        setRestoredDraft(null);
        setFieldErrors({});
        await store.remove(actorId).catch(() => undefined);
    };

    const validateDraft = (): FuelFieldErrors => {
        const errors: FuelFieldErrors = {};
        const quantity = Number(draft.quantity);

        if (
            draft.quantity.trim() === '' ||
            !Number.isFinite(quantity) ||
            quantity <= 0 ||
            quantity > 100000
        ) {
            errors.quantity = 'Enter the litres you need (0.01 – 100,000).';
        }

        const trimmedPurpose = draft.purpose.trim();

        if (!trimmedPurpose) {
            errors.purpose = 'Say what the fuel is for.';
        } else if (trimmedPurpose.length > FUEL_PURPOSE_MAX_LENGTH) {
            errors.purpose = 'Keep the purpose within 2,000 characters.';
        }

        return errors;
    };

    const canRequest =
        options?.can_request === true ||
        (options === null && isOnline === false);

    const submit = async (): Promise<FuelSubmitResult | null> => {
        if (
            mutationLockRef.current ||
            !draftReady ||
            !isOutboxReady ||
            !canRequest
        ) {
            return null;
        }

        if (!draft.pending) {
            const errors = validateDraft();

            if (errors.quantity || errors.purpose) {
                setFieldErrors(errors);
                setError('Check the highlighted fields.');

                return null;
            }
        }

        mutationLockRef.current = true;
        submittingRef.current = true;
        setBusy(true);
        setError(null);
        setFieldErrors({});
        setNotice(null);
        let snapshot = draft;
        let enqueued = false;

        try {
            snapshot = {
                ...draft,
                pending: draft.pending ?? {
                    client_request_id: await createCommandId(),
                    quantity_litres: Number(draft.quantity),
                    fuel_type: draft.fuelType,
                    purpose: draft.purpose.trim(),
                    ...(draft.assetId
                        ? { operational_asset_id: draft.assetId }
                        : {}),
                    ...(draft.jobId ? { dispatch_job_id: draft.jobId } : {}),
                    ...(draft.urgency && draft.urgency !== 'normal'
                        ? { urgency: draft.urgency }
                        : {}),
                    ...(draft.neededBy ? { needed_by: draft.neededBy } : {}),
                    ...(draft.levelPercent !== null &&
                    draft.levelPercent !== undefined
                        ? { current_fuel_level_percent: draft.levelPercent }
                        : {}),
                },
            };
            await store.write(actorId, snapshot);

            if (!mountedRef.current) {
                return null;
            }

            setDraft(snapshot);
            const command = await commandOutbox.enqueueSubmitFuelRequest(
                snapshot.pending!,
            );
            enqueued = true;
            // The request is safe in the outbox, so a draft that will not
            // delete must not read as a failed submission.
            await store
                .remove(actorId)
                .catch(() => store.write(actorId, emptyFuelDraft()))
                .catch(() => undefined);

            if (mountedRef.current) {
                const defaults = defaultFuelContext(options);
                setDraft({
                    ...emptyFuelDraft(),
                    assetId: defaults.assetId,
                    jobId: defaults.jobId,
                });
                setRestoredDraft(null);
                setNotice('Fuel request saved on this device. Sending it now…');
            }

            let request: MobileFuelRequest | null = null;

            if (isOnline === true) {
                try {
                    await syncQueue();
                    const state = commandOutbox.getCommand(command.id);

                    if (state?.state === 'completed') {
                        const page = await api.fetchFuelRequests();
                        request =
                            page.items.find(
                                (item) =>
                                    item.client_request_id ===
                                    snapshot.pending?.client_request_id,
                            ) ?? null;
                        setRequests((items) => [
                            ...(request ? [request] : []),
                            ...items.filter((item) => item.id !== request?.id),
                        ]);
                        setNextPage(page.nextPage);

                        if (request) {
                            setNotice(
                                `${request.reference} submitted to the office.`,
                            );
                        }
                    } else if (isActionableOutboxState(state?.state)) {
                        // The queued item card shows the server's reason next to
                        // the request; the banner only points to it.
                        setNotice(null);
                        setError(
                            'The office could not accept this request. See the item marked "Needs attention" below.',
                        );
                    }
                } catch {
                    // The durable command remains queued for the normal retry loop.
                }
            } else if (mountedRef.current) {
                setNotice(
                    'Fuel request saved on this device. It will sync when the connection returns.',
                );
            }

            return { status: 'queued', commandId: command.id, request };
        } catch (e) {
            if (
                !enqueued ||
                (e instanceof ApiClientError && e.status === 422)
            ) {
                snapshot = { ...snapshot, pending: null };
                await store.write(actorId, snapshot).catch(() => undefined);

                if (mountedRef.current) {
                    setDraft(snapshot);
                }
            }

            if (mountedRef.current) {
                setError(fuelErrorMessage(e));
            }

            return null;
        } finally {
            mutationLockRef.current = false;
            submittingRef.current = false;

            if (mountedRef.current) {
                setBusy(false);
            }
        }
    };

    const record = async (
        id: number,
        payload: RecordFuelPayload,
        receipt?: FuelReceiptUpload,
    ): Promise<boolean> => {
        if (mutationLockRef.current || !isOutboxReady) {
            return false;
        }

        const request = requests.find((item) => item.id === id);

        if (!request?.can_record || request.status !== 'verified') {
            setError(
                'This request is not verified for fuel logging. Refresh Fuel Management before recording refueling.',
            );

            return false;
        }

        if (
            !receipt &&
            !payload.no_receipt_reason &&
            request.fuel_source !== 'on_site_bowser'
        ) {
            setError(
                'Capture the fuel receipt, or choose why there is no receipt.',
            );

            return false;
        }

        mutationLockRef.current = true;
        setBusy(true);
        setError(null);
        setNotice(null);
        let durableReceipt: FuelReceiptUpload | undefined;

        try {
            if (receipt) {
                const stored =
                    await durableAttachmentStorage.saveAttachmentDurably(
                        { uri: receipt.uri, fileName: receipt.name },
                        actorId,
                    );
                durableReceipt = {
                    uri: stored.uri,
                    name: stored.fileName,
                    type: receipt.type,
                };
            }

            const command = await commandOutbox.enqueueRecordFuelLog({
                fuel_request_id: id,
                details: payload,
                receipt: durableReceipt,
            });
            await store.clearFuelLogDraft?.(actorId, id).catch(() => undefined);

            if (mountedRef.current) {
                setNotice(
                    isOnline === true
                        ? 'Fuel log saved on this device. Sending it now…'
                        : durableReceipt
                          ? 'Fuel log and receipt saved on this device. They will sync when the connection returns.'
                          : 'Fuel log saved on this device. It will sync when the connection returns.',
                );
            }

            if (isOnline === true) {
                try {
                    await syncQueue();
                    const state = commandOutbox.getCommand(command.id);

                    if (state?.state === 'completed') {
                        const updated = await api.fetchFuelRequest(id);
                        setRequests((items) =>
                            items.map((item) =>
                                item.id === id ? updated : item,
                            ),
                        );

                        if (updated.status === 'logged') {
                            setNotice(
                                durableReceipt
                                    ? 'Refueling and receipt saved to Fuel Management.'
                                    : 'Refueling saved to Fuel Management.',
                            );
                        }
                    } else if (isActionableOutboxState(state?.state)) {
                        setNotice(null);
                        setError(
                            state?.error?.message ??
                                'The fuel log needs attention in Sync status.',
                        );
                    }
                } catch {
                    // Keep the staged file and command for automatic retry.
                }
            }

            return true;
        } catch (e) {
            if (durableReceipt) {
                await durableAttachmentStorage.deleteAttachment(
                    durableReceipt.uri,
                    commandOutbox.getCommands(),
                );
            }

            if (mountedRef.current) {
                setError(fuelErrorMessage(e));
            }

            return false;
        } finally {
            mutationLockRef.current = false;

            if (mountedRef.current) {
                setBusy(false);
            }
        }
    };

    const withdraw = async (id: number, reason?: string): Promise<boolean> => {
        if (
            mutationLockRef.current ||
            !isOutboxReady ||
            !commandOutbox.enqueueWithdrawFuelRequest
        ) {
            return false;
        }

        const request = requests.find((item) => item.id === id);

        if (!request?.can_withdraw) {
            setError(
                'This request can no longer be withdrawn. Refresh to see its latest status.',
            );

            return false;
        }

        mutationLockRef.current = true;
        setBusy(true);
        setError(null);
        setNotice(null);

        try {
            const command = await commandOutbox.enqueueWithdrawFuelRequest({
                fuel_request_id: id,
                ...(reason?.trim() ? { reason: reason.trim() } : {}),
            });

            if (mountedRef.current) {
                setNotice(
                    isOnline === true
                        ? 'Withdrawal saved on this device. Sending it now…'
                        : 'Withdrawal saved on this device. It will sync when the connection returns.',
                );
            }

            if (isOnline === true) {
                try {
                    await syncQueue();
                    const state = commandOutbox.getCommand(command.id);

                    if (state?.state === 'completed') {
                        setNotice(`${request.reference} was withdrawn.`);
                        const updated = await api.fetchFuelRequest(id);
                        setRequests((items) =>
                            items.map((item) =>
                                item.id === id ? updated : item,
                            ),
                        );
                    } else if (isActionableOutboxState(state?.state)) {
                        setNotice(null);
                        setError(
                            state?.error?.message ??
                                'The withdrawal needs attention in Sync status.',
                        );
                    }
                } catch {
                    // The durable command remains queued for the normal retry loop.
                }
            }

            return true;
        } catch (e) {
            if (mountedRef.current) {
                setError(fuelErrorMessage(e));
            }

            return false;
        } finally {
            mutationLockRef.current = false;

            if (mountedRef.current) {
                setBusy(false);
            }
        }
    };

    return {
        loadRequest,
        loadMore,
        updateDraft,
        discardDraft,
        validateDraft,
        canRequest,
        submit,
        record,
        withdraw,
    };
}

export type FuelActionsState = ReturnType<typeof useFuelActions>;
