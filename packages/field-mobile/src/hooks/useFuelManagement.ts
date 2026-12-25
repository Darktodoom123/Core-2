import { fuelDraftStore } from '../storage/fuelDraftStore';
import type { FuelDraftStore } from '../storage/fuelDraftStore';
import type { FuelApi } from '../types/fuel';
import {
    failedCommandsByRequestId,
    pendingIdsFor,
    queuedFromCommands,
} from './fuel-management/fuel-management-helpers';
import type { FuelCommandQueue } from './fuel-management/fuel-management-types';
import { useFuelActions } from './fuel-management/use-fuel-actions';
import { useFuelSync } from './fuel-management/use-fuel-sync';
export {
    FUEL_PURPOSE_MAX_LENGTH,
    fuelErrorMessage,
    defaultFuelContext,
} from './fuel-management/fuel-management-types';
export type {
    FuelCommandQueue,
    FuelSubmitResult,
    QueuedFuelRequest,
    FailedFuelCommand,
    FuelFieldErrors,
} from './fuel-management/fuel-management-types';

export function useFuelManagement(
    api: FuelApi,
    actorId: number,
    isOnline: boolean | null,
    commandOutbox: FuelCommandQueue,
    isOutboxReady: boolean,
    syncQueue: () => Promise<unknown>,
    store: FuelDraftStore = fuelDraftStore,
) {
    const hookInputs = {
        api,
        actorId,
        isOnline,
        commandOutbox,
        isOutboxReady,
        syncQueue,
        store,
    };
    const fuelSync = useFuelSync(hookInputs);
    const fuelActions = useFuelActions({ ...hookInputs, ...fuelSync });
    const {
        requests,
        options,
        draft,
        draftReady,
        draftNotice,
        restoredDraft,
        cacheNotice,
        error,
        fieldErrors,
        notice,
        setNotice,
        loading,
        busy,
        nextPage,
        syncedAt,
        outboxCommands,
        refresh,
        loadRequest,
        loadMore,
        updateDraft,
        discardDraft,
        canRequest,
        submit,
        record,
        withdraw,
    } = { ...fuelSync, ...fuelActions };

    return {
        requests,
        options,
        draft,
        draftReady,
        draftNotice,
        restoredDraft,
        cacheNotice,
        error,
        fieldErrors,
        notice,
        loading,
        busy,
        nextPage,
        syncedAt,
        canRequest,
        queuedRequests: queuedFromCommands(outboxCommands),
        pendingWithdrawIds: pendingIdsFor(
            outboxCommands,
            'withdraw_fuel_request',
        ),
        pendingLogIds: pendingIdsFor(outboxCommands, 'record_fuel_log'),
        failedLogsByRequestId: failedCommandsByRequestId(
            outboxCommands,
            'record_fuel_log',
        ),
        failedWithdrawsByRequestId: failedCommandsByRequestId(
            outboxCommands,
            'withdraw_fuel_request',
        ),
        refresh,
        loadMore,
        loadRequest,
        updateDraft,
        discardDraft,
        submit,
        record,
        withdraw,
        dismissNotice: () => setNotice(null),
    };
}
