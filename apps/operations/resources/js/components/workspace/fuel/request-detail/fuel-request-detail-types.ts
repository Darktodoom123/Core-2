import { usePage } from '@inertiajs/react';
import type {
    FuelConfigViewModel,
    FuelRequestViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';
import type {
    FuelApprovePayload,
    FuelExtendPoPayload,
    FuelProxyLogPayload,
    FuelReissuePayload,
} from '../fuel-authorization-dialogs';

export type FuelReviewDecision = 'approved' | 'rejected';

export type ActiveFuelDialog =
    'approve' | 'reject' | 'extend' | 'reissue' | 'proxy-log' | 'cancel';

export interface FuelRequestDetailProps {
    request: FuelRequestViewModel;
    capabilities: WorkspaceCapabilities;
    fuelConfig?: FuelConfigViewModel;
    onTransition: (requestId: number, status: string, reason?: string) => void;
    onReview?: (
        requestId: number,
        decision: FuelReviewDecision,
        reason?: string,
        authorization?: FuelApprovePayload,
    ) => void;
    onCancel?: (requestId: number, reason: string) => void;
    onExtendPo?: (requestId: number, payload: FuelExtendPoPayload) => void;
    onReissue?: (requestId: number, payload: FuelReissuePayload) => void;
    onProxyLog?: (requestId: number, payload: FuelProxyLogPayload) => void;
    onReviewReceipt?: (logId: number) => void;
    onReviewAnomaly?: (logId: number, note?: string) => void;
    pendingActionId?: string | null;
    /** Incremented by the parent on Inertia mutation success to dismiss open dialogs. */
    actionRevision?: number;
    currentUserId?: number | null;
    serverErrors?: Record<string, string>;
    onClearServerErrors?: () => void;
    onSelectRequest?: (requestId: number, searchHint?: string) => void;
    /** Shown as a close button in the panel header when given. */
    onClose?: () => void;
}

export function useCurrentUserId(explicit: number | null | undefined) {
    const page = usePage<{ auth?: { user?: { id: number } } }>();

    return explicit ?? page?.props?.auth?.user?.id ?? null;
}
