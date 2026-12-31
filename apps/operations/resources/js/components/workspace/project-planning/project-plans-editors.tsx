import { Button } from '@/components/ui';
import { CoverageForm } from './coverage';
import {
    AllocationForm,
    PhaseForm,
    ProjectForm,
    ShiftForm,
    SwapAssetForm,
} from './forms';
import { PhasePanel } from './phase-panel';
import { Dialog, Errors, updateContext } from './shared';
import type { ProjectPlansState } from './use-project-plans';

export function ProjectPlansEditors({ state }: { state: ProjectPlansState }) {
    const {
        planning,
        assets,
        setPhaseId,
        phaseTrigger,
        setPhaseTrigger,
        editor,
        setEditor,
        planToDelete,
        setPlanToDelete,
        deleteCommand,
        selectedPlan,
        selectedPhase,
        editPlan,
        editPhase,
    } = state;

    return (
        <>
            {selectedPlan && selectedPhase && (
                <PhasePanel
                    key={selectedPhase.id}
                    plan={selectedPlan}
                    phase={selectedPhase}
                    canEdit={planning.can_edit}
                    canConfirm={planning.can_confirm}
                    returnFocusTo={phaseTrigger}
                    onClose={() => {
                        setPhaseId(null);
                        setPhaseTrigger(null);
                        updateContext({ phase: null });
                    }}
                    edit={setEditor}
                />
            )}
            {editor?.type === 'project' && (
                <ProjectForm onClose={() => setEditor(null)} />
            )}
            {editor?.type === 'phase' && editPlan && (
                <PhaseForm
                    plan={editPlan}
                    phase={editPhase}
                    onClose={() => setEditor(null)}
                />
            )}
            {editor?.type === 'allocation' && editPlan && editPhase && (
                <AllocationForm
                    plan={editPlan}
                    phase={editPhase}
                    allocation={editPhase.allocations.find(
                        (a) => a.id === editor.allocation,
                    )}
                    assets={assets}
                    moveDays={editor.moveDays}
                    onClose={() => setEditor(null)}
                />
            )}
            {editor?.type === 'shifts' && editPlan && editPhase && (
                <ShiftForm
                    plan={editPlan}
                    phase={editPhase}
                    onClose={() => setEditor(null)}
                />
            )}
            {editor?.type === 'coverage' &&
                editPlan &&
                editPhase &&
                editPhase.shifts.some((s) => s.id === editor.shift) && (
                    <CoverageForm
                        plan={editPlan}
                        phase={editPhase}
                        shift={editPhase.shifts.find(
                            (s) => s.id === editor.shift,
                        )!}
                        onClose={() => setEditor(null)}
                    />
                )}
            {editor?.type === 'swap-asset' &&
                editPlan &&
                editPhase &&
                editPhase.shifts.some((s) => s.id === editor.shift) && (
                    <SwapAssetForm
                        plan={editPlan}
                        allocations={editPhase.allocations}
                        shift={editPhase.shifts.find(
                            (s) => s.id === editor.shift,
                        )!}
                        assets={assets}
                        onClose={() => setEditor(null)}
                    />
                )}
            {planToDelete && planning.can_edit && (
                <Dialog
                    title={`Delete plan ${planToDelete.name}?`}
                    description="Deletes this resource coverage plan and its phases without shift dispatches."
                    onClose={() => setPlanToDelete(null)}
                    footer={
                        <>
                            <Button
                                type="button"
                                variant="secondary"
                                disabled={deleteCommand.busy}
                                onClick={() => setPlanToDelete(null)}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="button"
                                variant="danger"
                                disabled={deleteCommand.busy}
                                onClick={() =>
                                    deleteCommand.destroy(
                                        `/operations/project-plans/${planToDelete.id}`,
                                        { version: planToDelete.version },
                                        () => setPlanToDelete(null),
                                    )
                                }
                            >
                                {deleteCommand.busy
                                    ? 'Deleting…'
                                    : 'Delete plan'}
                            </Button>
                        </>
                    }
                >
                    <p className="text-sm text-ink-soft">
                        Plans with generated shift dispatches cannot be deleted.
                    </p>
                    <Errors errors={deleteCommand.errors} />
                </Dialog>
            )}
        </>
    );
}
