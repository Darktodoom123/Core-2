import { Button, DestructiveDialog } from '@/components/ui';
import { DIRECT_DISPATCH_DISCARD_EVENT } from '@/components/workspace/direct-dispatch';
import { IncomingWork } from '@/components/workspace/incoming-work/incoming-work';
import { LiveDispatchIntake } from '@/components/workspace/live-dispatch-intake';
import { cn } from '@/lib/utils';
import { DispatchDeskBoard } from './desk/dispatch-desk-board';
import { DispatchDeskHeader } from './desk/dispatch-desk-header';
import { DispatchDeskList } from './desk/dispatch-desk-list';
import { DispatchDeskSchedule } from './desk/dispatch-desk-schedule';
import { useDispatchDesk } from './desk/use-dispatch-desk';
import { DeskToolbar } from './desk-toolbar';
import type { DispatchDeskProps } from './types';

export function DispatchDesk(props: DispatchDeskProps) {
    // React Compiler cannot compile useDispatchDesk (value blocks inside try), so this desk has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const desk = useDispatchDesk(props);
    const {
        clients,
        serviceRequests,
        rentalHandoffs,
        incomingTotal,
        assets,
        capabilities,
        refreshing,
        setIncomingCount,
        state,
        updateState,
        setMode,
        setPeriod,
        setDate,
        setQuery,
        setSource,
        setAttentionOnly,
        setNeedsAssignmentOnly,
        setIntakeMode,
        setPage,
        mode,
        search,
        setDirectIntakeDirty,
        setMobileReview,
        intakeRequestId,
        assignmentCount,
        attentionCount,
        pendingDeskPatchRef,
        discardDraftDialogOpen,
        setDiscardDraftDialogOpen,
        changeDesk,
        resetFilters,
        isBoard,
        showList,
        filters,
        hideForReview,
    } = desk;

    return (
        <div className="workspace-width-contained space-y-4 px-4 pb-6 md:-mt-1 md:pr-6 md:pl-8">
            <DispatchDeskHeader desk={desk} />

            <div className="grid min-w-0 items-start gap-4">
                <div className="min-w-0">
                    {state.view !== 'incoming' && !showList && !isBoard && (
                        <div
                            className={cn(
                                'mb-3 overflow-clip rounded-xl border border-border-raised bg-surface',
                                hideForReview,
                            )}
                        >
                            <DeskToolbar
                                view={state.view}
                                mode={mode}
                                period={state.period}
                                date={state.date}
                                filters={filters}
                                attentionCount={attentionCount}
                                assignmentCount={assignmentCount}
                                completeSearch={Boolean(search.page)}
                                refreshing={refreshing || search.pending}
                                onQuery={(value) =>
                                    changeDesk(() => setQuery(value))
                                }
                                onSource={(value) =>
                                    changeDesk(() => setSource(value))
                                }
                                onAttention={(value) =>
                                    changeDesk(() => setAttentionOnly(value))
                                }
                                onNeedsAssignment={(value) =>
                                    changeDesk(() =>
                                        setNeedsAssignmentOnly(value),
                                    )
                                }
                                onReset={resetFilters}
                                onDate={(value) =>
                                    changeDesk(() => setDate(value))
                                }
                                onMode={(value) =>
                                    changeDesk(() => setMode(value))
                                }
                                onPeriod={(value) =>
                                    changeDesk(() => setPeriod(value))
                                }
                            />
                        </div>
                    )}
                    {search.error && state.view !== 'incoming' && (
                        <div
                            role="alert"
                            className="mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-ink"
                        >
                            {search.error}
                            <Button variant="secondary" onClick={search.retry}>
                                Retry search
                            </Button>
                        </div>
                    )}
                    {search.page &&
                        state.view !== 'incoming' &&
                        state.page > search.page.last_page && (
                            <Button
                                variant="secondary"
                                className="mb-3"
                                onClick={() => {
                                    setMobileReview(false);
                                    setPage(1);
                                }}
                            >
                                Back to first page
                            </Button>
                        )}

                    {state.view === 'incoming' &&
                    state.intakeMode === 'manual' ? (
                        <section
                            id="incoming-work-panel"
                            className="bg-canvas"
                            aria-label="Direct dispatch"
                        >
                            <LiveDispatchIntake
                                clients={clients}
                                serviceRequests={serviceRequests}
                                rentalHandoffs={rentalHandoffs}
                                incomingTotal={incomingTotal}
                                capabilities={capabilities}
                                initialMode="manual"
                                onDirtyChange={setDirectIntakeDirty}
                                onBackToQueue={() => setIntakeMode(null)}
                                onClose={() => {
                                    setDirectIntakeDirty(false);
                                    updateState({
                                        showIntake: false,
                                        intakeMode: null,
                                        view: 'schedule',
                                    });
                                }}
                            />
                        </section>
                    ) : state.view === 'incoming' ? (
                        <IncomingWork
                            clients={clients}
                            assets={assets}
                            serviceRequests={serviceRequests}
                            rentalHandoffs={rentalHandoffs}
                            capabilities={capabilities}
                            initialRequestId={intakeRequestId}
                            onIncomingTotalChange={setIncomingCount}
                            onCreateDirect={() => setIntakeMode('manual')}
                        />
                    ) : null}

                    <DispatchDeskBoard desk={desk} />

                    <DispatchDeskSchedule desk={desk} />

                    <DispatchDeskList desk={desk} />
                </div>
            </div>
            <DestructiveDialog
                open={discardDraftDialogOpen}
                onClose={() => {
                    pendingDeskPatchRef.current = null;
                    setDiscardDraftDialogOpen(false);
                }}
                title="Discard direct dispatch draft?"
                consequence="Discard this direct dispatch draft? Unsaved details will be lost."
                safeLabel="Keep editing"
                confirmLabel="Discard draft"
                onConfirm={() => {
                    const patch = pendingDeskPatchRef.current;
                    pendingDeskPatchRef.current = null;
                    setDiscardDraftDialogOpen(false);
                    window.dispatchEvent(
                        new Event(DIRECT_DISPATCH_DISCARD_EVENT),
                    );
                    setDirectIntakeDirty(false);
                    patch?.();
                }}
            />
        </div>
    );
}
