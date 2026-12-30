import { DestructiveDialog } from '@/components/ui';
import { DIRECT_DISPATCH_DISCARD_MESSAGE } from '../use-direct-dispatch-form';
import type { DirectDispatchViewState } from './use-direct-dispatch-view';

export function DirectDispatchDiscardDialog({
    state,
}: {
    state: DirectDispatchViewState;
}) {
    const { pendingExitReason, setPendingExitReason, performExit } = state;
    const { leaveQuestion } = state;

    return (
        <DestructiveDialog
            open={pendingExitReason !== null || leaveQuestion.isAsking}
            onClose={() => {
                setPendingExitReason(null);
                leaveQuestion.stay();
            }}
            title="Discard direct dispatch draft?"
            consequence={DIRECT_DISPATCH_DISCARD_MESSAGE}
            safeLabel="Keep editing"
            confirmLabel="Discard draft"
            onConfirm={() => {
                if (leaveQuestion.isAsking) {
                    leaveQuestion.discardAndLeave();

                    return;
                }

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
