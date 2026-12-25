import { AnimatePresence, motion } from 'motion/react';
import { LiveDispatchIntake } from '@/components/workspace/live-dispatch-intake';
import { LiveDispatchBoardView } from './live-dispatch/live-dispatch-board-view';
import { LiveDispatchConflictsView } from './live-dispatch/live-dispatch-conflicts-view';
import { LiveDispatchHeading } from './live-dispatch/live-dispatch-heading';
import { LiveDispatchListView } from './live-dispatch/live-dispatch-list-view';
import type { LiveDispatchWorkspaceProps } from './live-dispatch/live-dispatch-workspace-types';
import { useLiveDispatchWorkspace } from './live-dispatch/use-live-dispatch-workspace';

export type { LiveDispatchWorkspaceProps } from './live-dispatch/live-dispatch-workspace-types';

export type { DerivedConflict } from './live-dispatch/live-dispatch-helpers';
export { ScheduleBoardTable } from './live-dispatch/schedule-board-table';

export function LiveDispatchWorkspace(props: LiveDispatchWorkspaceProps) {
    const state = useLiveDispatchWorkspace(props);
    const {
        clients,
        serviceRequests,
        rentalHandoffs,
        capabilities,
        canCreate,
        initialServiceRequestId,
        showIntake,
        setShowIntake,
        setDirectIntakeDirty,
        intakePanelRef,
    } = state;

    return (
        <div className="workspace-width-contained">
            <LiveDispatchHeading state={state} />

            <AnimatePresence>
                {showIntake && canCreate && (
                    <motion.div
                        ref={intakePanelRef}
                        id="new-dispatch-panel"
                        tabIndex={-1}
                        role="region"
                        aria-label="New dispatch intake"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.2, ease: 'easeOut' }}
                        className="overflow-hidden"
                    >
                        <LiveDispatchIntake
                            clients={clients}
                            serviceRequests={serviceRequests}
                            rentalHandoffs={rentalHandoffs}
                            capabilities={capabilities}
                            initialRequestId={initialServiceRequestId}
                            initialMode={
                                initialServiceRequestId ? 'service' : null
                            }
                            onDirtyChange={setDirectIntakeDirty}
                            onClose={() => {
                                setDirectIntakeDirty(false);
                                setShowIntake(false);
                            }}
                        />
                    </motion.div>
                )}
            </AnimatePresence>

            <LiveDispatchBoardView state={state} />

            <LiveDispatchConflictsView state={state} />

            <LiveDispatchListView state={state} />
        </div>
    );
}
