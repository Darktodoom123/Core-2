import type { FieldApiClient } from '../../services/apiClient';
import type { CommandOutboxManager } from '../../services/commandOutbox';
import type { AssetAssignment, DvirInspectionRecord } from '../../types/index';
import type { DesignatedEquipmentType } from '../../utils/equipmentClassification';

export interface DvirScreenProps {
    actorId?: number | string;
    assetCode?: string;
    assetName?: string;
    assetKind?: string;
    equipmentType?: DesignatedEquipmentType;
    inspectorName?: string;
    activeJobReference?: string;
    dispatchJobId?: number | null;
    initialMode?: 'pre_trip' | 'post_trip' | 'history';
    apiClient?: FieldApiClient;
    commandOutbox?: CommandOutboxManager;
    assetAssignments?: AssetAssignment[];
    selectedAssetId?: number | null;
    operationalAssetId?: number | null;
    onSelectAsset?: (assetId: number) => void;
    onBack?: () => void;
    onSaveInspectionRecord?: (record: DvirInspectionRecord) => void;
    onDefectLockout?: (assetCode: string, record: DvirInspectionRecord) => void;
    /** Asks dispatch for a replacement; the phone never switches units itself. */
    onRequestReplacement?: (note: string) => void;
    /** False when there is no job to send a replacement request with. */
    canRequestReplacement?: boolean;
    onSwitchToStandby?: () => void;
    onPreTripPassed?: (assetCode: string, record: DvirInspectionRecord) => void;
    onPreTripPending?: () => void;
    /** Where Back goes after saving; shown on the button. */
    returnLabel?: string;
}
