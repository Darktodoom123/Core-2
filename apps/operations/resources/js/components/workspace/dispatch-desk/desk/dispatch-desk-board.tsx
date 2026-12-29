import { cn } from '@/lib/utils';
import { DeskToolbar } from '../desk-toolbar';
import type { DispatchDeskViewState } from './use-dispatch-desk';

export function DispatchDeskBoard({ desk }: { desk: DispatchDeskViewState }) {
    // Split out of DispatchDesk, which React Compiler cannot compile (useDispatchDesk has value blocks inside try), so this code has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const {
        assets,
        refreshing,
        state,
        setMode,
        setPeriod,
        setDate,
        setQuery,
        setSource,
        setAttentionOnly,
        setNeedsAssignmentOnly,
        mode,
        search,
        conflicts,
        attentionCount,
        boardJobs,
        matchingJobIds,
        boardNote,
        panelOpen,
        selectJob,
        resetFilters,
        isMonthBoard,
        isBoard,
        Board,
        filters,
        hideForReview,
        review,
    } = desk;

    return (
        <>
            {isBoard && (
                <div
                    className={cn(
                        'grid min-w-0 items-start gap-4',
                        panelOpen
                            ? 'lg:grid-cols-[minmax(0,1fr)_25rem]'
                            : isMonthBoard
                              ? undefined
                              : 'xl:grid-cols-[minmax(0,1fr)_25rem]',
                    )}
                >
                    <div className={cn('min-w-0', hideForReview)}>
                        <Board
                            jobs={boardJobs}
                            matchingJobIds={matchingJobIds}
                            assets={assets ?? []}
                            conflicts={conflicts}
                            date={state.date}
                            selectedJobId={state.selectedJobId}
                            onSelectJob={selectJob}
                            pageNote={boardNote}
                            toolbar={
                                <DeskToolbar
                                    view={state.view}
                                    mode={mode}
                                    period={state.period}
                                    date={state.date}
                                    filters={filters}
                                    attentionCount={attentionCount}
                                    completeSearch={Boolean(search.page)}
                                    refreshing={refreshing || search.pending}
                                    onQuery={(value) => setQuery(value)}
                                    onSource={(value) => setSource(value)}
                                    onAttention={(value) =>
                                        setAttentionOnly(value)
                                    }
                                    onNeedsAssignment={(value) =>
                                        setNeedsAssignmentOnly(value)
                                    }
                                    onReset={resetFilters}
                                    onDate={(value) => setDate(value)}
                                    onMode={(value) => setMode(value)}
                                    onPeriod={(value) => setPeriod(value)}
                                />
                            }
                        />
                    </div>
                    {panelOpen ? (
                        <div className="min-w-0 lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto">
                            {review}
                        </div>
                    ) : isMonthBoard ? null : (
                        <aside
                            aria-label="Dispatch detail"
                            className="detail-panel-docked hidden flex-col items-center justify-center rounded-xl border border-line bg-surface px-10 py-16 text-center xl:flex"
                        >
                            <p className="text-base font-bold text-ink">
                                Select a dispatch
                            </p>
                            <p className="mt-2 text-[13px] text-ink-soft">
                                Pick a row or a board bar to see readiness, crew
                                and the next step.
                            </p>
                        </aside>
                    )}
                </div>
            )}
        </>
    );
}
