import { DestructiveDialog } from '@/components/ui';
import { DIRECT_DISPATCH_DISCARD_MESSAGE } from '../use-direct-dispatch-form';
import type { DirectDispatchViewState } from './use-direct-dispatch-view';

export function DirectDispatchDiscardDialog({
    state,
}: {
    state: DirectDispatchViewState;
}) {
    const { pendingExitReason, setPendingExitReason, performExit } = state;

    return (
        <DestructiveDialog
            open={pendingExitReason !== null}
            onClose={() => setPendingExitReason(null)}
            title="Discard direct dispatch draft?"
            consequence={DIRECT_DISPATCH_DISCARD_MESSAGE}
            safeLabel="Keep editing"
            confirmLabel="Discard draft"
            onConfirm={() => {
                if (!pendingExitReason) {
                    return;
                }

                const reason = pendingExitReason;
                setPendingExitReason(null);
                performExit(reason, true);
            }}
        />
    );
}
