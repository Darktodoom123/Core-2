import type { FuelDraftStore } from '../../../storage/fuelDraftStore';
import type {
    FuelReceiptUpload,
    MobileFuelRequest,
    RecordFuelPayload,
} from '../../../types/fuel';

export interface FuelLogFormProps {
    request: MobileFuelRequest;
    busy: boolean;
    isOnline: boolean;
    outboxReady: boolean;
    actorId?: number;
    draftStore?: FuelDraftStore;
    onSave: (
        payload: RecordFuelPayload,
        receipt?: FuelReceiptUpload,
    ) => Promise<boolean>;
    onCancel: () => void;
}
