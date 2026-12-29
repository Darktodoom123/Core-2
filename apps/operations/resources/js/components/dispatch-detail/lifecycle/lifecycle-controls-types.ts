import type { DispatchDetailPageProps } from '@/types/workspace';

/** v3 F07 reason chips; in the field (F07c) "Asset unavailable" gives way to "Other". */
export const CANCEL_REASONS = [
    'Client cancelled',
    'Weather',
    'Asset unavailable',
    'Site not ready',
];
export const FIELD_CANCEL_REASONS = [
    'Client cancelled',
    'Weather',
    'Site not ready',
    'Other',
];

type LifecycleActionMode = 'cancel' | 'reopen' | 'archive' | 'restore' | null;

type LifecyclePanelAction =
    | { type: 'OPEN'; mode: Exclude<LifecycleActionMode, null> }
    | { type: 'CLOSE' };

export function lifecyclePanelReducer(
    _state: LifecycleActionMode,
    action: LifecyclePanelAction,
): LifecycleActionMode {
    switch (action.type) {
        case 'OPEN':
            return action.mode;
        case 'CLOSE':
            return null;
    }
}

export interface LifecycleControlsPanelProps {
    job: DispatchDetailPageProps['job'];
    capabilities: DispatchDetailPageProps['capabilities'];
    /** Increment to open the Reopen as Draft form from an external button (e.g. cancelled header banner). */
    reopenRequestKey?: number;
    onReopenRequestHandled?: () => void;
    /** Increment to open the Cancel dispatch dialog from the page's More menu. */
    cancelRequestKey?: number;
    onCancelRequestHandled?: () => void;
    /** The page already offers "Cancel dispatch…" in its More menu, so the card is left out. */
    hideCancelCard?: boolean;
}
