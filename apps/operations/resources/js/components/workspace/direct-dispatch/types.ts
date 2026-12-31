import type {
    ClientViewModel,
    DispatchPriorityValue,
    DispatchResourceRequirements,
} from '@/types/workspace';

export type DirectDispatchWorkStream = 'service' | 'rental' | 'general';

export type DirectDispatchEquipmentSubtype =
    'mobile_crane' | 'tower_crane' | 'general_service';

export interface DirectDispatchFormData {
    client: string;
    title: string;
    site: string;
    scheduled_start: string;
    scheduled_end: string;
    priority: DispatchPriorityValue;
    work_stream: DirectDispatchWorkStream;
    equipment_subtype: DirectDispatchEquipmentSubtype | null;
    site_notes: string;
    requirements: string[];
    resource_requirements: DispatchResourceRequirements;
}

export type DirectDispatchFormErrors = Record<string, string | undefined>;

export type DirectDispatchExitReason = 'back' | 'close' | 'success';

export interface DirectDispatchIntakeProps {
    clients: ClientViewModel[];
    onBack?: () => void;
    onClose?: () => void;
    onDirtyChange?: (isDirty: boolean) => void;
    /** Core 1 requests waiting in Incoming; named with a link when any. */
    waitingCount?: number;
    onShowWaiting?: () => void;
    onEntryFocus?: (heading: HTMLHeadingElement) => void;
    onExitFocus?: (reason: DirectDispatchExitReason) => void;
}
