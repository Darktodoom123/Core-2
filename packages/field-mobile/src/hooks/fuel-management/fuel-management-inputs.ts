import type { FuelDraftStore } from '../../storage/fuelDraftStore';
import type { FuelApi } from '../../types/fuel';
import type { FuelCommandQueue } from './fuel-management-types';

// The hook's positional arguments, passed to its sub-hooks as one object.
export interface FuelManagementInputs {
    api: FuelApi;
    actorId: number;
    isOnline: boolean | null;
    commandOutbox: FuelCommandQueue;
    isOutboxReady: boolean;
    syncQueue: () => Promise<unknown>;
    store: FuelDraftStore;
}
