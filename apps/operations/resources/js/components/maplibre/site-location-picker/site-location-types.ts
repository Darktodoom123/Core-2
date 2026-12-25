import type {
    DispatchAssetAssignmentViewModel,
    PlannedCraneSlotViewModel,
} from '@/types/workspace';

export interface PinnedSlotData {
    id: string;
    slotKey: string;
    name: string;
    assignmentId?: number | null;
    assetCode?: string | null;
    latitude: number | null;
    longitude: number | null;
    jibRadiusMeters: number;
}

export interface SiteLocationPickerProps {
    latitude?: number | null;
    longitude?: number | null;
    siteName?: string | null;
    assignedCranes?: DispatchAssetAssignmentViewModel[];
    plannedSlots?: PlannedCraneSlotViewModel[];
    onChange: (coords: { latitude: number; longitude: number }) => void;
    onSave?: (coords: { latitude: number; longitude: number }) => void;
    onSaveSlots?: (slots: PlannedCraneSlotViewModel[]) => void;
    onSaveCrane?: (
        assignmentId: number,
        coords: {
            latitude: number;
            longitude: number;
            jibRadiusMeters?: number;
        },
    ) => void;
    isSaving?: boolean;
    className?: string;
}
