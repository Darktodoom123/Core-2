import type { AssetViewModel } from '@/types/workspace';

export interface FleetMaintenanceSectionProps {
    asset: AssetViewModel;
    canMaintain: boolean;
    /** Runs once a finished repair or a release is saved. */
    onStepSaved?: () => void;
}

type OrderActionState =
    | { mode: 'complete'; orderId: number }
    | { mode: 'release'; orderId: number }
    | null;

type OrderActionEvent =
    | { type: 'OPEN_COMPLETE'; orderId: number }
    | { type: 'OPEN_RELEASE'; orderId: number }
    | { type: 'CLOSE' };

export function orderActionReducer(
    _state: OrderActionState,
    action: OrderActionEvent,
): OrderActionState {
    switch (action.type) {
        case 'OPEN_COMPLETE':
            return { mode: 'complete', orderId: action.orderId };
        case 'OPEN_RELEASE':
            return { mode: 'release', orderId: action.orderId };
        case 'CLOSE':
            return null;
    }
}
