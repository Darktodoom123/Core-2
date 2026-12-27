import { localDateKey } from '@/lib/date-utils';
import { cn } from '@/lib/utils';
import { DeskEmptyState, DeskJobTable, DeskPager } from '../desk-job-table';
import { DeskToolbar } from '../desk-toolbar';
import { formatDeskDate } from '../dispatch-desk-helpers';
import { deskGroupLabel } from './desk-view-items';
import type { DispatchDeskViewState } from './use-dispatch-desk';

export function DispatchDeskList({ desk }: { desk: DispatchDeskViewState }) {
    // Split out of DispatchDesk, which React Compiler cannot compile (useDispatchDesk has value blocks inside try), so this code has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const {
        refreshing,
        returnTo,
        incomingCount,
        state,
        setMode,
        setPeriod,
        setDate,
        setQuery,
        setSource,
        setAttentionOnly,
        setDelayedOnly,
        setStage,
        setOutcome,
        setNeedsAssignmentOnly,
        setPage,
        mode,
        search,
        setMobileReview,
        conflicts,
        assignmentCount,
        attentionCount,
        allDates,
        stageCounts,
        viewJobs,
        upcomingJobs,
        panelOpen,
        changeDesk,
        selectJob,
        switchView,
        resetFilters,
        today,
        isSchedule,
        showList,
        filters,
        emptyCause,
        hideForReview,
        review,
    } = desk;

    return (
        <>
            {showList && (
                <div
                    className={cn(
                        'grid min-w-0 items-start gap-4',
                        panelOpen
                            ? 'lg:grid-cols-[minmax(0,1fr)_25rem]'
                            : 'xl:grid-cols-[minmax(0,1fr)_25rem]',
                    )}
                >
                    <div className={cn('min-w-0 space-y-4', hideForReview)}>
                        <div
                            data-surface-card=""
                            data-elevation="1"
                            className="elevation-1 flex min-w-0 flex-col overflow-clip rounded-xl border border-line bg-surface"
                        >
                            <DeskToolbar
                                view={state.view}
                                mode={mode}
                                period={state.period}
                                date={state.date}
                                filters={filters}
                                attentionCount={attentionCount}
                                allDates={allDates}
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
                                onDelayed={(value) =>
                                    changeDesk(() => setDelayedOnly(value))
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
                                stageCounts={stageCounts}
                                stage={state.stage}
                                onStage={(value) =>
                                    changeDesk(() => setStage(value))
                                }
                                outcome={state.outcome}
                                onOutcome={(value) =>
                                    changeDesk(() => setOutcome(value))
                                }
                                recordCount={
                                    search.page?.total ?? viewJobs.length
                                }
                            />
                            <DeskJobTable
                                jobs={viewJobs}
                                conflicts={conflicts}
                                selectedJobId={state.selectedJobId}
                                dateKey={
                                    isSchedule && !allDates ? state.date : null
                                }
                                refreshing={refreshing}
                                returnTo={returnTo}
                                onSelectJob={selectJob}
                                variant={
                                    state.view === 'in-progress'
                                        ? 'in-progress'
                                        : state.view === 'history'
                                          ? 'history'
                                          : 'schedule'
                                }
                                groupLabel={
                                    allDates
                                        ? 'Needs attention · all dates'
                                        : isSchedule
                                          ? deskGroupLabel(state.date, today)
                                          : null
                                }
                                groupCount={search.page?.total}
                                upcoming={upcomingJobs}
                                onSelectUpcoming={(job) => {
                                    const startDateKey = job.scheduled_start
                                        ? localDateKey(
                                              new Date(job.scheduled_start),
                                          )
                                        : null;

                                    changeDesk(() => {
                                        if (startDateKey) {
                                            setDate(startDateKey);
                                        }

                                        selectJob(job.id);
                                    });
                                }}
                                empty={
                                    <DeskEmptyState
                                        cause={emptyCause}
                                        dayLabel={formatDeskDate(state.date)}
                                        isToday={state.date === today}
                                        incomingCount={incomingCount}
                                        onClearFilters={resetFilters}
                                        onIncoming={() =>
                                            switchView('incoming')
                                        }
                                        onToday={() =>
                                            changeDesk(() => setDate(today))
                                        }
                                        onSchedule={() =>
                                            switchView('schedule')
                                        }
                                    />
                                }
                            />
                            {viewJobs.length > 0 && (
                                <DeskPager
                                    page={search.page ?? null}
                                    shown={viewJobs.length}
                                    scope={
                                        allDates
                                            ? 'across all dates'
                                            : isSchedule
                                              ? `on ${formatDeskDate(state.date)}`
                                              : null
                                    }
                                    pending={search.pending}
                                    snapshotNote={
                                        search.page
                                            ? null
                                            : search.error
                                              ? 'Limited snapshot; complete search is unavailable.'
                                              : 'Complete results are still loading.'
                                    }
                                    onPage={(page) => {
                                        setMobileReview(false);
                                        setPage(page);
                                    }}
                                />
                            )}
                        </div>
                    </div>
                    {panelOpen ? (
                        <div className="min-w-0 lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto">
                            {review}
                        </div>
                    ) : (
                        // v3 M02b: the docked panel stays, waiting for a selection.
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
