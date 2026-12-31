import type { SosRepeatPress } from '../../navigation/sosDeliveryState';
import type {
    ActivateSosIncidentPayload,
    DispatchJob,
    SosDeliveryState,
    SosEmergencyAction,
    SosIncident,
    SosIncidentCategory,
} from '../../types/index';

export type { SosRepeatPress };

export const HOLD_DURATION_MS = 2_000;
export const HOLD_TICK_MS = 50;
export interface EmergencySosSheetProps {
    visible: boolean;
    jobs: DispatchJob[];
    activeIncident?: SosIncident | null;
    deliveryState: SosDeliveryState;
    /** The newest press, when it came after the one that opened the alert. */
    repeatPress?: SosRepeatPress | null;
    sosEnabled?: boolean;
    errorMessage?: string | null;
    isOnline: boolean | null;
    actions: SosEmergencyAction[];
    onClose: () => void;
    onDone?: () => void;
    onRetryFailed?: () => void;
    onDismissFailed?: () => void;
    onActivate: (payload: ActivateSosIncidentPayload) => Promise<void>;
    onClassify: (category: SosIncidentCategory, note?: string) => Promise<void>;
    /** Calls off a false alarm during the short window after sending. */
    onCancelAlert?: () => Promise<void>;
    onGetLocation?: () => Promise<{
        latitude: number;
        longitude: number;
        accuracyMetres?: number | null;
        observedAt?: string | null;
    } | null>;
}
