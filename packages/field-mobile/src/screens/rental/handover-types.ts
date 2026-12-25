import type { PhotoAttachment } from '../../components/attachments/PhotoAttachmentPicker';
import type { FieldApiClient } from '../../services/apiClient';
import type { DispatchJob } from '../../types';
import type { HandoverAssetOption } from './handover-options';

export interface RentalHandoverScreenProps {
    jobId?: number;
    reservationId?: string | number;
    reservationReference?: string;
    clientName?: string;
    assetId?: number;
    assetName?: string;
    assetCode?: string;
    assignedAssets?: HandoverAssetOption[];
    rentalJobs?: DispatchJob[];
    apiClient?: Pick<FieldApiClient, 'fetchJobHistory'>;
    actorId?: number | string;
    mode?: 'checkout' | 'return';
    syncStatus?:
        'idle' | 'saving' | 'queued' | 'submitting' | 'success' | 'failed';
    syncErrorMessage?: string | null;
    onBack?: () => void;
    onCompleteCheckout?: (data: RentalCheckoutData) => void | Promise<void>;
    onCompleteReturn?: (data: RentalReturnData) => void | Promise<void>;
    onRetrySync?: () => void;
}

export interface RentalCheckoutData {
    jobId?: number;
    reservationId?: number;
    assetId?: number;
    hourMeter: number;
    fuelLevelPercent: number;
    conditionAssessment?: 'excellent' | 'good' | 'fair' | 'poor';
    conditionNotes?: string;
    damageNoted?: boolean;
    damageNotes?: string;
    photos: PhotoAttachment[];
    signatureBase64?: string;
    signeeName: string;
    signeeRole?: string;
}

export interface RentalReturnData {
    jobId?: number;
    reservationId?: number;
    assetId?: number;
    hourMeter: number;
    fuelLevelPercent: number;
    conditionAssessment?: 'excellent' | 'good' | 'fair' | 'poor';
    conditionNotes?: string;
    damageNoted: boolean;
    damageNotes?: string;
    photos: PhotoAttachment[];
    signatureBase64?: string;
    signeeName: string;
    signeeRole?: string;
}
